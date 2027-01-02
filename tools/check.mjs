// Быстрая проверка без экрана: node tools/check.mjs
//
// 1. Таблица бросков большого кубика точно совпадает с физикой.
// 2. Большой кубик из любого положения выпадает нужным числом и ложится в середину.
// 3. Горсть: числа верные, кубики лежат ровно, не друг в друге и не за бортиком.
// 4. Очки Фаркла и вероятность фаркла сходятся с известными.
// 5. Партии на 2–6 игроков идут по кругу и честно заканчиваются.
// 6. В коде нет опечаток, из-за которых страница не откроется, и слов, которых не знают
//    браузеры телевизоров 2020 года, а правила безопасности страницы (CSP) не отстали от неё самой.
//    Версия та же, что в имени ветки. Готовые картинки фигур и копящиеся рисунки живут в обычной памяти.
// 7. QR-код рисуется правильно, а телевизор и телефоны слышат друг друга, не слушают записок с разметкой и не
//    читают чужого личного.
// 8. Звуки без перегруза и щелчков по краям; музыке есть чем сыграть каждую ноту, темы чередуются и
//    не режут слух.
// 9. Все надписи переведены на все языки, а лишних переводов и непереводимых надписей нет.
// 10. Для каждого цвета из картинок есть краска, которую не испортит браузер Samsung.
// 11. Лудо: поле как на настоящей доске, ходы по правилам, партии на 2–8 игроков заканчиваются.
// 12. Марафон: порядок игр, очки и места; у каждой мини-игры есть всё, что нужно, а у «Художника» —
//     поровну слов на всех языках. Мусор вместо нажатия до мини-игры не доходит.
// 13. Вечер игр: на картах клеткам не тесно и все дороги ведут к финишу, вечера заканчиваются вовремя.
// 14. Правила одной игры в css не задевают другую.
// 15. «Магнат»: монеты и дома не берутся из ниоткуда, партии на 2–8 игроков заканчиваются, у каждого места и
//     сюрприза есть название и картинка. Должник сдаётся в свой ход и в чужой, и игра идёт дальше.
// 16. Сохранения: любое положение настоящей партии открывается снова, а запись другой версии или
//     испорченная — нет; если проверка её всё же пропустила, партию можно доиграть.
// 17. Сервер: /health говорит правду и когда память работает, и когда ломается или молчит. Настройки Cloudflare
//     не отстали от кода, пробный сайт настроен так же, как сайт для всех, а скрытые файлы туда не попадут.
// 18. Комнаты на сервере: кто войдёт, кто владелец, как голосуют и что переживёт сон и аварию, см. check-relay.mjs.
// 19. Экран телевизора не гаснет: и если на просьбу он не отвечает, и если разрешение забрал или остановил ролик. За два часа
//     ни один ролик не доиграл до конца. А когда играть закончили, его больше ничто не держит.
// 20. Другие телевизоры показывают ровно то же, что основной, а без них он ничего не записывает. Чужая картинка ничего
//     не запустит, а кубиков «Блефа» в ней нет до вскрытия, см. check-screens.mjs.

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

import { THROWS } from '../js/dice/throws.js';
import { simulate, FRAME, HALF } from '../js/dice/physics.js';
import { createThrower, fairValue, topValue } from '../js/dice/throw.js';
import { toss } from '../js/dice/toss.js';
import { yaw } from '../js/dice/math.js';
import { BUSTS, bestPick, score } from '../js/farkle/rules.js';
import { SAVE, diceLeft, endTurn, leaders, newGame, pot, rank, roll } from '../js/farkle/game.js';
import { MOST, YARD, cellOf, fieldFor, spotOf } from '../js/ludo/field.js';
import * as ludo from '../js/ludo/game.js';
import { choices, timePhrase, usual } from '../js/ludo/words.js';
import { HUES } from '../js/marathon/hues.js';
import { ICONS } from '../js/marathon/icons.js';
import { LADDERS, LAST, SIDE, SLIDES, caution, makeDeck, makeField, settle } from '../js/marathon/layouts.js';
import { NOUNS } from '../js/marathon/nouns.js';
import { SAVE as MARATHON, another, makePlan, points, ranking, standing } from '../js/marathon/plan.js';
import { isKeys, tidy } from '../js/marathon/press.js';
import { restore, stamp } from '../js/memory.js';
import { OFFICES } from '../js/party/mail.js';
import { qrCells } from '../js/party/qr.js';
import * as tones from '../js/sound/tones.js';
import { SCALE, createTune } from '../js/sound/tune.js';

const fail = (text) => {
  if (!process.exitCode) console.error(`✗ ${text}`);
  process.exitCode = 1;
};
// Здесь — прежняя связь, через MQTT. Новую, через свой сервер, проверяет check-relay.mjs.
globalThis.location = { search: '?relay=old', hostname: 'localhost', origin: 'http://localhost' };
const { HOMES, atHome, createLink, decent } = await import('../js/party/link.js');

const random = (a, b) => a + Math.random() * (b - a);
const middle = (list) => list.sort((a, b) => a - b)[list.length >> 1].toFixed(2);

/** Записать партию и прочитать снова, как после перезагрузки. Часть записей откладываем: в 16 их испортим. */
const saves = {};
function remember(id, form, data, often = 1) {
  if (Math.random() > often) return;
  const copy = JSON.parse(JSON.stringify(stamp(data, form))), all = (saves[id] = saves[id] || { form, list: [], seen: 0 });
  if (!restore(copy, form)) fail(`сохранения: ${id}, проверка не узнала настоящую партию ${JSON.stringify(data)}`);
  const at = all.list.length < 12 ? all.list.length : Math.floor(Math.random() * ++all.seen);
  if (at < 12) all.list[at] = copy;
}

// ---------- 1 ----------
let sum = 0;
THROWS.forEach((row, i) => {
  const [vx, vy, vz, wx, wy, wz] = row.map((n) => n / 1000);
  const sim = simulate({ v: [vx, vy, vz], w: [wx, wy, wz] });
  const f = sim.frames.subarray((sim.count - 1) * FRAME);
  const up = [2 * (f[3] * f[4] + f[5] * f[6]), 1 - 2 * (f[3] ** 2 + f[5] ** 2), 2 * (f[4] * f[5] - f[3] * f[6])];
  const [axis, sign] = [row[6] >> 1, row[6] & 1 ? -1 : 1];
  if (!sim.rested || up[axis] * sign < 0.999) fail(`строка ${i} таблицы заканчивается не той гранью`);
  for (const n of sim.frames) sum = (Math.imul(sum, 31) + Math.round(n * 1e6)) | 0;
});
console.log(`Таблица: ${THROWS.length} бросков, отпечаток движения ${(sum >>> 0).toString(16)}`);

// ---------- 2 ----------
{
  const thrower = createThrower();
  const seen = [0, 0, 0, 0, 0, 0];
  const times = [];
  const taps = [null, { x: 1, z: 0 }, { x: -0.7, z: 0.7 }, { x: 0, z: -1 }];
  let rest = null;
  for (let i = 0; i < 6000; i++) {
    const wanted = fairValue();
    seen[wanted - 1]++;
    const move = rest ? thrower.hop(rest, wanted, taps[i % taps.length]) : thrower.fall(wanted);
    const first = move.path[0], last = move.path[move.path.length - 1];
    if (move.value !== wanted || topValue(last.q) !== wanted) fail(`бросок ${i}: хотели ${wanted}, вышло ${move.value}`);
    if (Math.hypot(last.x, last.y - HALF, last.z) > 1e-6) fail(`бросок ${i} остановился не в середине`);
    if (rest) {
      const jump = 1 - Math.abs(first.q.reduce((s, v, k) => s + v * rest.q[k], 0));
      if (jump > 1e-9 || Math.hypot(first.x, first.z) > 1e-9) fail(`бросок ${i} начался рывком`);
      times.push(move.length);
    }
    rest = move.rest;
  }
  console.log(`Большой кубик: 6000 бросков, выпало 1–6: ${seen.join(' ')}; обычно ${middle(times)} с`);
}

// ---------- 3 ----------
{
  const room = { x0: -3, x1: 3, z0: -3.2, z1: 3.4 };
  const times = [], costs = [];
  let tries = 0, clean = 0;
  for (let round = 0; round < 60; round++) {
    // Как в игре: сначала все шесть из кучки перед игроком, потом оставшиеся с их мест.
    const side = round % 2 ? 1 : -1, shift = random(-1.2, 1.2);
    let dice = Array.from({ length: 6 }, (_, i) => ({ x: shift + ((i % 3) - 1) * 1.17, z: side * 1.9 + (Math.floor(i / 3) - 0.5) * 1.17, q: yaw(random(-0.1, 0.1)) }));
    for (let n = 6; n > 0; n--) {
      dice = dice.slice(0, n);
      const values = dice.map(() => fairValue());
      const start = performance.now();
      const { paths, good } = toss(dice, values, room);
      costs.push(performance.now() - start);
      tries++;
      clean += good;
      paths.forEach(({ pose, count, rest }, i) => {
        if (topValue(rest.q) !== values[i] || topValue(pose(count - 1).q) !== values[i]) fail(`горсть: хотели ${values[i]}, вышло ${topValue(rest.q)}`);
        if (Math.hypot(pose(0).x - dice[i].x, pose(0).z - dice[i].z) > 1e-6) fail('горсть: кубик начал с рывка');
        if (rest.x < room.x0 || rest.x > room.x1 || rest.z < room.z0 || rest.z > room.z1) fail('горсть: кубик за бортиком');
        for (let j = 0; j < i; j++) {
          if (Math.hypot(rest.x - paths[j].rest.x, rest.z - paths[j].rest.z) < 0.98) fail('горсть: кубики друг в друге');
        }
      });
      times.push(Math.max(...paths.map((p) => p.length)));
      dice = paths.map((p) => p.rest);
    }
  }
  // Один кубик в тесном месте под доской Лудо.
  const narrow = { x0: -3, x1: 3, z0: -0.875, z1: 0.875 };
  for (let round = 0; round < 60; round++) {
    const value = fairValue(), { good, paths: [{ rest }] } = toss([{ x: random(-2, 2), z: 0, q: yaw(random(-0.4, 0.4)) }], [value], narrow);
    if (!good || topValue(rest.q) !== value) fail('кубик в тесном месте лёг криво или не тем числом');
  }
  if (clean / tries < 0.97) fail(`горсть: чисто легли только ${clean} из ${tries}`);
  console.log(`Горсть: ${tries} бросков, чисто легли ${clean}; обычно ${middle(times)} с, расчёт ${middle(costs)} мс`);
}

// ---------- 4 ----------
{
  const table = {
    1: 100, 5: 50, 11: 200, 55: 100, 111: 1000, 222: 200, 333: 300, 444: 400, 555: 500, 666: 600,
    1111: 1100, 2222: 1000, 55555: 2000, 666666: 3000, 123456: 1500, 223344: 1500, 444422: 1500, 222555: 2500, 15222: 350,
  };
  for (const [dice, points] of Object.entries(table)) {
    if (score([...dice].map(Number))?.points !== points) fail(`${dice}: ждали ${points}, вышло ${score([...dice].map(Number))?.points}`);
  }
  for (const dice of ['2', '22', '234', '2225', '1123']) {
    if ((score([...dice].map(Number)) === null) !== (dice !== '2225')) fail(`${dice}: лишний кубик не замечен`);
  }
  // Все броски до единого: фарклов ровно столько, сколько записано, а в остальных
  // откладывается всё, что приносит очки, и ничего лишнего.
  for (let n = 1; n <= 6; n++) {
    let bust = 0;
    for (let k = 0; k < 6 ** n; k++) {
      const values = Array.from({ length: n }, (_, i) => (Math.floor(k / 6 ** i) % 6) + 1);
      const picked = bestPick(values);
      if (!picked.some(Boolean)) {
        bust++;
        continue;
      }
      if (!score(values.filter((_, i) => picked[i]))) fail(`${values}: отложены лишние кубики`);
      if (bestPick(values.filter((_, i) => !picked[i])).some(Boolean)) fail(`${values}: на столе остались очки`);
    }
    if (bust !== BUSTS[n]) fail(`фаркл на ${n} кубиках: ${bust} из ${6 ** n}, а записано ${BUSTS[n]}`);
  }
  console.log('Очки Фаркла: таблица, вероятности и выбор кубиков сходятся');
}

