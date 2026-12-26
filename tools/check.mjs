// Быстрая проверка без экрана: node tools/check.mjs
//
// 1. Таблица бросков большого кубика точно совпадает с физикой.
// 2. Большой кубик из любого положения выпадает нужным числом и ложится в середину.
// 3. Горсть: числа верные, кубики лежат ровно, не друг в друге и не за бортиком.
// 4. Очки Фаркла и вероятность фаркла сходятся с известными.
// 5. Партии на 2–6 игроков идут по кругу и честно заканчиваются.
// 6. В коде нет опечаток, из-за которых страница не откроется, и слов, которых не знают
//    браузеры телевизоров 2020 года.
// 7. QR-код рисуется правильно, а телевизор и телефоны слышат друг друга.
// 8. Звуки без перегруза и щелчков по краям, музыка играет без пропусков и не вылезает из нот.
// 9. Все надписи переведены на все языки, а лишних переводов и непереводимых надписей нет.
// 10. Для каждого цвета из картинок есть краска, которую не испортит браузер Samsung.
// 11. Лудо: поле как на настоящей доске, ходы по правилам, партии на 2–4 игроков заканчиваются.
// 12. Марафон: порядок игр, очки и места; у каждой мини-игры есть всё, что нужно, а у «Художника» —
//     поровну слов на всех языках.

import { readFileSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

import { THROWS } from '../js/dice/throws.js';
import { simulate, FRAME, HALF } from '../js/dice/physics.js';
import { createThrower, fairValue, topValue } from '../js/dice/throw.js';
import { toss } from '../js/dice/toss.js';
import { yaw } from '../js/dice/math.js';
import { BUSTS, bestPick, score } from '../js/farkle/rules.js';
import { diceLeft, endTurn, leaders, newGame, pot, rank, roll } from '../js/farkle/game.js';
import { HOUSES, LAST, TRAIL, YARD, YARDS, cellOf, spotOf } from '../js/ludo/field.js';
import * as ludo from '../js/ludo/game.js';
import { HUES } from '../js/marathon/hues.js';
import { NOUNS } from '../js/marathon/nouns.js';
import { another, makePlan, points, ranking, standing } from '../js/marathon/plan.js';
import { qrCells } from '../js/party/qr.js';
import * as tones from '../js/sound/tones.js';
import { MOODS, SCALE, createTune } from '../js/sound/tune.js';

const fail = (text) => {
  if (!process.exitCode) console.error(`✗ ${text}`);
  process.exitCode = 1;
};
const random = (a, b) => a + Math.random() * (b - a);
const middle = (list) => list.sort((a, b) => a - b)[list.length >> 1].toFixed(2);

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
  const room = createRoom({ saved: null, compose: () => ({ stage: 'lobby' }), onPeople() {}, onLink() {}, onAct: (who, what) => acts.push(`${who.name} ${what.n}`) });
  room.seat(true, 2);
  const phone = (id, name) => {
    const one = { state: null };
    one.guest = createGuest({ code: room.code, id, name, onState: (state) => (one.state = state), onQuiet() {}, onLink() {} });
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

  room.remove('other', true);
  await until(() => other.state.out.other === 'removed' && late.state.people.some((one) => one.id === 'late'), 'лишнего убрали, а ждавший вошёл сам');
  room.close(true);
  await until(() => anna.state.closed, 'комната закрылась');
  [anna, other, late].forEach((one) => one.guest.close());
  console.log(`Приставка: комната на ${urls.length} серверах, нажатий ${acts.length}, все дошли по порядку`);
}

// ---------- 8 ----------
{
  const { CRISP, WARM } = tones;
  const all = {
    knock: () => tones.knock(CRISP, Math.random(), random(1, 2.2)), clack: () => tones.clack(CRISP), tap: () => tones.tap(CRISP), peg: () => tones.peg(CRISP, 72),
    whoosh: () => tones.whoosh(CRISP), drop: () => tones.drop(CRISP, 76), boom: () => tones.boom(WARM), splat: () => tones.splat(CRISP), firework: () => tones.firework(CRISP), sigh: () => tones.sigh(WARM, 60, 0.6, 2),
    bell: () => tones.bell(WARM, 77), keys: () => tones.keys(WARM, 60), pad: () => tones.pad(WARM, 60), bass: () => tones.bass(WARM, 38),
    kick: () => tones.kick(CRISP), brush: () => tones.brush(CRISP), hat: () => tones.hat(CRISP), shaker: () => tones.shaker(CRISP), snap: () => tones.snap(CRISP),
  };
  for (const [name, make] of Object.entries(all)) {
    const data = make();
    const top = data.reduce((max, v) => Math.max(max, Math.abs(v)), 0); // NaN тоже поймается
    if (!(top > 0.95 && top < 1.0001)) fail(`звук ${name}: громкость ${top}`);
    if (Math.abs(data[0]) > 0.02 || Math.abs(data[data.length - 1]) > 0.02) fail(`звук ${name}: щелчок на краю`);
  }

  // Ансамбль играет понарошечному пульту, время идёт само.
  const { createBand, tuneUp } = await import('../js/sound/band.js');
  const { take } = await import('../js/sound/stock.js');
  tuneUp();
  await new Promise((done) => {
    const wait = setInterval(() => take('snap0') && done(clearInterval(wait)), 20);
  });
  const notes = [];
  let tick = null;
  const real = globalThis.setInterval;
  globalThis.setInterval = (fn) => (tick = fn);
  const desk = { now: 0, strip: (player) => player, play: (sample, how) => notes.push(how) };
  const band = createBand(desk);
  band.start();
  globalThis.setInterval = real;
  let holes = 0;
  for (let i = 0; i < 6000; i++) {
    desk.now += 0.1;
    if (i % 170 === 0) band.mood = (i / 170) % MOODS;
    const before = notes.length;
    tick();
    if (notes.slice(before).some(({ at, gain, rate }) => at < desk.now - 0.01 || !(gain > 0 && gain < 1.3) || !(rate > 0.75 && rate < 1.34))) fail('музыка: нота опоздала или не того размера');
  }
  const times = notes.map(({ at }) => at).sort((a, b) => a - b);
  times.forEach((at, i) => (holes = i ? Math.max(holes, at - times[i - 1]) : 0));
  if (holes > 1.6) fail(`музыка: тишина ${holes.toFixed(1)} с`);

  const tune = createTune();
  const range = { bass: [28, 52], keys: [48, 70], pad: [48, 70], bell: [64, 88] };
  const songs = new Set();
  for (let bar = 0; bar < 2000; bar++) {
    const lists = tune.bar(bar % 300 < 200 ? 1 : 2);
    if (lists.length !== MOODS) fail('музыка: настроений не столько');
    lists.forEach((list) => list.forEach(([step, voice, note]) => {
      if (!(step >= 0 && step < 16)) fail(`музыка: шаг ${step}`);
      if (range[voice] && !(note >= range[voice][0] && note <= range[voice][1])) fail(`музыка: ${voice} играет ${note}`);
    }));
    songs.add(lists[1].filter(([, voice]) => voice === 'bell').map(([step, , note]) => `${step}:${note}`).join(' '));
  }
  if (SCALE.some((note) => ![9, 0, 2, 4, 7].includes(note % 12))) fail('звоны событий не из ля-минорной пентатоники');
  console.log(`Звук: ${Object.keys(all).length} заготовок, 10 минут музыки — ${notes.length} нот, самая долгая пауза ${holes.toFixed(1)} с, разных тактов мелодии ${songs.size}`);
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
    // Что осталось по-русски мимо перевода. Ошибки для разработчика можно не переводить.
    if (/dice\/|party\/(mail|qr)|lang\.js|index\.html|nouns\.js/.test(file)) continue;
    const rest = text.replace(/\b(?:t|plural)\('(?:[^'\\]|\\.)*'/g, '').replace(/\bdata-t(?: [^>]*)?>[^<]+</g, '').replace(/<[^<>]*\bdata-t-label\b[^<>]*>/g, '').replace(/\/\/.*$/gm, '');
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
  for (const [mark] of read('js/art.js').matchAll(/(fill|stroke)="var\(--[\w-]+\)"/g)) {
    if (!layer.includes(`[${mark.replace(/"/g, "'")}]`)) fail(`css/repaint.css: нет краски для ${mark} из js/art.js`);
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
  const apart = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
  const taken = new Set(TRAIL.concat(...HOUSES).map(String));
  if (TRAIL.length !== 40 || taken.size !== 56) fail('Лудо: клетки повторяются');
  TRAIL.forEach((spot, i) => apart(spot, TRAIL[(i + 1) % 40]) !== 1 && fail(`Лудо: дорожка рвётся после клетки ${i}`));
  HOUSES.forEach((house, corner) => {
    const way = [TRAIL[cellOf(corner, LAST)], ...house, [5, 5]];
    way.slice(1).forEach((spot, i) => apart(spot, way[i]) !== 1 && fail(`Лудо: дом ${corner} не на месте`));
    if (YARDS[corner].some((a) => TRAIL.some((b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.95))) fail(`Лудо: угол ${corner} налезает на дорожку`);
  });
  if (String(TRAIL[0]) !== '0,3' || String(TRAIL[10]) !== '7,0') fail('Лудо: старт не на своей клетке');

  let games = 0, rolls = 0;
  for (let round = 0; round < 1800; round++) {
    const n = 2 + (round % 3), count = 2 + (Math.floor(round / 3) % 3);
    const game = ludo.newGame(Array.from({ length: n }, (_, i) => `Игрок ${i + 1}`), count, round % n);
    let tries = 0;
    for (let left = 6000; game.phase !== 'over'; left--) {
      if (!left) fail('Лудо: партия не заканчивается');
      const who = game.turn, { pieces } = game.players[who], before = JSON.stringify(game.players);
      if (game.phase === 'ready') {
        const value = fairValue();
        ludo.roll(game, value);
        rolls++;
        tries++;
        continue;
      }
      const list = ludo.moves(game), six = game.roll === 6;
      if (game.phase === 'stuck') {
        if (list.length) fail('Лудо: ход есть, а его не дают');
        const alone = !pieces.some((place) => place >= 0 && place <= LAST);
        ludo.skip(game);
        if ((game.turn === who) !== (six || (alone && tries < ludo.TRIES))) fail('Лудо: попыток не столько, сколько положено');
        if (game.turn !== who || six) tries = 0;
        if (JSON.stringify(game.players) !== before) fail('Лудо: фишки сдвинулись без хода');
        continue;
      }
      const { piece, to } = list[Math.floor(random(0, list.length))], from = pieces[piece];
      if (from === YARD ? !six || to !== 0 : to - from !== game.roll) fail(`Лудо: с ${from} на ${to} при ${game.roll}`);
      const done = ludo.move(game, piece);
      if (done.eaten && game.players[done.eaten[0]].pieces[done.eaten[1]] !== YARD) fail('Лудо: съеденная фишка осталась на поле');
      const spots = [].concat(...game.players.map(({ corner, pieces: places }) => places.map((place, k) => String(spotOf(corner, place, k)))));
      if (new Set(spots).size !== n * count) fail('Лудо: две фишки на одной клетке');
      if (game.phase !== 'over' && game.turn !== (six ? who : (who + 1) % n)) fail('Лудо: ход перешёл не туда');
      tries = 0;
    }
    const best = ludo.winner(game), sum = (key) => game.players.reduce((all, one) => all + one[key], 0);
    if (best !== game.turn || ludo.rank(game, best) !== 1 || ludo.passed(game.players[best]) < 90) fail('Лудо: победил не тот');
    if (sum('ate') !== sum('lost')) fail('Лудо: съеденных и потерянных фишек не поровну');
    games++;
  }
  console.log(`Лудо: ${games} партий на 2–4 игроков, в среднем ${Math.round(rolls / games)} бросков`);
}

// ---------- 12 ----------
{
  const place = document.createElement;
  if (!place) document.createElement = () => ({ style: {}, setAttribute() {}, getContext: () => null });
  const { MINIS, SHORTS } = await import('../js/marathon/list.js');
  const all = MINIS.concat(SHORTS), ids = all.map(({ id }) => id), short = new Set(SHORTS.map(({ id }) => id));
  if (new Set(ids).size !== ids.length) fail('у двух мини-игр одинаковый id');
  for (const game of all) {
    for (const part of ['title', 'rule', 'how', 'tv', 'pad']) if (typeof game[part] !== 'function') fail(`мини-игра ${game.id}: нет ${part}`);
    if (Boolean(game.short) !== short.has(game.id)) fail(`мини-игра ${game.id}: перебивка она или нет?`);
  }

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

  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  if (!same(ranking([5, 9, 9, null, 1]), [3, 1, 1, 0, 4])) fail('места по счёту считаются неверно');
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

if (!process.exitCode) console.log('✓ всё сходится');
process.exit();