// ---------- 5 ----------
{
  let games = 0, turns = 0, ties = 0;
  for (let round = 0; round < 1500; round++) {
    const n = 2 + (round % 5), goal = round % 2 ? 5000 : 10000;
    const game = newGame(Array.from({ length: n }, (_, i) => `Игрок ${i + 1}`), goal, round % n);
    const bank = new Array(n).fill(0), played = new Array(n).fill(0), burnt = new Array(n).fill(0);
    let trigger = null, expected = game.turn;
    while (game.phase !== 'over') {
      if (game.turn !== expected) fail(`ход у ${game.turn}, а должен быть у ${expected}`);
      const who = game.turn;
      for (;;) {
        const count = diceLeft(game), before = game.phase === 'ready' ? 0 : pot(game);
        roll(game, Array.from({ length: count }, fairValue));
        if (game.kept.length + game.roll.length !== 6) fail('кубиков стало не шесть');
        remember('farkle', SAVE, { game, event: null }, 0.2);
        if (game.phase === 'bust') {
          burnt[who] += before;
          break;
        }
        if (game.bank !== before) fail('отложенные очки потерялись');
        if (pot(game) >= 300 || diceLeft(game) < 3) {
          bank[who] += pot(game);
          break;
        }
      }
      endTurn(game);
      remember('farkle', SAVE, { game, event: { who, what: 'take', points: 300 }, ids: game.players.map((one, i) => `phone${i}`) }, 0.3);
      played[who]++;
      turns++;
      if (trigger === null && bank[who] >= goal) trigger = who;
      if (game.players.some((p, i) => p.score !== bank[i] || p.burnt !== burnt[i])) fail('счёт не сходится');
      expected = (who + 1) % n;
      if (played[who] > 2000) fail('партия не заканчивается');
    }
    if (expected !== trigger) fail('последний круг оборвался раньше времени');
    if (Math.max(...played) - Math.min(...played) > 1) fail('кто-то ходил чаще других');
    const best = leaders(game);
    if (best.some((i) => bank[i] !== Math.max(...bank) || rank(game, i) !== 1)) fail('победил не тот');
    ties += best.length > 1;
    games++;
  }
  console.log(`Партии: ${games} на 2–6 игроков, в среднем ${Math.round(turns / games)} ходов, ничьих ${ties}`);
}

// ---------- 6 ----------
{
  const root = new URL('../', import.meta.url);
  const fresh = /\?\.[a-z_$([]|\?\?|\|\|=|&&=|catch \{|\.(at|flat|flatMap|replaceAll|matchAll|replaceChildren|findLast)\(|\.finished\b|fromEntries|allSettled|structuredClone|hasOwn\(|globalThis|queueMicrotask/;
  const files = readdirSync(new URL('js/', root), { recursive: true }).map((name) => `js/${name}`).filter((name) => name.endsWith('.js')).concat('sw.js');
  for (const file of files) {
    readFileSync(new URL(file, root), 'utf8').split('\n').forEach((line, i) => {
      const found = line.replace(/^\s*(\/\/|\*).*/, '').match(fresh);
      if (found) fail(`${file}:${i + 1}: «${found[0]}» не поймут старые телевизоры`);
    });
  }
  if (!process.versions.bun) {
    for (const file of files) {
      const { status, stderr } = spawnSync(process.execPath, ['--input-type=module', '--check'], { input: readFileSync(new URL(file, root)) });
      if (status) fail(`${file}: ${String(stderr).split('\n').slice(1, 5).join('\n')}`);
    }
  }
  // Что нужно с самого начала, то в modulepreload; что грузят позже — import('…'), — того там нет.
  const page = readFileSync(new URL('index.html', root), 'utf8'), early = new Set(['js/main.js']);
  for (const file of early) {
    for (const [, path] of readFileSync(new URL(file, root), 'utf8').matchAll(/^(?:import|export)\b[^;]*?from '(\.[^']+)';/gm)) early.add(new URL(path, new URL(file, root)).href.slice(root.href.length));
  }
  for (const file of files) {
    if (/^js\/(main|lang\/)|^sw/.test(file)) continue;
    if (early.has(file) !== page.includes(`"${file}"`)) fail(early.has(file) ? `${file} нет в modulepreload` : `${file} грузят позже, в modulepreload он лишний`);
  }
  for (const [, file] of page.matchAll(/modulepreload" href="([^"]+)"/g)) if (!files.includes(file)) fail(`modulepreload: файла ${file} нет`);

  // Ветка обновления называется по версии: 1.2.0v-comfort. У main и старых веток номера в имени нет, сверять не с чем.
  const [, version] = readFileSync(new URL('js/settings.js', root), 'utf8').match(/^const VERSION = '(\d+\.\d+\.\d+)';/m) || [];
  const [, branch = version] = (existsSync(new URL('.git/HEAD', root)) ? readFileSync(new URL('.git/HEAD', root), 'utf8') : '').match(/refs\/heads\/(\d+\.\d+\.\d+)v-/) || [];
  if (!version || branch !== version) fail(`версия в js/settings.js — ${version}, а ветка — ${branch}`);

  // Правила безопасности страницы: чужому скрипту нельзя, а свои скрипты и серверы никто не забыл.
  const rules = {}, [, policy = ''] = page.match(/Content-Security-Policy" content="([^"]+)"/) || [];
  policy.split('; ').forEach((rule) => (rules[rule.split(' ')[0]] = rule.split(' ').slice(1).join(' ')));
  const prints = Array.from(page.replace(/\r/g, '').matchAll(/<script(?! type="module")[^>]*>([^]*?)<\/script>/g), ([, code]) => `'sha256-${createHash('sha256').update(code).digest('base64')}'`);
  // Свой сервер там же, где игра, но старым телевизорам и такое соединение надо разрешить отдельно.
  const connect = HOMES.map((home) => `wss://${home}`).concat(OFFICES.map(({ url }) => url.match(/^wss:\/\/[^/]+/)[0]));
  const wanted = { 'default-src': `'self'`, 'script-src': ["'self'", "'unsafe-inline'"].concat(prints).join(' '), 'connect-src': ["'self'"].concat(connect).join(' ') };
  for (const what of Object.keys(wanted)) if (rules[what] !== wanted[what]) fail(`CSP в index.html, ${what} должно быть: ${wanted[what]}`);
  for (const file of files.concat('index.html')) {
    const found = readFileSync(new URL(file, root), 'utf8').match(/<[^<>]*\son[a-z]+=["'`]/);
    if (found) fail(`${file}: обработчик прямо в разметке CSP не пустит: ${found[0].slice(-40)}`);
  }
  // Видеокарта забывает холсты молча, поэтому фигуры и рисунки — только через steady(), см. README.
  for (const file of ['js/dice/portrait.js', 'js/marathon/ink.js', 'js/evening/tv.js']) {
    if (readFileSync(new URL(file, root), 'utf8').includes("getContext('2d'")) fail(`${file}: холст нужен в обычной памяти, через steady()`);
  }
  console.log(`Старые телевизоры: ${files.length} файлов без новых слов`);
}

// ---------- 7 ----------
{
  // Отпечаток картинки, которую прочитали две разные программы.
  const print = qrCells('https://qqmarzy.github.io/kubik/#482913').reduce((h, row) => row.reduce((n, v) => (Math.imul(n, 31) + v) | 0, h), 7);
  if (print !== 806183860) fail(`QR-код изменился: ${print}. Проверь камерой, что он читается`);

  // Понарошечные серверы MQTT прямо здесь: рассылают записки тем, кто подписан.
  const sockets = new Set(), broken = new Set();
  globalThis.window = globalThis;
  globalThis.addEventListener = globalThis.removeEventListener = () => {};
  globalThis.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
  globalThis.WebSocket = class {
    constructor(url) {
      Object.assign(this, { url, readyState: 0 });
      setTimeout(() => {
        if (broken.has(url)) return this.close();
        this.readyState = 1;
        sockets.add(this);
        this.onopen();
      }, 2);
    }
    send(bytes) {
      let at = 1;
      while (bytes[at++] & 128);
      const body = bytes.subarray(at), kind = bytes[0] >> 4;
      const word = (from) => new TextDecoder().decode(body.subarray(from + 2, from + 2 + (body[from] << 8 | body[from + 1])));
      const reply = (...data) => setTimeout(() => this.readyState === 1 && this.onmessage({ data: new Uint8Array(data).buffer }), 1);
      if (kind === 1) reply(0x20, 2, 0, 0);
      if (kind === 8) (this.topic = word(2)), reply(0x90, 3, 0, 1, 0);
      if (kind === 12) reply(0xd0, 0);
      if (kind === 3) sockets.forEach((other) => other.url === this.url && other.topic === word(0) && setTimeout(() => other.onmessage({ data: bytes.slice().buffer }), Math.random() * 8));
    }
    close() {
      if (this.readyState === 3) return;
      this.readyState = 3;
      sockets.delete(this);
      setTimeout(() => this.onclose && this.onclose({}), 1);
    }
  };

  const { createRoom } = await import('../js/party/room.js');
  const { createGuest } = await import('../js/party/guest.js');
  const until = async (test, what) => {
    for (let i = 0; i < 300; i++) {
      if (test()) return;
      await new Promise((done) => setTimeout(done, 10));
    }
    fail(`приставка: не дождались — ${what}`);
  };
  const acts = [];
  const own = { anna: { dice: [1, 2, 3] }, other: { dice: [4, 5, 6] }, ghost: { dice: [6, 6, 6] } }; // личное: ghost ещё не вошёл
  const room = createRoom({ saved: null, compose: () => ({ stage: 'lobby', play: { own } }), onPeople() {}, onLink() {}, onKeys() {}, onDoor() {}, onAct: (who, what) => acts.push(`${who.name} ${what.n}`) });
  room.seat(true, 2);
  await until(() => room.door, 'код комнаты');
  const { code } = room.door;
  const phone = (id, name) => {
    const one = { state: null, over: '' };
    one.guest = createGuest({ key: { code, id }, name, onState: (state) => (one.state = state), onQuiet() {}, onLink() {}, onRoom() {}, onOwner() {}, onEnd: (why) => (one.over = why) });
    return one;
  };
  const anna = phone('anna', ' Аня '), other = phone('other', 'аня');
  await until(() => other.state && other.state.people.length === 2, 'двое вошли');
  if (room.people.map((one) => one.name).sort().join() !== 'Аня,аня 2' && room.people.map((one) => one.name).sort().join() !== 'Аня 2,аня') fail('приставка: одинаковые имена не различаются');
  const late = phone('late', 'Боря');
  await until(() => late.state && late.state.out.late === 'full', 'третьему сказали, что мест нет');

  // Нажатия доходят все, по разу и по порядку, даже когда серверы падают и поднимаются.
  const urls = [...new Set([...sockets].map((one) => one.url))];
  for (let n = 1; n <= 40; n++) {
    anna.guest.act({ n });
    if (n % 8 === 0) {
      const url = urls[(n / 8 - 1) % urls.length];
      broken.add(url);
      sockets.forEach((one) => one.url === url && one.close());
      if (n === 32) broken.clear();
    }
    await new Promise((done) => setTimeout(done, 6));
  }
  await until(() => !anna.guest.waiting, 'все нажатия подтверждены');
  const name = room.people.find((one) => one.id === 'anna').name;
  if (acts.join() !== Array.from({ length: 40 }, (_, i) => `${name} ${i + 1}`).join()) fail(`приставка: нажатия перепутались: ${acts.join()}`);

  // Личное открывается только у хозяина, а тот, кто узнал код и слушает всё подряд, видит одни печати.
  let overheard = null;
  const spy = (side) => new Promise((done) => {
    const link = createLink({ key: { code, id: 'anna' }, side, onNote: (note) => (overheard = note), onRoom() {}, onDoor() {}, onOwner() {}, onEnd() {}, onChange: (n) => n && done(link) });
  });
  const ear = await spy('pad');
  room.send();
  await until(() => overheard, 'посторонний услышал записку');
  const mine = (one, id) => JSON.stringify(one.state.play.own[id]) === JSON.stringify(own[id]);
  if (!mine(anna, 'anna') || !mine(other, 'other')) fail('личное: хозяин не прочёл своё');
  for (const [who, seen] of [['Аня', anna.state.play.own.other], ['посторонний', overheard.play.own.anna], ['посторонний', overheard.play.own.other]]) if (typeof seen !== 'string' || seen.length < 40) fail(`личное: ${who} видит чужое: ${JSON.stringify(seen)}`);
  if (overheard.play.own.ghost !== undefined) fail('личное: того, кого в комнате нет, разослали всем');
  ear.close();

  // Кто-то узнал код и прислал разметку со скриптом: такую записку никто даже не увидит. А в имени она — просто буквы.
  const tag = '<img src=x onerror=alert(1)>', warn = console.warn, { tv } = anna.state;
  let thrown = 0;
  console.warn = () => thrown++;
  const fake = await spy('tv'), liar = await spy('pad'), later = Date.now() + 1e6, people = [{ id: 'anna', name: tag, on: true }];
  for (const bad of [{ people: [{ id: tag, name: 'Аня', on: true }] }, { people, play: { mini: { bid: [tag, 3] } } }, { people, options: { goal: tag } }, { people, out: { [tag]: 'full' } }, { people, play: { names: { [tag]: 1 } } }]) fake.send(Object.assign({ s: later, tv: 'fake' }, bad), []);
  for (const bad of [{ acts: [[later, { do: 'set', key: tag }]] }, { lang: tag }, { k: [later, [0, tag]] }]) liar.send(Object.assign({ name: 'Аня' }, bad));
  await until(() => thrown === 4 * 5 + 2 * 3, 'записки с разметкой отбросили все: три телефона, телевизор и сами подставные');
  if (anna.state.tv !== tv || acts.length !== 40) fail('приставка: записка с разметкой дошла');
  if (!decent({ name: tag, names: [tag], sdp: tag })) fail('приставка: имя с любыми знаками должно проходить');
  console.warn = warn;
  fake.close();
  liar.close();

  room.remove('other', true);
  await until(() => other.state.out.other === 'removed' && late.state.people.some((one) => one.id === 'late'), 'лишнего убрали, а ждавший вошёл сам');
  room.close(true);
  await until(() => anna.over === 'gone', 'комната закрылась');
  [anna, other, late].forEach((one) => one.guest.close());
  console.log(`Приставка: комната на ${urls.length} серверах, нажатий ${acts.length}, все дошли по порядку`);
}

// ---------- 8 ----------
{
  const { CRISP, WARM } = tones;
  const all = {
    knock: () => tones.knock(CRISP, Math.random(), random(1, 2.2)), clack: () => tones.clack(CRISP), tap: () => tones.tap(CRISP), peg: () => tones.peg(CRISP, 72),
    whoosh: () => tones.whoosh(CRISP), drop: () => tones.drop(CRISP, 76), boom: () => tones.boom(WARM), splat: () => tones.splat(CRISP), firework: () => tones.firework(CRISP), sigh: () => tones.sigh(WARM, 60, 0.6, 2),
    bell: () => tones.bell(WARM, 77), keys: () => tones.keys(WARM, 60), bass: () => tones.bass(WARM, 38), brush: () => tones.brush(CRISP),
  };
  for (const [name, make] of Object.entries(all)) {
    const data = make();
    const top = data.reduce((max, v) => Math.max(max, Math.abs(v)), 0); // NaN тоже поймается
    if (!(top > 0.95 && top < 1.0001)) fail(`звук ${name}: громкость ${top}`);
    if (Math.abs(data[0]) > 0.02 || Math.abs(data[data.length - 1]) > 0.02) fail(`звук ${name}: щелчок на краю`);
  }

  // Ленты инструментов: ноты идут подряд, не наезжают друг на друга, и всё вместе весит немного.
  const { KIT, MARK } = await import('../js/sound/kit.js');
  const { THEMES, cast } = await import('../js/sound/themes.js');
  const { chord, pitch, rubs } = await import('../js/sound/chords.js');
  let weight = 0;
  for (const [name, { notes }] of Object.entries(KIT)) {
    weight += statSync(new URL(`../music/${name}.mp3`, import.meta.url)).size;
    notes.forEach(([, at, length], i) => at >= (i ? notes[i - 1][1] + notes[i - 1][2] : 0.19) || fail(`лента ${name}: запись ${i} налезает на прежнюю`));
  }
  if (weight > 2.4e6) fail(`ленты инструментов весят ${Math.round(weight / 1024)} КБ`);

  // Темы: аккорды читаются, напевы ровно по длине куплета, инструменты на месте.
  const BEATS = KIT.beat.notes.map(([name]) => name);
  for (const theme of THEMES) {
    chord(theme.home);
    cast(theme).forEach((name) => KIT[name] || fail(`тема ${theme.id}: нет инструмента ${name}`));
    for (const [name, text] of Object.entries(theme.parts)) {
      const bars = text.split('|');
      if (bars.length % 8) fail(`тема ${theme.id}: в куплете ${name} тактов ${bars.length}`);
      bars.forEach((bar) => bar.trim().split(' ').forEach(chord));
      ((theme.tunes || {})[name] || []).forEach((tune) => {
        if (tune.split('|').length !== bars.length) fail(`тема ${theme.id}: напев не по длине куплета ${name}`);
        tune.split(/[| ]+/).filter(Boolean).forEach((item) => {
          const [step, note, hold] = item.split(':');
          if (!(Number(step) < theme.steps && pitch(note) > 60 && pitch(note) < 86 && Number(hold) > 0)) fail(`тема ${theme.id}: в напеве ${item}`);
        });
      });
    }
    theme.plan.forEach(([name]) => theme.parts[name] || fail(`тема ${theme.id}: нет куплета ${name}`));
  }

  // Десять часов музыки: каждую ноту есть чем сыграть, напевы не трутся об аккорды, темы чередуются.
  const tune = createTune();
  const turns = {};
  let was = null, bars = 0, rubbing = 0, sung = 0;
  for (let time = 0; time < 36000;) {
    const { theme, notes, step, steps } = tune.bar(time % 7200 > 5400);
    time += step * steps;
    bars++;
    if (theme !== was) {
      if (was && Math.abs(was.fifths - theme.fifths) > 5) fail(`музыка: из ${was.id} в ${theme.id} слишком далеко`);
      turns[theme.id] = (turns[theme.id] || 0) + 1;
      was = theme;
    }
    if (!notes.some(({ layer }) => layer === 'comp')) fail(`музыка: в такте темы ${theme.id} нет аккорда`);
    for (const { at, who, note, gain, hold, layer } of notes) {
      const near = BEATS.includes(who) ? 0 : Math.min(...KIT[who].notes.map(([one]) => Math.abs(one - note)));
      if (!(at >= 0 && at < steps && gain > 0 && gain < 1 && hold >= 0 && near < 5)) fail(`музыка: ${theme.id}, ${layer} ${who} ${note} в шаг ${at}, сила ${gain}, держать ${hold}`);
      if (layer !== 'air') continue;
      sung++;
      if (notes.some((one) => one.layer === 'comp' && one.at <= at + 1 && one.at + one.hold > at + 1 && rubs(one.note, note))) rubbing++;
    }
  }
  const often = THEMES.map(({ id }) => turns[id] || 0);
  if (Math.min(...often) < Math.max(...often) * 0.7) fail(`музыка: темы звучат не поровну: ${often}`);
  if (rubbing > sung * 0.03) fail(`музыка: напевы трутся об аккорды ${rubbing} раз из ${sung}`);
  if (SCALE.some((note) => ![9, 0, 2, 4, 7].includes(note % 12))) fail('звоны событий не из ля-минорной пентатоники');

  // Ансамбль играет понарошечному пульту, время идёт само, а вместо лент — тишина со щелчком в начале.
  globalThis.window.OfflineAudioContext = class {
    constructor(channels, length, rate) {
      this.sampleRate = rate;
    }

    decodeAudioData(data, done) {
      const samples = new Float32Array(this.sampleRate);
      samples[Math.round((MARK + 0.03) * this.sampleRate)] = 0.8;
      done({ sampleRate: this.sampleRate, getChannelData: () => samples });
    }
  };
  const web = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) });
  const { createBand } = await import('../js/sound/band.js');
  const { bring, tape } = await import('../js/sound/stock.js');
  while (!bring(Object.keys(KIT))) await new Promise((done) => setTimeout(done, 5));
  globalThis.fetch = web;
  Object.keys(KIT).forEach((name) => Math.abs(tape(name).notes[0].at - KIT[name].notes[0][1] - 0.03) > 0.001 && fail(`лента ${name}: сдвиг по щелчку найден неверно`));

  const heard = [];
  let tick = null;
  const real = globalThis.setInterval;
  globalThis.setInterval = (fn) => (tick = fn);
  const desk = { now: 0, live: true, strip: (player) => player, play: (sample, how) => heard.push(how) };
  const band = createBand(desk);
  band.start();
  globalThis.setInterval = real;
  let holes = 0;
  for (let i = 0; i < 36000; i++) {
    desk.now += 0.1;
    if (i % 170 === 0) band.mood = (i / 170) % 4;
    const before = heard.length;
    tick();
    if (heard.slice(before).some(({ at, gain, rate, hold }) => at < desk.now - 0.01 || !(gain > 0 && gain < 1.3) || !(rate > 0.74 && rate < 1.35) || !(hold >= 0))) fail('музыка: нота опоздала или не того размера');
  }
  const times = heard.map(({ at }) => at).sort((a, b) => a - b);
  times.forEach((at, i) => (holes = i ? Math.max(holes, at - times[i - 1]) : 0));
  if (holes > 3.6) fail(`музыка: тишина ${holes.toFixed(1)} с`);
  console.log(`Звук: ${Object.keys(all).length} заготовок, ленты инструментов ${Math.round(weight / 1024)} КБ, тем ${THEMES.length}, за десять часов ${bars} тактов, напев задевает аккорд ${rubbing} раз из ${sung}, самая долгая пауза ${holes.toFixed(1)} с`);
}

// ---------- 9 ----------
{
  const root = new URL('../', import.meta.url);
  const read = (file) => readFileSync(new URL(file, root), 'utf8');
  const files = readdirSync(new URL('js/', root), { recursive: true }).map((name) => `js/${name}`).filter((name) => name.endsWith('.js') && !name.startsWith('js/lang/'));
  const { LANGS } = await import('../js/lang.js');

  // Русские надписи в коде: t('…'), plural('…|…') и разметка с пометками data-t и data-t-label.
  const keys = new Set();
  const plain = (text) => text.replace(/\\'/g, "'");
  for (const file of files.concat('index.html')) {
    const text = read(file).replace(/^\s*(\/\/|\*|\/\*).*$/gm, '').replace(/<!--[^]*?-->/g, '');
    for (const [, key] of text.matchAll(/\b(?:t|plural)\('((?:[^'\\]|\\.)*)'/g)) keys.add(plain(key));
    for (const [, key] of text.matchAll(/\bdata-t(?: [^>]*)?>([^<]+)</g)) keys.add(key);
    for (const [tag] of text.matchAll(/<[^<>]*\bdata-t-label\b[^<>]*>/g)) keys.add(tag.match(/aria-label="([^"]+)"/)[1]);
    // Что осталось по-русски мимо перевода. Ошибки и заметки для разработчика можно не переводить.
    if (/dice\/|party\/(mail|qr|code)|lang\.js|index\.html|nouns\.js/.test(file)) continue;
    const rest = text.replace(/\b(?:new Error|console\.warn)\('[^']*'/g, '').replace(/\b(?:t|plural)\('(?:[^'\\]|\\.)*'/g, '').replace(/\bdata-t(?: [^>]*)?>[^<]+</g, '').replace(/<[^<>]*\bdata-t-label\b[^<>]*>/g, '').replace(/\/\/.*$/gm, '');
    for (const line of rest.split('\n')) if (/[а-яё]/i.test(line)) fail(`${file}: надпись мимо перевода: ${line.trim().slice(0, 90)}`);
  }
  const marks = (text) => (text.match(/\{\w+\}/g) || []).sort().join();
  for (const { id } of LANGS) {
    if (id === 'ru') continue;
    const { default: words } = await import(`../js/lang/${id}.js`);
    for (const key of keys) {
      if (!words[key]) fail(`${id}: нет перевода «${key}»`);
      else if (marks(key.split('|')[0]) !== marks(words[key].split('|')[0])) fail(`${id}: в переводе «${words[key]}» не те вставки`);
      else if (id !== 'uk' && /[а-яё]/i.test(words[key])) fail(`${id}: русские буквы в «${words[key]}»`);
    }
    for (const key of Object.keys(words)) if (!keys.has(key)) fail(`${id}: лишний перевод «${key}»`);
  }
  console.log(`Языки: ${LANGS.length}, надписей ${keys.size}`);
  if (process.argv.includes('--keys')) console.log([...keys].join('\n'));
}

// ---------- 10 ----------
{
  const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
  const layer = read('css/repaint.css'), colours = read('css/style.css');
  for (const [mark] of (read('js/art.js') + ICONS.join('')).matchAll(/(fill|stroke)="var\(--[\w-]+\)"/g)) {
    if (!layer.includes(`[${mark.replace(/"/g, "'")}]`)) fail(`css/repaint.css: нет краски для ${mark} из картинок`);
  }
  for (const color of ['plum', ...HUES]) {
    for (const name of [color, `${color}-side`]) if (!layer.includes(`[fill='var(--${name})']`)) fail(`css/repaint.css: нет краски --${name} для картинок`);
  }
  for (const color of HUES) if (!layer.includes(`.hue-${color} { --hue: url(#paint-${color}); }`)) fail(`css/repaint.css: нет краски для рычагов цвета ${color}`);
  for (const [, name] of layer.matchAll(/url\(#(?:paint|line|fill)-([\w-]+)\)/g)) {
    if (!new RegExp(`--${name}: #[\\da-f]{6};`).test(colours)) fail(`css/repaint.css: цвета --${name} нет в :root`);
  }
}

// ---------- 11 ----------
{
  const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  for (let n = 2; n <= MOST; n++) {
    const field = fieldFor(n), { arms, part, track, last, house, trail, houses, yards, colors, seats } = field, name = `Лудо на ${n}`;
    if (arms !== Math.max(4, n) || track !== arms * part || track !== trail.length) fail(`${name}: клеток не столько`);
    const spots = trail.concat(...houses, ...yards);
    spots.forEach((spot, i) => spots.slice(i + 1).some((other) => apart(spot, other) < 0.78) && fail(`${name}: кружки налезают друг на друга`));
    trail.forEach((spot, i) => {
      const gap = apart(spot, trail[(i + 1) % track]);
      if (gap < 0.95 || gap > 1.1) fail(`${name}: дорожка рвётся после клетки ${i}`);
    });
    houses.forEach((home, corner) => {
      const way = [trail[cellOf(field, corner, last)], ...home];
      way.slice(1).forEach((spot, i) => (apart(spot, way[i]) > 1.05 || apart(spot, [5, 5]) > apart(way[i], [5, 5])) && fail(`${name}: дом ${corner} не на месте`));
      // Со старта идут туда, куда показывает стрелка, а до него рукой подать от площадки.
      const start = trail[corner * part], next = trail[corner * part + 1], a = (field.heads[corner] * Math.PI) / 180;
      if (apart(next, [start[0] + Math.sin(a), start[1] - Math.cos(a)]) > 0.1) fail(`${name}: стрелка угла ${corner} смотрит не туда`);
      if (Math.min(...yards[corner].map((spot) => apart(spot, start))) > 2.2) fail(`${name}: угол ${corner} далеко от старта`);
    });
    const [first] = yards[0], lean = (Math.atan2(first[0] - 5, 5 - first[1]) * 180) / Math.PI;
    if (Math.abs(((lean - field.lean[0] + 540) % 360) - 180) > 1) fail(`${name}: площадка не там, где о ней думают`);
    if (new Set(seats[n]).size !== n || seats[n].some((corner) => !colors[corner]) || new Set(colors).size !== arms) fail(`${name}: игроки сели не по углам`);
    // Ходят по кругу, по часовой стрелке.
    if (seats[n].some((corner, i) => i && n > 2 && (corner - seats[n][i - 1] + arms) % arms > (n < 4 ? 2 : 1))) fail(`${name}: ходят не по кругу`);
    if (!choices(n).includes(usual(n)) || choices(n).some((count) => count > house || count > yards[0].length || !/\d/.test(timePhrase(n, count)))) fail(`${name}: столько фишек не бывает`);
  }
  if (String(fieldFor(2).trail[0]) !== '0,3' || String(fieldFor(4).trail[10]) !== '7,0') fail('Лудо: старт не на своей клетке');

  let games = 0, rolls = 0;
  for (let round = 0; round < 2100; round++) {
    const n = 2 + (round % (MOST - 1)), list = choices(n), count = list[Math.floor(round / 7) % list.length], field = fieldFor(n);
    const game = ludo.newGame(Array.from({ length: n }, (_, i) => `Игрок ${i + 1}`), count, round % n);
    let tries = 0, last = null;
    for (let left = 60000; game.phase !== 'over'; left--) {
      if (!left) fail('Лудо: партия не заканчивается');
      remember('ludo', ludo.SAVE, { game, last }, 0.1);
      const who = game.turn, { pieces } = game.players[who], before = JSON.stringify(game.players);
      if (game.phase === 'ready') {
        const value = fairValue();
        ludo.roll(game, value);
        rolls++;
        tries++;
        continue;
      }
      const ways = ludo.moves(game), six = game.roll === 6;
      if (game.phase === 'stuck') {
        if (ways.length) fail('Лудо: ход есть, а его не дают');
        const alone = !pieces.some((place) => place >= 0 && place <= field.last);
        ludo.skip(game);
        if ((game.turn === who) !== (six || (alone && tries < ludo.TRIES))) fail('Лудо: попыток не столько, сколько положено');
        if (game.turn !== who || six) tries = 0;
        if (JSON.stringify(game.players) !== before) fail('Лудо: фишки сдвинулись без хода');
        continue;
      }
      const { piece, to } = ways[Math.floor(random(0, ways.length))], from = pieces[piece];
      if (from === YARD ? !six || to !== 0 : to - from !== game.roll) fail(`Лудо: с ${from} на ${to} при ${game.roll}`);
      const done = ludo.move(game, piece);
      last = Object.assign({ n: (last ? last.n : 0) + 1 }, done);
      if (done.eaten && game.players[done.eaten[0]].pieces[done.eaten[1]] !== YARD) fail('Лудо: съеденная фишка осталась на поле');
      const spots = [].concat(...game.players.map(({ corner, pieces: places }) => places.map((place, k) => String(spotOf(field, corner, place, k)))));
      if (new Set(spots).size !== n * count) fail('Лудо: две фишки на одной клетке');
      if (game.phase !== 'over' && game.turn !== (six ? who : (who + 1) % n)) fail('Лудо: ход перешёл не туда');
      tries = 0;
    }
    const best = ludo.winner(game), sum = (key) => game.players.reduce((all, one) => all + one[key], 0);
    if (best !== game.turn || ludo.rank(game, best) !== 1 || ludo.passed(game, best) < 90) fail('Лудо: победил не тот');
    if (sum('ate') !== sum('lost')) fail('Лудо: съеденных и потерянных фишек не поровну');
    games++;
  }
  console.log(`Лудо: ${games} партий на 2–${MOST} игроков, в среднем ${Math.round(rolls / games)} бросков`);
}

// ---------- 12 ----------
{
  const place = document.createElement;
  if (!place) document.createElement = () => ({ style: {}, setAttribute() {}, getContext: () => null });
  const { MINIS, SHORTS } = await import('../js/marathon/list.js');
  const all = MINIS.concat(SHORTS), ids = all.map(({ id }) => id), short = new Set(SHORTS.map(({ id }) => id));
  if (new Set(ids).size !== ids.length) fail('у двух мини-игр одинаковый id');
  for (const game of all) {
    for (const part of ['title', 'rule', 'how', 'more', 'tv', 'pad']) if (typeof game[part] !== 'function') fail(`мини-игра ${game.id}: нет ${part}`);
    if (Boolean(game.short) !== short.has(game.id)) fail(`мини-игра ${game.id}: перебивка она или нет?`);
    for (const n of [2, 8]) if (![game.rule(n), game.how(n)].concat(game.more(n)).every((line) => typeof line === 'string' && line.length > 9)) fail(`мини-игра ${game.id}: под «?» пустая строка, игроков ${n}`);
  }

  // Нажатия. Поля at и time заняты: своё поле с таким именем телевизор примет за номер игры и нажатие выбросит.
  for (const id of ids) {
    const code = readFileSync(new URL(`../js/marathon/games/${id}.js`, import.meta.url), 'utf8');
    for (const [press] of code.matchAll(/key\.act\(\{[^}]*\}/g)) if (/\b(at|time)\b/.test(press)) fail(`мини-игра ${id}: в нажатии заняты поля at и time: ${press}`);
  }
  // Настоящие проходят как есть, а мусор — нет. Время — не раньше начала игры и не позже, чем сейчас.
  const now = Date.now(), press = { do: 'aim', at: 7, time: now - 500, id: 3, sum: 0, x: -0.4, y: 1.25, yes: false, ready: true, list: [], values: [6, 1], place: [2, 0, 1] };
  if (JSON.stringify(tidy(press, now - 9000)) !== JSON.stringify(press)) fail('нажатия: настоящее не прошло или изменилось');
  if (tidy(press, now - 100).time !== now - 100 || tidy(Object.assign({}, press, { time: now + 1e7 }), 0).time > Date.now()) fail('нажатия: время не в пределах игры');
  for (const key of Object.keys(press)) {
    for (const trash of [null, undefined, 'x', '', '5', {}, [null], ['x'], [0.5], [[1]], NaN, Infinity, -1e300, ...(['x', 'y'].includes(key) ? [] : [0.5]), ...(['yes', 'ready'].includes(key) ? [1] : [true]), ...(['list', 'values', 'place'].includes(key) ? [1, Array(41).fill(1)] : [[1]])]) {
      if ((key === 'do' && typeof trash === 'string') || (key === 'time' && typeof trash === 'number')) continue;
      if (tidy(Object.assign({}, press, { [key]: trash }), 0)) fail(`нажатия: прошло ${key} = ${String(JSON.stringify(trash))}`);
    }
  }
  if (!isKeys([0, -0.5]) || !isKeys([1, 2, '9280....'], true) || [[], [NaN], ['x'], [null], [1, '9280'], [[1]], [true], [1e300]].some((keys) => isKeys(keys))) fail('рычаги: проверка пропускает не то');

  // Порядок игр: сколько просили, без повторов подряд и без любимчиков.
  const seen = {};
  let breaks = 0, evenings = 0;
  for (const count of [5, 10, 15, 20, 30]) {
    for (let n = 0; n < 400; n++) {
      const plan = makePlan(count, MINIS.map(({ id }) => id), SHORTS.map(({ id }) => id));
      if (plan.filter((id) => !short.has(id)).length !== count) fail(`марафон на ${count}: мини-игр не столько`);
      if (plan.some((id, i) => id === plan[i + 1])) fail('одна и та же игра два раза подряд');
      if (short.has(plan[plan.length - 1])) fail('последней должна быть мини-игра');
      plan.forEach((id) => (seen[id] = (seen[id] || 0) + 1));
      breaks += plan.filter((id) => short.has(id)).length / count;
      evenings++;
    }
  }
  // «Другая игра»: вид тот же, подряд не повторяется, а отвергнутая за вечер больше не приходит.
  for (let n = 0; n < 2000; n++) {
    const count = [5, 10, 30][n % 3], plan = makePlan(count, MINIS.map(({ id }) => id), SHORTS.map(({ id }) => id)), kinds = plan.map((id) => short.has(id));
    const passed = [], at = Math.floor(Math.random() * plan.length), kind = (kinds[at] ? SHORTS : MINIS).map(({ id }) => id), shown = [plan[at]];
    for (let press = 1; press < kind.length; press++) {
      another(plan, at, kind, passed);
      if (plan.slice(at).some((id) => shown.includes(id))) fail('отвергнутая мини-игра вернулась');
      shown.push(plan[at]);
    }
    another(plan, at, kind, passed);
    if (plan[at] === shown[shown.length - 1]) fail('«Другая игра» дала ту же самую');
    if (plan.some((id, i) => short.has(id) !== kinds[i])) fail('«Другая игра» дала игру другого вида');
    if (n % 3 < 2) continue;
    // На длинном вечере одна замена не должна поставить одинаковые рядом.
    const long = makePlan(30, MINIS.map(({ id }) => id), SHORTS.map(({ id }) => id)), spot = Math.floor(Math.random() * long.length);
    another(long, spot, (short.has(long[spot]) ? SHORTS : MINIS).map(({ id }) => id), []);
    for (const mine of [true, false]) if (long.filter((id) => short.has(id) === mine).some((id, i, list) => id === list[i + 1])) fail('после замены одинаковые мини-игры подряд');
  }
  if (breaks / evenings < 0.8 || breaks / evenings > 1.2) fail(`перебивок на мини-игру ${breaks / evenings}`);
  for (const list of [MINIS, SHORTS]) {
    const often = list.map(({ id }) => seen[id] || 0);
    if (Math.max(...often) > Math.min(...often) * 1.12) fail(`какая-то мини-игра выпадает чаще других: ${often}`);
  }

  // «Найди пару»: у любых двух карт общая ровно одна картинка, и картинок на всех хватает.
  const deck = makeDeck();
  if (ICONS.length !== deck.length || new Set(ICONS).size !== ICONS.length) fail(`картинок ${ICONS.length}, а карт ${deck.length}`);
  deck.forEach((card, i) => {
    if (card.length !== SIDE + 1 || card.some((icon) => !ICONS[icon])) fail(`«Найди пару»: карта ${i} не такая`);
    deck.slice(i + 1).forEach((other) => card.filter((icon) => other.includes(icon)).length !== 1 && fail(`«Найди пару»: у карты ${i} с другой не одна общая картинка`));
  });

  // «Горки и лестницы»: доска честная, и всегда есть о чём подумать.
  let turns = 0, slow = 0;
  for (let n = 0; n < 400; n++) {
    const jumps = makeField(), from = Object.keys(jumps).map(Number), ends = from.concat(from.map((k) => jumps[k]));
    if (from.length !== LADDERS + SLIDES || from.filter((k) => jumps[k] > k).length !== LADDERS) fail('«Горки и лестницы»: вещей на доске не столько');
    if (new Set(ends).size !== ends.length || ends.some((k) => k < 2 || k >= LAST)) fail('«Горки и лестницы»: лестница и горка на одной клетке');
    slow += caution(jumps) / 400;
    for (let at = 0; at < LAST; turns += 1 / 400) {
      const one = Math.random() < 0.35;
      at = settle(jumps, Math.min(LAST, at + fairValue() + (one ? 0 : fairValue())), one);
    }
  }
  if (slow < 0.28 || slow > 0.5 || turns < 6 || turns > 13) fail(`«Горки и лестницы»: один кубик лучше в ${slow.toFixed(2)} мест, ходов до финиша ${turns.toFixed(1)}`);

  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  if (!same(ranking([5, 9, 9, null, 1]), [3, 1, 1, 0, 4])) fail('места по счёту считаются неверно');
  if (!same(ranking([0, 0, null], false), [0, 0, 0])) fail('ни у кого ничего не вышло, а место есть');
  if (!same([1, 2, 3, 4, 8, 0].map((n) => points(n, true, false)), [5, 3, 2, 1, 1, 0])) fail('очки за перебивку не те');
  if (points(1, false, false) !== 10 || points(1, false, true) !== 20 || points(0, false, true) !== 0) fail('очки за мини-игру не те');
  if (!same(standing([3, 7, 7, 1]), [1, 2, 0, 3])) fail('порядок в таблице не тот');

  const { LANGS } = await import('../js/lang.js');
  for (const { id } of LANGS) {
    const words = NOUNS[id] || [];
    if (words.length !== NOUNS.ru.length || new Set(words).size !== words.length || words.some((word) => !word.trim())) fail(`слова «Художника» на языке ${id}: ${words.length} вместо ${NOUNS.ru.length} или повторы`);
  }
  console.log(`Марафон: мини-игр ${MINIS.length}, перебивок ${SHORTS.length}, вечеров ${evenings}, слов у «Художника» ${NOUNS.ru.length}`);
}

// ---------- 13 ----------
{
  const { MINIS, SHORTS } = await import('../js/marathon/list.js');
  const { THEMES, crowd, exits, left, makeMap, pack, unpack } = await import('../js/evening/map.js');
  const { CARDS, SAVE: EVENING, evening, newGame: newEvening, prize, ranks, reach } = await import('../js/evening/game.js');
  const { FIGURES } = await import('../js/dice/shapes.js');
  const { CARD_TEXTS, pictureOf } = await import('../js/evening/cards.js');
  const { MEDAL_TEXTS, THEME_HINTS, THEME_NAMES, minutesOf, planFor } = await import('../js/evening/words.js');
  const minis = MINIS.map(({ id }) => id), shorts = SHORTS.map(({ id }) => id), any = (n) => Math.floor(Math.random() * n);

  // Карты: до финиша можно дойти по любой дороге, назад ни одна не ведёт, клеткам не тесно.
  let maps = 0, forks = 0, tight = 9;
  for (let players = 2; players <= 8; players++) {
    for (const size of [1, 2, 3]) {
      const { length, ring } = planFor(players, size);
      for (let n = 0; n < 8; n++) {
        const map = makeMap(length, players, Math.random, ring), { spots, lanes, kinds } = map;
        if (ring && spots[0].join() !== spots[length].join()) fail(`карта на ${length}: кольцо не замкнулось`);
        for (let cell = 0; cell < spots.length; cell++) {
          const ways = exits(map, cell);
          if ((cell === length) !== !ways.length) fail(`карта на ${length}: клетка ${cell} — тупик`);
          if (ways.length > 1 !== (kinds[cell] === 'fork')) fail(`карта на ${length}: развилка ${cell} не отмечена`);
          ways.forEach((way) => Math.hypot(spots[way.cell][0] - spots[cell][0], spots[way.cell][1] - spots[cell][1]) > 2.3 && fail(`карта на ${length}: от клетки ${cell} далеко до следующей`));
          if (left(map, cell) > 200) fail(`карта на ${length}: дорога из клетки ${cell} ходит по кругу`);
        }
        lanes.forEach(({ theme, first, count }) => (!THEMES[theme] || count < 2 || first <= length) && fail(`карта на ${length}: ответвление ${theme} не такое`));
        if (!lanes.length) fail(`карта на ${length} без развилок`);
        tight = Math.min(tight, map.near);
        const text = pack(map), again = unpack(text);
        if (pack(again) !== text || again.ring !== ring || again.kinds.join() !== kinds.join() || text.length > 1700) fail('карта испортилась в дороге к телефонам');
        maps++;
        forks += lanes.length;
      }
    }
  }
  if (tight < 1.25) fail(`на карте клетки в ${tight.toFixed(2)} шага друг от друга: тесно`);

  // Вечера: ответы случайные, а правила настоящие.
  const cards = {};
  let turns = 0, played = 0, parties = 0;
  for (let n = 0; n < 420; n++) {
    const players = 2 + (n % 7), size = 1 + (n % 3), { length, ring, laps } = planFor(players, size), game = newEvening(makeMap(length, players, Math.random, ring), players, laps), { men, map } = game;
    let steps = 0, games = 0, coins = 0, passed = 0, firsts = 0, rushes = 0;
    const look = () => {
      coins = men.reduce((sum, man) => sum + man.coins, 0);
      if (men.some((man) => man.coins < 0 || !Number.isInteger(man.coins))) fail('вечер: монет меньше нуля');
      if (men.some(({ at }) => !map.spots[at])) fail('вечер: фишка вне карты');
      if (men.some(({ lap, place }) => lap > game.led + 1 || (place && lap !== laps - 1))) fail('вечер: круги сосчитаны не так');
      if (steps++ > 20000) throw new Error('вечер не кончается');
    };
    const stage = {
      lap: async (i, first) => {
        passed++;
        firsts += first ? 1 : 0;
        if (men[i].at || men[i].trail.length) fail('вечер: круг начинается не со старта');
      },
      rush: async () => rushes++,
      minis: () => minis, shorts: () => shorts, idle: () => n % 5 === 0 && any(4) === 0, keep: () => remember('evening', EVENING, { ids: men.map((one, i) => `phone${i}`), names: men.map((one, i) => `Игрок ${i + 1}`), shapes: FIGURES.slice(0, players), game: Object.assign({}, game, { map: pack(map) }) }, 0.3), away: async () => n % 5 === 0 && any(6) === 0,
      begin: async () => turns++, roll: async (i, count) => Array.from({ length: count }, fairValue),
      ask: async (i, { ways, options, rivals }) => any((ways || options || rivals || [0, 1]).length),
      card: async (i, id) => (cards[id] = (cards[id] || 0) + 1),
      contest: async (id, who, { short }) => {
        if (short !== shorts.includes(id)) fail(`вечер: ${id} — перебивка или нет?`);
        games++;
        return ranking(who.map(() => any(5)));
      },
      over: async () => {},
    };
    for (const name of ['round', 'hop', 'land', 'coins', 'item', 'fly', 'finish', 'prizes', 'last', 'medals']) stage[name] = async () => look();
    await evening(game, stage);
    if (game.phase !== 'over' || !men.some(({ place }) => place) || games < 3) fail('вечер закончился не так');
    if (firsts !== laps - 1 || passed < firsts || rushes !== (laps > 1 ? 1 : 0)) fail(`вечер на ${laps}: кругов ${passed}, первыми ${firsts}, последний начинали ${rushes}`);
    if (men[ranks(game)[0]].coins !== Math.max(...men.map((man) => man.coins))) fail('вечер: победил не тот');
    if (!coins) fail('вечер: монеты кончились у всех');
    played += games;
    parties++;
  }
  for (const id of Object.keys(CARDS)) {
    if (!cards[id]) fail(`сюрприз ${id} ни разу не выпал`);
    if (!CARD_TEXTS[id] || !pictureOf(id).includes('<path')) fail(`у сюрприза ${id} нет слов или картинки`);
  }
  for (const id of Object.keys(THEMES)) if (!THEME_NAMES[id] || !THEME_HINTS[id]) fail(`у улицы ${id} нет названия`);
  if (Object.keys(MEDAL_TEXTS).length !== 6 || [1, 2, 3].map(minutesOf).join() !== '30,60,120') fail('вечер: наград не столько');
  if (prize(1, 4, false) !== 8 || prize(4, 4, false) !== -4 || prize(1, 2, true, true) !== 10 || prize(0, 3, false) !== 0) fail('вечер: монеты за место не те');
  if (crowd(8, 'start').length !== 8 || crowd(1, 'plain').length !== 1 || reach(unpack(pack(makeMap(20, 2))), 0, 3).length !== 3) fail('вечер: фишки стоят не так');
  console.log(`Вечер игр: карт ${maps}, развилок на каждой ${(forks / maps).toFixed(1)}, вечеров ${parties}, ходов ${Math.round(turns / parties)}, игр ${(played / parties).toFixed(1)}`);
}

// ---------- 14 ----------
{
  // Все css загружены сразу, поэтому правило просто про «.won» из одной игры испортит экран другой. Мини-игры живут в одном
  // файле, но и там у каждой свой раздел: общее имя у двух игр однажды закрыло кнопки «Блефа».
  const folder = new URL('../css/', import.meta.url), names = {}, bare = {};
  const SHARED = ['value', 'first', 'key', 'tile', 'seat', 'seats', 'name', 'cheers', 'cheer', 'words', 'panel', 'tally', 'actions', 'call', 'choice', 'crown', 'icon', 'bar', 'info', 'gain', 'stamp', 'sheet', 'middle', 'kept', 'ring', 'spark', 'setup', 'track', 'deeds', 'lit', 'tv', 'reminder', 'card', 'folk', 'fuse', 'aloft', 'badge', 'picks', 'plane', 'podium', 'tag', 'touch', 'marathon-pad', 'light-pad', 'float', 'of-7', 'of-8', 'wheel', 'laid', 'grid', 'answers'];
  const read = (file) => readFileSync(new URL(file, folder), 'utf8');
  const [, ...games] = read('marathon-games.css').split(/\/\* -{10} (.+?) -{10} \*\//), sections = [];
  for (let i = 0; i < games.length; i += 2) if (!games[i].startsWith('Телефон')) sections.push([`marathon-games.css, «${games[i]}»`, games[i + 1]]);
  if (sections.length < 25) fail(`css: разделов мини-игр только ${sections.length}`);
  readdirSync(folder).filter((file) => file.endsWith('.css') && !['repaint.css', 'marathon-games.css'].includes(file)).map((file) => [file, read(file)]).concat(sections).forEach(([file, css]) => {
    const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
    (text.match(/[^{}]+(?=\{)/g) || []).forEach((group) => group.split(',').map((one) => one.trim()).forEach((selector) => {
      (selector.match(/\.[a-z][\w-]*/gi) || []).forEach((name) => ((names[name.slice(1)] = names[name.slice(1)] || new Set()).add(file)));
      const first = selector.match(/^\.([a-z][\w-]*)(?:[:\s>].*)?$/i);
      if (first) (bare[first[1]] = bare[first[1]] || new Set()).add(file);
    }));
  });
  for (const name of Object.keys(bare)) if (names[name].size > 1 && !SHARED.includes(name) && !name.startsWith('hue-')) fail(`css: правило «.${name}» из ${Array.from(bare[name]).join(', ')} задевает ${Array.from(names[name]).join(', ')}`);
}

// ---------- 15 ----------
{
  const { CELLS, DISTRICTS, FLOORS, FOUNTAIN, LIFT, LOTS, SETS, TRAP, setOf } = await import('../js/tycoon/city.js');
  const bank = await import('../js/tycoon/game.js');
  const { CARD_TEXTS, pictureFor } = await import('../js/tycoon/cards.js');
  const { sign } = await import('../js/tycoon/signs.js');
  const { DISTRICT_NAMES, PLACE_NAMES, kinds, optionsOf } = await import('../js/tycoon/words.js');
  const { FIGURES } = await import('../js/dice/shapes.js');
  const any = (n) => Math.floor(Math.random() * n), pick = (list) => list[any(list.length)];

  // Город: сорок клеток, у каждой есть имя и картинка, а чем дороже место, тем дороже в нём гостить.
  if (CELLS.length !== 40 || LOTS.length !== 28 || SETS.length !== 10 || DISTRICTS.length !== DISTRICT_NAMES.length) fail('«Магнат»: город не такой');
  if (CELLS[LIFT].kind !== 'lift' || CELLS[TRAP].kind !== 'trap' || CELLS[FOUNTAIN].kind !== 'fountain') fail('«Магнат»: лифт или фонтан не на своём месте');
  CELLS.forEach(({ id, kind, price }, i) => ((price && !PLACE_NAMES[id]) || (kind !== 'what' && !/<(path|circle|rect)/.test(sign(id)))) && fail(`«Магнат»: у клетки ${i} нет имени или картинки`));
  LOTS.filter((cell) => CELLS[cell].kind === 'shop').forEach((cell, i, list) => {
    const { price, rents, floor } = CELLS[cell], before = i ? CELLS[list[i - 1]] : null;
    if (rents.length !== FLOORS + 1 || rents.some((n, k) => k && n <= rents[k - 1]) || (before && (before.price > price || before.rents.some((n, k) => n > rents[k])))) fail(`«Магнат»: плата на клетке ${cell} не такая`);
    if (floor % 2 || price % 2) fail(`«Магнат»: полцены клетки ${cell} — не целое число`);
  });
  for (let n = 2; n <= 8; n++) for (const kind of [1, 2, 3]) if (kinds(n).length !== 3 || (optionsOf(n, kind).laps === 0) !== (kind === 3)) fail('«Магнат»: партия не та');

  // Сдача должника. from сдаётся, ход у Ани (0); дальше по очереди — платёж Вики (2) и конец хода, если их не отменили.
  const broke = (names, from, to, paid = true) => {
    const game = bank.newGame(names, { first: 0 }), [cell] = LOTS;
    Object.assign(game.players[from], { cash: 10, keys: 1 });
    game.own[cell] = from;
    const debt = { from, to, sum: 30, why: 'birthday' };
    Object.assign(game, { phase: 'debt', debt, todo: [Object.assign({ do: 'pay' }, debt)].concat(paid ? { do: 'pay', from: 2, to: 0, sum: 30, why: 'birthday' } : [], { do: 'end' }) });
    const event = bank.quit(game), after = game.phase, did = [];
    for (let next = bank.step(game); next && did.length < 9; next = bank.step(game)) did.push(next.do);
    return [event.do, after, did.join('+'), game.phase, game.turn, game.players.map(({ cash, out }) => (out ? 'нет' : cash)).join('/'), game.own[cell], game.players[Math.max(to, 0)].keys].join(' ');
  };
  const names = ['Аня', 'Боря', 'Вика'];
  for (const [text, has, wants] of [
    ['в чужой ход: Аня получает своё и от Вики, ходит Вика', broke(names, 1, 0), 'broke busy pay+turn ready 2 1540/нет/1470 0 1'],
    ['в свой ход: очередь отменяется, ходит Боря', broke(names, 0, 2), 'broke busy turn ready 1 нет/1500/1510 2 1'],
    ['в чужой ход, должен банку: место снова ничьё', broke(names, 1, bank.BANK, false), 'broke busy turn ready 2 1500/нет/1500 -1 0'],
    ['в чужой ход вдвоём: партия окончена', broke(names.slice(0, 2), 1, 0, false), 'broke busy over over 0 1510/нет 0 1'],
    ['в свой ход вдвоём: партия окончена', broke(names.slice(0, 2), 0, 1, false), 'broke busy over over 0 нет/1510 1 1'],
  ]) if (has !== wants) fail(`«Магнат»: сдача должника ${text}. Должно быть «${wants}», а вышло «${has}»`);

  const cards = {}, seenDo = {}, quits = { own: 0, foreign: 0 };
  let parties = 0, turns = 0, full = 0, fullTurns = 0, wins = 0;
  for (let round = 0; round < 420; round++) {
    const n = 2 + (round % 7), kind = 1 + (round % 3), options = Object.assign(optionsOf(n, kind), { first: round % n });
    let game = bank.newGame(Array.from({ length: n }, (_, i) => `Игрок ${i + 1}`), options), mine = 0;
    const { rentOf, whole } = bank;

    /** Всё ли в порядке после события; из банка и фонтана пришло ровно столько, сколько сказано. */
    let had = game.players.reduce((sum, { cash }) => sum + cash, 0) + game.pool;
    const total = () => game.players.reduce((sum, { cash }) => sum + cash, 0) + game.pool;
    const look = (fresh = 0) => {
      if (Math.abs(total() - had - fresh) > 0.01) fail(`«Магнат»: монет стало больше на ${total() - had} вместо ${fresh}`);
      had = total();
      game.players.forEach(({ cash, at, out }, i) => (cash < 0 || !Number.isInteger(cash) || !CELLS[at] || (out && (cash || game.own.includes(i)))) && fail('«Магнат»: у игрока не то'));
      for (const cell of LOTS) {
        const level = game.level[cell], near = setOf(cell).map((one) => game.level[one]);
        if (level && (!whole(game, cell) || setOf(cell).some((one) => game.pawned[one]) || level > FLOORS || Math.max(...near) - Math.min(...near) > 1)) fail(`«Магнат»: дома на клетке ${cell} стоят не так`);
        if (game.own[cell] < 0 && (level || game.pawned[cell] || rentOf(game, cell))) fail(`«Магнат»: ничья клетка ${cell} не пустая`);
      }
    };
    const spent = (act, ...args) => {
      const before = total(), done = act(game, ...args);
      had += total() - before; // стройка, залог и торги — с банком, их цену проверяем отдельно
      return done;
    };

    /** Между ходами каждый строит, выкупает и меняется. */
    const deal = () => bank.alive(game).forEach((i) => {
      for (let left = 12; left; left--) {
        const cell = pick(LOTS), { cash } = game.players[i], wall = bank.barrier(game, i, cell), able = !wall && cash > 250;
        if (wall && spent(bank.build, i, cell)) fail('«Магнат»: дом построен там, где нельзя');
        if (able && (!spent(bank.build, i, cell) || game.players[i].cash !== cash - CELLS[cell].floor)) fail('«Магнат»: дом стоит не столько');
        if (game.pawned[cell] && game.own[cell] === i && cash > 500 && (!spent(bank.redeem, i, cell) || game.players[i].cash !== cash - bank.ransom(cell))) fail('«Магнат»: выкуп не такой');
      }
      const to = pick(bank.alive(game)), give = LOTS.filter((cell) => game.own[cell] === i && any(5) === 0), take = LOTS.filter((cell) => game.own[cell] === to && any(5) === 0), sum = (any(5) - 2) * 40;
      const id = any(4) ? null : bank.propose(game, { from: i, to, give, take, sum });
      if (!id) return;
      if (any(4) === 0) bank.refuse(game, id);
      else if (bank.accept(game, id) && (give.some((cell) => game.own[cell] !== to) || take.some((cell) => game.own[cell] !== i))) fail('«Магнат»: обмен прошёл не так');
      look();
    });

    /** Посреди чужого хода игрок i раздаёт почти всё, что у него есть: платить по сюрпризу ему станет нечем. */
    const splurge = (i) => {
      const to = pick(bank.alive(game)), give = LOTS.filter((cell) => game.own[cell] === i && setOf(cell).every((near) => !game.level[near]));
      const id = bank.propose(game, { from: i, to, give, take: [], sum: Math.max(0, game.players[i].cash - any(60)) });
      if (id) bank.accept(game, id);
    };

    for (let left = 60000; game.phase !== 'over'; left--) {
      if (!left) {
        fail('«Магнат»: партия не заканчивается');
        break;
      }
      const { phase, turn } = game, man = game.players[turn];
      remember('tycoon', bank.SAVE, { game, shapes: FIGURES.slice() }, 0.1);
      if (phase === 'ready') {
        mine++;
        deal();
        if (any(40) === 0) bank.skip(game); // игрок пропал
        else {
          const key = man.keys > 0, before = man.cash;
          if (man.stuck && any(3) === 0 && bank.leaveLift(game, key) && man.cash !== before - (key ? 0 : bank.FEE)) fail('«Магнат»: мастер берёт не столько');
          bank.roll(game, [fairValue(), fairValue()]);
        }
        look();
        if (any(6) === 0) game = JSON.parse(JSON.stringify(game)); // страницу открыли заново
      } else if (phase === 'busy') {
        const [due] = game.todo;
        if (round % 4 === 0 && due.do === 'pay' && due.from !== turn && any(2)) splurge(due.from);
        const event = bank.step(game);
        if (!event) fail('«Магнат»: дел нет, а игра ждёт');
        seenDo[event.do] = 1;
        if (event.do === 'card') cards[event.id] = (cards[event.id] || 0) + 1;
        // Монеты приходят от банка за старт и по карточкам, а из фонтана — всё, кроме того, что там лежит всегда.
        look(event.do === 'walk' ? event.salary : event.do === 'gain' ? (event.from === bank.POOL ? 100 : event.sum * event.who.length) : event.do === 'pay' && event.to === bank.BANK ? -event.sum : 0);
      } else if (phase === 'offer') {
        const cell = man.at, before = man.cash;
        if (any(3) && man.cash >= CELLS[cell].price) {
          if (!spent(bank.buy) || man.cash !== before - CELLS[cell].price || game.own[cell] !== turn) fail('«Магнат»: место куплено не так');
        } else bank.decline(game);
      } else if (phase === 'lot') {
        for (let k = any(14); k; k--) {
          const i = pick(bank.alive(game)), next = bank.raiseOf(game.lot.price), good = game.lot.who !== i && game.players[i].cash >= next;
          if (bank.bid(game, i, next) !== good || bank.bid(game, i, next)) fail('«Магнат»: ставка принята не так');
        }
        const { cell, price, who } = game.lot, before = who >= 0 ? game.players[who].cash : 0;
        const event = spent(bank.sold);
        if ((event.do === 'bought') !== (who >= 0) || (who >= 0 && (game.own[cell] !== who || game.players[who].cash !== before - price))) fail('«Магнат»: торги закончились не так');
      } else {
        const { from, sum } = game.debt, debtor = game.players[from], able = debtor.cash + bank.reserve(game, from) >= sum;
        if (debtor.out || debtor.cash >= sum) fail('«Магнат»: долг не у того');
        if (spent(bank.raise, from, sum) !== able) fail('«Магнат»: собрать на долг получилось не так, как обещали');
        if (able) bank.settle(game);
        else {
          const event = spent(bank.quit);
          seenDo.broke = 1;
          quits[from === turn ? 'own' : 'foreign']++;
          if (event.do !== 'broke' || !debtor.out) fail('«Магнат»: банкрот остался в игре');
          if (game.turn !== turn || game.todo.some((one) => one.from === from || one.to === from)) fail('«Магнат»: после сдачи очередь не та');
        }
        if (game.phase !== 'busy' || game.debt === undefined) fail('«Магнат»: после долга игра встала');
        look();
      }
    }
    const order = bank.ranks(game), best = order[0], left = bank.alive(game);
    if (game.players[best].out || left.some((i) => bank.worth(game, i) > bank.worth(game, best)) || bank.rankOf(game, best) !== 1) fail('«Магнат»: победил не тот');
    if (!game.laps && left.length !== 1) fail('«Магнат»: полная партия кончилась раньше времени');
    if (game.laps && game.lap > game.laps + 1) fail('«Магнат»: кругов больше, чем договорились');
    wins += best === game.first;
    parties++;
    turns += mine;
    if (!game.laps) {
      full++;
      fullTurns += mine;
    }
  }
  for (const id of Object.keys(bank.CARDS)) {
    if (!cards[id]) fail(`«Магнат»: сюрприз ${id} ни разу не выпал`);
    if (!CARD_TEXTS[id] || !/<(path|circle|rect)/.test(pictureFor(id)) || pictureFor(id).includes('undefined')) fail(`«Магнат»: у сюрприза ${id} нет слов или картинки`);
  }
  for (const what of ['free', 'stay', 'walk', 'lift', 'land', 'offer', 'pay', 'gain', 'card', 'house', 'debt', 'turn', 'over', 'broke']) if (!seenDo[what]) fail(`«Магнат»: событие ${what} ни разу не случилось`);

  // Плата: весь район — вдвое, транспорт и станции — по числу, заложенное — бесплатно.
  const probe = bank.newGame(['а', 'б']), [one] = SETS[1], [ride, next] = SETS[8], [power, water] = SETS[9], own = (cells) => cells.forEach((cell) => (probe.own[cell] = 0));
  own([one, ride, power]);
  const rent = [bank.rentOf(probe, one), bank.rentOf(probe, ride), bank.rentOf(probe, power, 9)];
  own(SETS[1].concat(next, water));
  rent.push(bank.rentOf(probe, one), bank.rentOf(probe, ride), bank.rentOf(probe, power, 9));
  probe.pawned[one] = true;
  rent.push(bank.rentOf(probe, one), bank.barrier(probe, 0, SETS[1][1]));
  if (rent.join() !== '10,30,45,20,60,108,0,pawn') fail(`«Магнат»: плата не такая: ${rent}`);
  if (!quits.foreign) fail('«Магнат»: никто не сдался в чужой ход');
  console.log(`«Магнат»: сдались в свой ход ${quits.own}, в чужой ${quits.foreign}, и партии шли дальше`);
  console.log(`«Магнат»: партий ${parties}, ходов ${Math.round(turns / parties)}, в полной — ${Math.round(fullTurns / full)}, первый побеждает в ${Math.round((wins / parties) * 100)}%`);
}

// ---------- 16 ----------
{
  // Номер вида: прежний переделывается по шагам, а будущий и непонятный не открываются.
  const form = { version: 3, fits: ({ sum }) => sum > 0, older: { 1: ({ total }) => ({ sum: total }), 2: ({ sum }) => ({ sum: sum + 1 }) } };
  if (restore({ total: 4 }, form).sum !== 5 || restore({ v: 2, sum: 1 }, form).sum !== 2 || restore({ v: 3, sum: 7 }, form).sum !== 7 || stamp({ sum: 1 }, form).v !== 3) fail('сохранения: старый вид не переделался в новый');
  if (restore({ total: 4 }, form).v !== 3 || restore(restore({ total: 4 }, form), form).sum !== 5) fail('сохранения: переделанная запись осталась с прежним номером');
  for (const data of [null, 5, 'x', true, [], {}, { v: 4, sum: 1 }, { v: 0, sum: 1 }, { v: '3', sum: 1 }, { v: 2.5, sum: 1 }, { v: 3, sum: 0 }, { v: 3 }]) if (restore(data, form) !== null) fail(`сохранения: открылась запись ${JSON.stringify(data)}`);

  // Самые первые партии Фаркла: без номера, без лучших ходов и с другими новостями. Они у кого-нибудь ещё лежат.
  const old = { game: { players: [{ name: 'Аня', score: 700 }, { name: 'Боря', score: 0 }], goal: 5000, first: 0, turn: 1, last: null, phase: 'choose', roll: [1, 2, 3], picked: [true, false, false], kept: [5, 5, 5], bank: 500 }, news: ['Аня: ', ['+700']] };
  if (!restore(old, SAVE)) fail('сохранения: старая партия Фаркла не открылась');

  for (let n = 0; n < 60; n++) {
    const plan = makePlan(5, ['paint', 'lava', 'sea'], ['tap', 'duel']), who = Array.from({ length: 2 + (n % 7) }, (_, i) => i);
    remember('marathon', MARATHON, { party: { ids: who.map((i) => `phone${i}`), names: who.map((i) => `Игрок ${i}`), hues: who.map((i) => HUES[i]), count: 5, plan, passed: n % 2 ? ['tap'] : [], round: n % (plan.length + 1), totals: who.map((i) => i * 3), wins: who.map(() => 0) } });
  }

  // Портим по одному месту. Проверка не должна падать, а с тем, что она пропустит, партию можно доиграть.
  const bank = await import('../js/tycoon/game.js'), night = await import('../js/evening/game.js'), { unpack } = await import('../js/evening/map.js');
  const any = (n) => Math.floor(Math.random() * n), few = (id) => new Error(`${id}: партия не заканчивается`);
  const finish = {
    farkle({ game }) {
      for (let left = 40000; game.phase !== 'over'; left--) {
        if (!left) throw few('Фаркл');
        if (game.phase === 'bust' || (game.phase === 'choose' && pot(game) > 250)) endTurn(game);
        else roll(game, Array.from({ length: diceLeft(game) }, fairValue));
      }
    },
    ludo({ game }) {
      for (let left = 60000; game.phase !== 'over'; left--) {
        if (!left) throw few('Лудо');
        const ways = game.phase === 'choose' ? ludo.moves(game) : [];
        if (game.phase === 'ready') ludo.roll(game, fairValue());
        else if (game.phase === 'stuck') ludo.skip(game);
        else ludo.move(game, ways[any(ways.length)].piece);
      }
      ludo.rank(game, ludo.winner(game));
    },
    tycoon({ game }) {
      for (let left = 90000; game.phase !== 'over'; left--) {
        if (!left) throw few('«Магнат»');
        if (game.phase === 'ready') bank.roll(game, [fairValue(), fairValue()]);
        else if (game.phase === 'busy') bank.step(game);
        else if (game.phase === 'offer') bank.buy(game) || bank.decline(game);
        else if (game.phase === 'lot') bank.sold(game);
        else if (!bank.raise(game, game.debt.from, game.debt.sum) || !bank.settle(game)) bank.quit(game);
      }
      bank.ranks(game);
    },
    marathon({ party }) {
      party.names.forEach((name, i) => name.length + party.totals[i].toFixed(0).length);
    },
    async evening({ ids, game }) {
      let steps = 0;
      const stage = { minis: () => ['paint', 'lava', 'sea'], shorts: () => ['tap', 'duel'], idle: () => false, keep() {}, away: async () => false, roll: async (i, count) => Array.from({ length: count }, fairValue), ask: async () => 0, contest: async (id, who) => who.map((i, place) => place + 1) };
      for (const name of ['round', 'begin', 'hop', 'land', 'coins', 'card', 'item', 'fly', 'lap', 'rush', 'finish', 'prizes', 'last', 'medals', 'over']) stage[name] = async () => { if (steps++ > 60000) throw few('вечер'); };
      await night.evening(Object.assign(game, { map: unpack(game.map) }), stage);
      night.ranks(game).forEach((i) => ids[i].length);
    },
  };
  /** Все места в записи: пути вроде ['game', 'players', 0, 'name']. */
  const paths = (data, path = []) => (data && typeof data === 'object' ? [].concat(...Object.keys(data).map((key) => [path.concat(key)].concat(paths(data[key], path.concat(key))))) : []);
  let spoiled = 0, passed = 0;
  for (const id of Object.keys(finish)) {
    const { form: kind, list } = saves[id];
    for (const good of list) {
      if (!decent(good)) fail(`записки: в партии ${id} есть текст не в поле name или names, телефоны такую записку отбросят`);
      for (const path of paths(good)) {
        for (const trash of [undefined, null, 'x', '', -7, 0.5, 1e9, true, [], {}, [null]]) {
          if (Math.random() > 0.25) continue;
          const copy = JSON.parse(JSON.stringify(good)), last = path[path.length - 1], at = path.slice(0, -1).reduce((one, key) => one[key], copy);
          if (trash === undefined) delete at[last];
          else at[last] = trash;
          const data = restore(JSON.parse(JSON.stringify(copy)), kind);
          spoiled++;
          if (!data) continue;
          passed++;
          try {
            await finish[id](data);
          } catch (error) {
            fail(`сохранения: ${id}, ${path.join('.')} = ${JSON.stringify(trash)} прошло проверку, а партия сломалась: ${error.message}`);
          }
        }
      }
    }
  }
  console.log(`Сохранения: испорчено ${spoiled}, из них не помешали игре ${passed}, остальные игра не открыла`);
}

// ---------- 17 ----------
{
  const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
  let copies = 0;
  /** Спросить сервер, у которого память — storage. Копия каждый раз новая: прошлую проверку сервер помнит десять секунд. */
  const ask = async (storage, { path = '/health', method = 'GET', accept = '*/*' } = {}) => {
    const { Pulse, default: server } = await import(`../relay/worker.js?${copies++}`);
    const PULSE = { idFromName: (name) => name, get: () => new Pulse({ storage }) };
    const answer = await server.fetch(new Request(`https://kubik.test${path}`, { method, headers: { Accept: accept } }), { PULSE });
    return { status: answer.status, headers: answer.headers, text: await answer.text() };
  };
  const memory = (own) => {
    const data = {};
    return Object.assign({ get: async (key) => data[key], put: async (key, value) => (data[key] = value) }, own);
  };
  const good = memory(), html = { accept: 'text/html,*/*' };
  const [first, second] = [await ask(good), await ask(good)].map(({ status, text }) => Object.assign(JSON.parse(text), { status }));
  if (first.status !== 200 || !first.ok || first.n !== 1 || second.n !== 2) fail('сервер: /health не видит, что память работает');

  const [broken, silent] = await Promise.all([ask(memory({ put: () => Promise.reject(new Error('<b>места нет</b>')) }), html), ask(memory({ get: () => new Promise(() => {}) }))]);
  if (broken.status !== 503 || silent.status !== 503 || JSON.parse(silent.text).ok) fail('сервер: память не работает, а /health говорит, что всё хорошо');
  if (broken.text.includes('<b>') || !broken.text.includes('места нет')) fail('сервер: причину поломки на странице не показать или она попала туда разметкой');

  const page = await ask(good, html);
  if (!page.text.includes('Сервер работает') || /<script|\bgap:|\binset:|:has\(|\b(min|max|clamp)\(/.test(page.text)) fail('сервер: страницу /health не покажут старые телевизоры');
  for (const { headers } of [page, broken, silent]) if (headers.get('Cache-Control') !== 'no-store' || headers.get('Vary') !== '*') fail('сервер: ответ /health останется в запасе sw.js, и мёртвый сервер покажется живым');
  if ((await ask(good, { path: '/' })).status !== 404 || (await ask(good, { method: 'POST' })).status !== 405) fail('сервер: отвечает на то, чего не умеет');

  const settings = JSON.parse(read('relay/wrangler.jsonc').replace(/(^|\s)\/\/.*$/gm, '')), code = await import(`../relay/${settings.main}`);
  const classes = Object.keys(code).filter((name) => name !== 'default').sort().join(), known = Object.keys(settings.exports);
  if (known.slice().sort().join() !== classes || settings.durable_objects.bindings.map((one) => one.class_name).sort().join() !== classes) fail(`relay/wrangler.jsonc: объекты в настройках и в коде разные, в коде ${classes}`);
  if (known.some((name) => settings.exports[name].storage !== 'sqlite')) fail('relay/wrangler.jsonc: на бесплатном тарифе объекты бывают только на SQLite');
  // Пробному сайту то же, что и сайту для всех: платформа сама ничего туда не переносит. Счётчики при этом у каждого свои.
  const same = ({ durable_objects: { bindings }, ratelimits, vars, version_metadata: build }) => JSON.stringify([bindings, ratelimits.map(({ name, simple }) => [name, simple]), vars, build]);
  const { test } = settings.env;
  if (same(test) !== same(settings) || test.name !== `${settings.name}-test`) fail('relay/wrangler.jsonc: пробный сайт (env.test) настроен не так, как сайт для всех');
  const counters = settings.ratelimits.concat(test.ratelimits).map((one) => one.namespace_id);
  if (new Set(counters).size !== counters.length) fail('relay/wrangler.jsonc: у пробного сайта и сайта для всех общий счётчик');
  const hidden = read('.assetsignore').split('\n');
  for (const what of ['.*', 'relay', '*.md', '*.mjs']) if (!hidden.includes(what)) fail(`.assetsignore: нет ${what}, и на сайт попадёт лишнее`);
  // Адрес, которого игра не знает, — это прежняя связь и код из цифр: так и было с koobik.app, пока его сюда не вписали.
  if (!read('index.html').includes(`'https://${HOMES[0]}/'`)) fail('index.html: со старого адреса ведёт не туда');
  for (const host of ['koobik.app', 'kubik-test.qqmarzy.workers.dev']) if (!atHome(host)) fail(`js/party/link.js: ${host} — наш сайт, а связь на нём будет прежняя`);
  for (const host of ['koobik.app.evil.com', 'xkoobik.app', 'qqmarzy.github.io', 'evilqqmarzy.workers.dev']) if (atHome(host)) fail(`js/party/link.js: ${host} — не наш сайт`);
  if (settings.workers_dev !== false || settings.routes || test.workers_dev !== true || test.routes) fail('relay/wrangler.jsonc: у сайта для всех адрес только koobik.app, у пробного — только workers.dev');
  console.log(`Сервер ${settings.name}: /health правдив, объектов в настройках ${known.length}`);
}

// ---------- 18 ----------
{
  const { status } = spawnSync(process.execPath, [fileURLToPath(new URL('check-relay.mjs', import.meta.url))], { stdio: 'inherit' });
  if (status) process.exitCode = 1;
}

// ---------- 19 ----------
{
  // Страница, у которой есть только то, о чём спрашивает awake.js, и часы, которые идут по команде.
  const real = [setTimeout, setInterval, clearInterval, Date.now], heard = {}, listen = (what, fn) => (heard[what] = (heard[what] || []).concat(fn));
  let now = Date.now(), timers = [], last = 0, videos = [], stands = false, locks = [], answer = 'silence', seen = true;
  const later = (every) => (fn, ms) => (timers.push({ id: ++last, at: now + ms, fn, every: every && ms }), last);
  [globalThis.setTimeout, globalThis.setInterval, globalThis.clearInterval, Date.now] = [later(false), later(true), (id) => (timers = timers.filter((one) => one.id !== id)), () => now];
  const pass = async (ms) => {
    for (const end = now + ms; ; ) {
      await new Promise(setImmediate);
      const next = timers.filter(({ at }) => at <= end).sort((a, b) => a.at - b.at)[0];
      if (!next) return (now = end);
      now = next.at;
      if (next.every) next.at += next.every;
      else timers = timers.filter((one) => one !== next);
      next.fn();
    }
  };
  const film = () => {
    const born = now, video = { plays: 0, duration: 600, play: () => video.plays++, addEventListener() {}, get currentTime() { return stands ? 0 : (now - born) / 1000; } };
    return { children: [video, { style: {} }], setAttribute() {}, remove: () => (videos = videos.filter((one) => one !== video)), video };
  };
  globalThis.document = {
    documentElement: { classList: { toggle() {} } }, get visibilityState() { return seen ? 'visible' : 'hidden'; }, addEventListener: listen,
    createElement: film, body: { append: ({ video }) => videos.push(video) },
  };
  globalThis.window = { addEventListener: listen };
  const lock = () => ({ on: true, told() {}, addEventListener(what, fn) { this.told = fn; }, release() { this.on = false; this.told(); } });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: 'NetCast', wakeLock: { request: () => (locks.push(null), answer === 'silence' ? new Promise(() => {}) : Promise.resolve(locks[locks.length - 1] = lock())) } } });
  const { picky, shade, stayAwake } = await import('../js/awake.js');
  const tell = (what) => heard[what].forEach((fn) => fn());

  stayAwake(true, { tv: true });
  tell('click');
  await pass(3000);
  if (!picky || locks.length !== 1 || videos.length !== 1) fail('экран: просьбу, на которую ещё не ответили, повторяем или ролика нет');
  await pass(3000);
  answer = 'yes';
  tell('click');
  await pass(100);
  if (locks.length !== 2 || !locks[1].on) fail('экран: телевизор промолчал, и больше мы его не просим');
  locks[1].release();
  await pass(1500);
  if (locks.length !== 3 || !locks[2].on) fail('экран: разрешение забрали, а новое не попросили');
  seen = false;
  locks[2].release();
  await pass(30000);
  const { plays } = videos[0];
  if (locks.length !== 3) fail('экран: просим, пока страницы не видно');
  seen = true;
  tell('visibilitychange');
  await pass(100);
  if (locks.length !== 4 || videos[0].plays <= plays) fail('экран: страница вернулась, а ролик стоит или разрешения нет');
  const [film1] = videos;
  stands = true;
  await pass(65000);
  if (videos.length !== 1 || videos[0] === film1) fail('экран: ролик встал, а новый не завели');
  await pass(100000);
  const [film2] = videos;
  await pass(200000);
  if (videos[0] !== film2) fail('экран: ролик, который не идёт совсем, заводим без конца');
  stayAwake(false);
  if (locks[3].on || videos.length || timers.some(({ every }) => every)) fail('экран: играть закончили, а телевизор всё не гаснет');
  // Два часа игры, и кубики почти всё время летят. Ролик не должен дойти до конца ни разу: у LG после этого гаснет экран.
  stands = false;
  stayAwake(true, { tv: true });
  const films = new Set();
  let oldest = 0;
  for (let k = 0; k < 720; k++) {
    shade(k % 40 > 0);
    await pass(10000);
    if (videos.length !== 1) fail(`экран: роликов ${videos.length}`);
    films.add(videos[0]);
    oldest = Math.max(oldest, videos[0].currentTime);
  }
  if (oldest > 0.8 * 600 || films.size < 15 || films.size > 30) fail(`экран: ролик дошёл до ${oldest} секунд из 600, сменили ${films.size} раз`);
  stayAwake(false);
  stayAwake(true);
  stayAwake(false);
  await pass(5000);
  if (locks.some((one) => one && one.on)) fail('экран: разрешение пришло, когда уже не нужно, и осталось');
  [globalThis.setTimeout, globalThis.setInterval, globalThis.clearInterval, Date.now] = real;
  console.log(`Экран телевизора: просьб ${locks.length}, все разрешения возвращены, за два часа роликов ${films.size}, самый старый прожил ${Math.round(oldest / 60)} мин`);
}

// ---------- 20 ----------
{
  const { status } = spawnSync(process.execPath, [fileURLToPath(new URL('check-screens.mjs', import.meta.url))], { stdio: 'inherit' });
  if (status) process.exitCode = 1;
}

if (!process.exitCode) console.log('✓ всё сходится');
process.exit();
