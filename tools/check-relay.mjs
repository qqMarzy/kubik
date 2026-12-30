// Проверка сервера приставки из relay/: node tools/check-relay.mjs [сколько случайных вечеров] [номер первого]
//
// Запускает настоящий код сервера в понарошечном Cloudflare (cloud.mjs) и играет с ним роли телевизора, телефонов и
// посторонних. Номера случаев — из спецификации, раздел 12. То же самое, но коротко, делает и tools/check.mjs.

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

import { LENGTH, SIGNS, isCode, readCode } from '../js/party/code.js';
import { newCode } from '../relay/room.js';
import * as server from '../relay/worker.js';
import { createBrowser, createClock, createCloud } from './cloud.mjs';

const SECOND = 1000, MINUTE = 60 * SECOND, HOUR = 60 * MINUTE;
const settings = JSON.parse(readFileSync(new URL('../relay/wrangler.jsonc', import.meta.url), 'utf8').replace(/(^|\s)\/\/.*$/gm, ''));

const fail = (text) => {
  if (!process.exitCode) console.error(`✗ сервер: ${text}`);
  process.exitCode = 1;
};
// Случай свой, с номером: вечер, в котором что-то сломалось, можно повторить.
let seed = 1;
const chance = () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return (seed >>> 8) / 16777216;
};
const random = (n) => Math.floor(chance() * n), one = (list) => list[random(list.length)];
const mark = () => crypto.randomUUID();

// ---------- Телевизор и телефон, которые умеют только говорить с сервером ----------

export class Page {
  constructor(cloud, clock, name, { net = `198.51.100.${random(250)}`, id = mark() } = {}) {
    Object.assign(this, { cloud, clock, name, net, mark: id, code: 0, got: [], n: 0, term: 0, owner: '', door: null, on: false });
  }

  /** Просьба впустить или открыть комнату. Впустили — помним пропуск. */
  async ask(path, note, options) {
    const answer = await this.cloud.fetch(path, Object.assign({ net: this.net, method: 'POST', body: JSON.stringify(Object.assign({ v: 1 }, note)) }, options));
    const data = await answer.json();
    if (data.pass) Object.assign(this, { room: data.room, id: data.id, pass: data.pass, n: 0 });
    await this.clock.settle();
    return data.why || 'ok';
  }

  open() {
    this.main = true;
    return this.ask('/v1/rooms', {});
  }

  join(code, more) {
    return this.ask('/v1/join', Object.assign({ as: 'phone', code, mark: this.mark }, more));
  }

  /** Подключиться. hello — чем представиться; без него — только открыть соединение. */
  async connect(hello = { t: 'hello', v: 1, pass: this.pass }, room = this.room) {
    const { webSocket: line } = await this.cloud.fetch(`/v1/room/${room}`, { net: this.net, headers: { Upgrade: 'websocket' } });
    if (!line) return false;
    Object.assign(this, { line, code: 0, bye: 0, on: true });
    line.onmessage = ({ data }) => this.line === line && this.hear(data);
    line.onclose = ({ code }) => {
      if (this.line !== line) return;
      if (this.bye && this.bye !== code) fail(`сервер сказал ${this.bye}, а закрыл с ${code}`);
      Object.assign(this, { code, on: false });
    };
    if (hello) await this.say(hello);
    await this.clock.settle();
    return this.on;
  }

  hear(data) {
    if (data === 'pong') return this.got.push({ t: 'pong' });
    if (data[0] !== '{') return this.got.push({ t: 'pic', data }); // кусок картинки доходит как есть
    const note = JSON.parse(data);
    this.got.push(note);
    if (note.t === 'bye') Object.assign(this, { bye: note.code, code: note.code, on: false });
    if (note.t === 'welcome') Object.assign(this, { n: Math.max(this.n, note.n || 0), welcome: note });
    if (note.t === 'welcome' || note.t === 'owner') Object.assign(this, { owner: note.t === 'owner' ? note.id : note.owner, term: note.term, wait: note.wait });
    if (note.t === 'vote') this.poll = note.vote; // номер идущего голосования знает каждый, кто за столом
    if (note.t === 'door' || (note.t === 'welcome' && this.main)) this.door = note;
    return undefined;
  }

  async say(note) {
    if (this.on) this.line.send(typeof note === 'string' ? note : JSON.stringify(note));
    await this.clock.settle();
  }

  /** Команда владельца. Вернёт отказ или '' — сделано. */
  async order(t, more, { n = ++this.n, term = this.term } = {}) {
    this.got = [];
    await this.say(Object.assign({ t, term, n }, more));
    const reply = this.last('re');
    return reply ? reply.why || '' : 'молчит';
  }

  /** Просьба участника: отвечают на неё, только если отказали. */
  async wish(t, more) {
    this.got = [];
    await this.say(Object.assign({ t }, more));
    const reply = this.last('re');
    return reply ? reply.why : '';
  }

  last(t) {
    return this.got.filter((note) => note.t === t).pop();
  }

  /** Сеть пропала: закрылось соединение или, если молча, — ни одна сторона не знает. */
  async cut(silent) {
    if (silent) this.line.mute = true;
    else this.line.close();
    Object.assign(this, { on: false, code: 0, bye: 0 });
    await this.clock.settle();
  }
}

/** Понарошечный мир: сцена для одного случая. vars — настройки сервера, если нужны другие. */
async function scene(names, play, vars = {}) {
  const clock = createClock(), cloud = createCloud(server, Object.assign({}, settings, { vars: Object.assign({}, settings.vars, vars) }), clock);
  const world = {
    clock, cloud,
    pass: (ms) => clock.pass(ms),
    page: (name, options) => new Page(cloud, clock, name, options),
    /** Войти по коду с экрана и подключиться. */
    async enter(page, more) {
      const why = await page.join(world.tv.door.code, more);
      if (why === 'ok') await page.connect();
      return why;
    },
    /** Что говорит телевизор о столе: сидят все, кто назван. */
    seat: (pages, { state = 'open', played = [] } = {}) => world.tv.say({ t: 'table', state, seats: pages.map(({ id }) => id), played: played.map(({ id }) => id) }),
    room: () => cloud.stored('Room')[0].data,
    owner: () => world.room().owner.id,
    /** Все, у кого есть соединение, думают об этом так же, как сервер. */
    agree(pages, what) {
      const { id, term } = world.room().owner;
      if (pages.some((page) => page.on && (page.owner !== id || page.term !== term))) fail(`${what}: страницы и сервер считают владельцами разных`);
    },
  };
  try {
    world.tv = world.page('телевизор');
    if ((await world.tv.open()) !== 'ok' || !(await world.tv.connect())) return fail('телевизор не смог открыть комнату');
    const pages = [];
    for (const name of names) {
      const page = world.page(name);
      if ((await world.enter(page)) !== 'ok') fail(`${name} не вошла по коду с экрана`);
      pages.push(page);
      await world.seat(pages);
    }
    world.pages = pages;
    await play(world, ...pages);
  } finally {
    clock.stop();
    cloud.close();
  }
  return undefined;
}

const cases = {};

// ---------- Вход ----------

cases['1. Вход по коду'] = () => scene(['Аня'], async ({ tv, cloud, seat, page }, anya) => {
  const { code } = tv.door, later = page('Боря');
  if (!isCode(code) || !/^[\w-]{22}$/.test(tv.door.ticket)) fail(`код ${code} или билет не того вида`);
  if ((await later.join(code)) !== 'ok' || later.id === anya.id || !(await later.connect())) fail('верный код не впустил новым игроком');
  if (!tv.got.some((note) => note.t === 'pad' && note.id === later.id && note.on)) fail('телевизор не узнал о вошедшем');
  for (const state of ['busy', 'full']) {
    await seat([anya], { state });
    const calls = cloud.count('Room');
    if ((await page('опоздавший').join(code)) !== state) fail(`при ${state} впустили или сказали не то`);
    if (cloud.count('Room') !== calls) fail(`при ${state} чужие просьбы будят комнату`);
  }
  if ((await page('чужой').join('222222')) !== 'none') fail('несуществующий код куда-то впустил');
});

cases['2. Снимок QR-кода'] = () => scene(['Аня', 'Боря'], async ({ tv, page }, anya, borya) => {
  const { code, ticket } = tv.door, guest = page('гость');
  if ((await guest.join(code, { ticket })) !== 'ok') fail('билет из QR не впустил');
  if ((await page('чужой').join(code, { ticket: 'x'.repeat(22) })) !== 'none') fail('впустил выдуманный билет');
  if ((await anya.order('code')) !== '' || tv.door.code === code || anya.door.code !== tv.door.code) fail('владелец не сменил код');
  if ((await page('чужой').join(code, { ticket })) !== 'none' || (await page('чужой').join(code)) !== 'none') fail('прежние код или билет впустили после смены');
  if (![anya, borya].every(({ on }) => on)) fail('смена кода кого-то отключила');
});

cases['3 и 14. Подбор кодов'] = () => scene(['Аня'], async ({ tv, cloud, page, pass }) => {
  const calls = cloud.count('Room'), notes = tv.got.length, answers = {};
  const guess = async (who) => {
    let code = tv.door.code;
    while (code === tv.door.code) code = newCode();
    const why = await who.join(code);
    answers[why] = (answers[why] || 0) + 1;
  };
  const thief = page('взломщик');
  for (let i = 0; i < 1000; i++) {
    thief.net = `2001:db8:7:7::${i.toString(16)}`; // адресов у него сколько угодно, а сеть одна
    await guess(thief);
  }
  if (answers.none !== 60 || answers.slow !== 940) fail(`с одной сети за минуту разобрали кодов: ${answers.none}, а можно 60`);
  await pass(MINUTE);
  answers.none = 0;
  const crowd = Array.from({ length: 30 }, (_, i) => page('толпа', { net: `2001:db8:${i}:1::${i}` }));
  for (let i = 0; i < 600; i++) await guess(crowd[i % 30]);
  if (answers.none > 120 + 30 * 5) fail(`толпа с тридцати сетей перебрала за минуту ${answers.none} кодов`);
  if (cloud.count('Room') !== calls || tv.got.length !== notes) fail('перебор кодов будит комнаты или виден на телевизоре');
  const camera = page('камера', { net: '2001:db8:3:1::99' });
  if ((await camera.join(tv.door.code, { ticket: tv.door.ticket })) !== 'ok') fail('пока подбирают коды, по QR не войти');
});

cases['4 и 5. Чужой номер и роль'] = () => scene(['Аня', 'Боря'], async ({ tv, seat, owner, page, room }, anya, borya) => {
  tv.got = [];
  await borya.say({ t: 'msg', from: anya.id, id: anya.id, d: { id: anya.id } });
  if (tv.last('msg').from !== borya.id) fail('телефон подписался чужим номером');
  const liar = page('обманщик');
  if ((await liar.join(tv.door.code, { id: anya.id, role: 'main', owner: true, term: 1 })) !== 'ok' || liar.id === anya.id) fail('номер выбирает не сервер');
  await liar.connect({ t: 'hello', v: 1, pass: liar.pass, id: tv.id, role: 'main' });
  await seat([anya, borya, liar]);
  if (liar.welcome.role || owner() !== anya.id || room().main.id !== tv.id) fail('роль можно присвоить себе');
});

cases['6 и 43. Телефон говорит за телевизор'] = () => scene(['Аня'], async ({ tv, enter, page, seat, room }, anya) => {
  for (const note of [{ t: 'table', state: 'open', seats: [] }, { t: 'drop', id: anya.id }, { t: 'end' }, { t: 'pic' }, { t: 'ack', k: 1 }, { t: 'msg', to: [anya.id], d: { s: 1 } }]) {
    const liar = page('обманщик');
    await enter(liar);
    await seat([anya, liar]);
    anya.got = [];
    await liar.say(note);
    if (liar.code !== 4400) fail(`телефон прислал ${note.t}, а его не отключили`);
    if (!anya.on || !tv.on || anya.last('msg') || room().room.closed || room().room.seats.length !== 2) fail(`телефон прислал ${note.t}, и это сработало`);
  }
});

cases['7. Записка доходит только тем, кого назвали'] = () => scene(['Аня', 'Боря', 'Вика'], async ({ tv, enter, page }, anya, borya, vika) => {
  const silent = page('без имени');
  await enter(silent);
  [anya, borya, vika, silent].forEach((one) => (one.got = []));
  await tv.say({ t: 'msg', to: [borya.id, 'p000000000'], d: { secret: 1 } });
  await tv.say({ t: 'msg', to: [], d: { secret: 2 } });
  if (!borya.last('msg') || borya.last('msg').d.secret !== 1 || borya.got.length !== 1) fail('названный не получил записку');
  if ([anya, vika, silent].some((one) => one.got.length)) fail('записку получил тот, кого не назвали');
});

cases['8, 9 и 10. Пропуска'] = () => scene(['Аня', 'Боря', 'Вика'], async ({ tv, page, pass, owner, seat }, anya, borya, vika) => {
  const stranger = page('чужой');
  await stranger.connect({ t: 'hello', v: 1, pass: 'x'.repeat(43) }, anya.room);
  if (stranger.code !== 4401) fail(`выдуманный пропуск: ${stranger.code} вместо 4401`);
  await stranger.connect({ t: 'hello', v: 1, id: anya.id }, anya.room);
  if (stranger.code !== 4400 || !anya.on) fail('по одному номеру без пропуска кого-то пустили или вытеснили');
  await stranger.connect({ t: 'hello', v: 99, pass: anya.pass }, anya.room);
  if (stranger.code !== 4426 || !anya.on) fail('слишком старую страницу не попросили обновиться');

  // Запись о комнате скопировали в другой браузер: на связи всегда один, последний.
  const copy = Object.assign(page('копия'), { room: borya.room, pass: borya.pass, id: borya.id });
  for (let i = 0; i < 10; i++) {
    const [now, was] = i % 2 ? [borya, copy] : [copy, borya];
    await now.connect();
    if (!now.on || was.on || was.code !== 4409) fail('место открыли в другой вкладке, а на связи обе или ни одной');
  }
  if (!borya.on || owner() !== anya.id || tv.last('pad').on !== true) fail('перехват места задел остальных');

  if (await anya.order('kick', { id: borya.id })) fail('владелец не смог исключить');
  if (await anya.order('ban', { id: vika.id })) fail('владелец не смог забанить');
  if (borya.code !== 4403 || vika.code !== 4423) fail('исключённый или забаненный остался на связи');
  await borya.connect();
  await vika.connect();
  if (borya.code !== 4403 || vika.code !== 4423) fail('отозванный пропуск подошёл');
  await seat([anya]);
  await tv.say({ t: 'end' });
  if (anya.code !== 4410 || tv.code !== 4410) fail('комнату закрыли, а страницы об этом не узнали');
  await pass(SECOND);
  await anya.connect();
  if (anya.code !== 4410) fail('пропуск закрытой комнаты куда-то пустил');
});

cases['11 и 12. Толпа у двери и пустые соединения'] = () => scene(['Аня', 'Боря'], async ({ tv, cloud, page, seat, pass }, anya, borya) => {
  await seat([anya, borya], { state: 'busy' });
  const calls = cloud.count('Room');
  for (let i = 0; i < 1000; i++) await page('толпа', { net: `10.${i >> 8}.${i & 255}.1` }).join(tv.door.code, { ticket: tv.door.ticket });
  if (cloud.count('Room') !== calls) fail('толпа у двери разбудила комнату посреди партии');
  const empty = [];
  for (let i = 0; i < 300; i++) {
    const guest = page('молчун', { net: `10.${i >> 8}.${i & 255}.2` });
    await guest.connect(i % 3 ? null : { t: 'hello', v: 1, pass: 'нет' }, tv.room);
    empty.push(guest);
  }
  if (empty.filter(({ on }) => on).length > 24) fail('непредставившихся соединений больше двадцати четырёх');
  await pass(6 * SECOND);
  if (empty.some(({ on }) => on)) fail('соединение не представилось за пять секунд, а его держат');
  await tv.say({ t: 'msg', to: [borya.id], d: { ok: 1 } });
  if (!anya.on || !tv.on || borya.last('msg').d.ok !== 1) fail('пустые соединения помешали игре');
});

cases['13. Комнаты тысячами'] = () => scene([], async ({ page, cloud, tv, pass }) => {
  const net = '203.0.113.9', rooms = [];
  for (let i = 0; i < 50; i++) rooms.push(await page('чужой телевизор', { net }).open());
  if (rooms.filter((why) => why === 'ok').length !== 3) fail(`с одной сети открылось комнат за минуту: ${rooms.filter((why) => why === 'ok').length}`);
  await pass(11 * MINUTE);
  if (cloud.stored('Room').length !== 1 || cloud.stored('Door').length !== 1 || !tv.on) fail('пустые комнаты не стёрли себя через десять минут');
});

cases['15. Мусор и потоп'] = () => scene(['Аня', 'Боря', 'Вика', 'Гена'], async ({ tv, pass, room }, anya, borya, vika, gena) => {
  const bad = ['{', '[]', '1', 'null', '{"t":5}', '{"t":"constructor"}', '{"t":"msg"}', '<b>', 'x'.repeat(9000), JSON.stringify({ t: 'msg', d: 'x'.repeat(8200) })];
  await tv.say(`{"t":"msg","to":["${anya.id}"],"d":${'['.repeat(30000)}${']'.repeat(30000)}}`); // разобрать такое можно, а собрать обратно — нет
  if (tv.code !== 4400 || !(await tv.connect())) fail('тысячи скобок в скобках сломали комнату');
  for (const text of bad) {
    await vika.connect();
    await vika.say(text);
    if (vika.code !== 4400) fail(`на «${text.slice(0, 20)}» не ответили закрытием: ${vika.code}`);
  }
  tv.got = [];
  for (let i = 0; i < 400 && gena.on; i++) await gena.say({ t: 'msg', d: { i } });
  if (gena.code !== 4429 || tv.got.filter(({ t }) => t === 'msg').length > 45) fail('потоп записок дошёл до телевизора');
  await gena.connect();
  if (gena.code !== 4429) fail('того, кто слишком много писал, пустили сразу');
  await pass(31 * SECOND);
  await gena.connect();
  if (!gena.on) fail('через полминуты он не смог вернуться');
  tv.got = [];
  for (let i = 0; i < 200; i++) {
    await borya.say({ t: 'msg', d: { i } });
    await tv.say({ t: 'msg', to: [anya.id, borya.id], d: { i } });
    await pass(100); // десять в секунду: столько телефон не присылает и в самой быстрой игре
  }
  if (tv.got.filter(({ t }) => t === 'msg').length !== 200 || anya.got.filter(({ t }) => t === 'msg').length < 200) fail('честные записки потерялись');
  if (room().room.closed) fail('мусор закрыл комнату');
});

cases['17. Телевизор пропадает'] = () => scene(['Аня', 'Боря'], async ({ tv, pass, seat, owner, cloud, page }, anya, borya) => {
  await seat([anya, borya], { state: 'busy' });
  const { code } = tv.door;
  for (const away of [10 * SECOND, 5 * MINUTE, 3 * HOUR]) {
    await tv.cut();
    if (anya.last('main').on !== false) fail('телефоны не узнали, что телевизора нет');
    await pass(away);
    await tv.connect();
    if (!tv.on || tv.door.code !== code || owner() !== anya.id || tv.welcome.pads.filter(({ on }) => on).length !== 2) fail(`телевизора не было ${away / MINUTE} мин, и комната стала другой`);
    if (anya.last('main').on !== true) fail('телефоны не узнали, что телевизор вернулся');
  }
  await tv.cut();
  await pass(3 * HOUR + 40 * MINUTE);
  if (anya.code !== 4410 || cloud.stored('Room').length || cloud.stored('Door').length) fail('через три с половиной часа без телевизора от комнаты что-то осталось');
  if ((await page('гость').join(code)) !== 'none') fail('код закрытой комнаты ещё живёт');
  await tv.connect();
  if (tv.code !== 4410) fail('телевизор не узнал, что его комнаты больше нет');
});

cases['18. Телефон пропадает'] = () => scene(['Аня', 'Боря'], async ({ tv, pass, seat, room, page }, anya, borya) => {
  await seat([anya, borya], { state: 'busy' });
  const { id } = borya;
  for (const [away, silent] of [[5 * SECOND, false], [MINUTE, true]]) {
    await borya.cut(silent);
    await pass(away);
    borya.net = '100.64.1.2'; // дома был Wi-Fi, теперь мобильная сеть
    await borya.connect();
    if (!borya.on || borya.welcome.id !== id || !tv.last('pad').on || !room().room.seats.includes(id)) fail('телефон вернулся не на своё место');
  }
  // Навёл камеру ещё раз: он здесь уже был, новый номер не нужен.
  const again = Object.assign(page('Боря', { id: borya.mark }), { pass: borya.pass });
  if ((await again.join(tv.door.code, { ticket: tv.door.ticket, room: borya.room })) !== 'back') fail('свой навёл камеру, а его впустили новым игроком');
  if (Object.keys(room().phones).length !== 2) fail('появился лишний игрок');
});

cases['19. Сон и авария'] = () => scene(['Аня', 'Боря', 'Вика'], async ({ tv, pass, seat, cloud, room }, anya, borya, vika) => {
  await seat([anya, borya, vika], { state: 'busy', played: [anya, borya, vika] });
  const before = room(), look = ({ owner, main, phones, room: { code, seats, state } }) => JSON.stringify([owner.id, owner.term, main.id, code, seats, state, phones]);
  await pass(MINUTE);
  await borya.say({ t: 'msg', d: { hi: 1 } });
  if (tv.last('msg').from !== borya.id || look(room()) !== look(before)) fail('комната проспала минуту и что-то забыла');
  cloud.crash();
  await tv.clock.settle();
  if ([tv, anya, borya, vika].some(({ on, code }) => on || code !== 1006)) fail('сервер упал, а соединения остались');
  for (const one of [vika, borya, tv, anya]) await one.connect();
  await borya.say({ t: 'msg', d: { hi: 2 } });
  if (tv.last('msg').d.hi !== 2 || look(room()) !== look(before)) fail('после аварии роли, места или номера другие');
});

// ---------- Исключение и бан ----------

cases['20 и 21. Исключение'] = () => scene(['Аня', 'Боря', 'Вика'], async ({ tv, enter, page, seat, room, owner }, anya, borya) => {
  await seat([anya, borya], { state: 'busy' });
  const was = borya.id, { code, ticket } = tv.door;
  tv.got = [];
  if (await anya.order('kick', { id: was })) fail('владелец не смог исключить игрока');
  if (borya.code !== 4403 || tv.last('pad').out !== 'kick') fail('исключённый на связи, или телевизор об этом не знает');
  if (tv.door.code !== code || room().phones[was].out !== 'kick' || room().room.seats.includes(was)) fail('исключение сменило код, а то и не сработало');
  await seat([anya]);
  tv.got = [];
  anya.got = [];
  if ((await enter(borya, { ticket })) !== 'ok' || borya.id === was) fail('исключённый не вошёл по прежнему коду новым игроком');
  if (anya.last('pad').was !== was || tv.last('pad').was !== was || owner() !== anya.id) fail('владелец не узнал, что исключённый вернулся');
  const gone = page('пропавший');
  await enter(gone);
  await gone.cut(true);
  if (await anya.order('kick', { id: gone.id })) fail('нельзя исключить того, кого нет на связи');
});

cases['22, 23 и 24. Бан'] = () => scene(['Аня', 'Боря'], async ({ tv, enter, page, seat }, anya, borya) => {
  const { code, ticket } = tv.door, twin = page('вторая вкладка Бори', { id: borya.mark }), was = Object.assign({}, borya);
  await enter(twin);
  if (await anya.order('ban', { id: borya.id })) fail('владелец не смог забанить');
  if (borya.code !== 4423 || twin.code !== 4423) fail('забанили браузер, а одна из его вкладок на связи');
  if ((await borya.join(code)) !== 'banned' || (await borya.join(code, { ticket })) !== 'banned') fail('забаненный вошёл по коду или билету');
  if ((await page('сосед', { net: borya.net }).join(code)) !== 'ok') fail('вместе с забаненным не пускают его соседа по сети');
  if ((await page('Боря в приватном окне').join(code)) !== 'ok') fail('граница бана не там, где мы обещали: метка другая, а не впустили');
  await anya.order('shut', { on: true });
  if ((await page('Боря в приватном окне').join(code)) !== 'closed') fail('вход закрыт, а новый вошёл');
  await anya.order('shut', { on: false });
  if ((await anya.order('unban', { id: anya.id })) !== 'gone') fail('сняли бан, которого не было');
  if (await anya.order('unban', { id: was.id })) fail('владелец не смог снять бан');
  await borya.connect();
  if (borya.code !== 4403) fail(`снятый бан оживил прежний пропуск: ${borya.code}`);
  if ((await enter(borya)) !== 'ok' || borya.id === was.id) fail('бан сняли, а войти нельзя');
  await seat([anya, borya]);
});

cases['25. Новая комната после бана'] = () => scene(['Аня', 'Боря', 'Вика'], async ({ tv, page }, anya, borya, vika) => {
  await anya.order('ban', { id: borya.id });
  await anya.order('ban', { id: vika.id });
  await tv.say({ t: 'end' });
  const next = page('телевизор');
  await next.open();
  await next.connect();
  if ((await borya.join(next.door.code)) !== 'ok' || (await vika.join(next.door.code)) !== 'ok') fail('бан пережил свою комнату');
});

// ---------- Владелец ----------

cases['26 и 27. Права и команды'] = () => scene(['Аня', 'Боря', 'Вика'], async ({ tv, enter, page, room, owner, agree, seat, pages }, anya, borya, vika) => {
  if (owner() !== anya.id || !anya.door || borya.door) fail('владелец — не первый севший, или код достался не только ему');
  const nameless = page('ещё без имени');
  await enter(nameless);
  await vika.cut();
  for (const [id, why] of [[anya.id, 'self'], [vika.id, 'away'], [nameless.id, 'away'], ['p000000000', 'away'], ['constructor', 'away']]) if ((await anya.order('give', { id })) !== why) fail(`права: отдали ${id}, ждали отказа ${why}`);
  await vika.connect();
  const { term } = anya;
  if (await anya.order('give', { id: borya.id })) fail('владелец не смог передать права');
  if (owner() !== borya.id || borya.term !== term + 1 || !borya.door) fail('права не перешли, или новый владелец не увидел код');
  agree([tv, ...pages], 'передача прав');
  const all = () => JSON.stringify([room().owner.id, room().room.code, room().room.shut, room().room.hidden, Object.values(room().phones).map(({ out }) => out)]), before = all();
  for (const [t, more] of [['give', { id: vika.id }], ['kick', { id: vika.id }], ['ban', { id: vika.id }], ['unban', { id: vika.id }], ['code', {}], ['hide', { on: true }], ['shut', { on: true }]]) {
    for (const one of [vika, anya]) if ((await one.order(t, more, { term })) !== 'owner' || (await one.order(t, more)) !== 'owner') fail(`команду ${t} выполнили не для владельца`);
  }
  if (all() !== before || !anya.on || !vika.on) fail('команда не владельца что-то изменила или порвала связь');
  // Права вернулись к прежнему владельцу, а его старая команда только сейчас дошла.
  await borya.order('give', { id: anya.id });
  if ((await anya.order('kick', { id: vika.id }, { term, n: 99 })) !== 'owner') fail('выполнили команду из прошлой смены');
  await anya.order('give', { id: borya.id });
  // Одна и та же команда дважды: телефон не дождался ответа и прислал её снова.
  await borya.order('code');
  const { code } = tv.door;
  if ((await borya.order('code', {}, { n: borya.n })) !== '' || tv.door.code !== code) fail('повтор команды сменил код второй раз');
  if ((await borya.order('kick', { id: borya.id })) !== 'self' || (await borya.order('ban', { id: borya.id })) !== 'self') fail('владелец исключил сам себя');
  if ((await borya.order('kick', { id: 'p000000000' })) !== 'gone') fail('исключили того, кого нет');
  let slow = 0;
  for (let i = 0; i < 30; i++) slow += (await borya.order('hide', { on: Boolean(i % 2) })) === 'slow' ? 1 : 0;
  if (slow < 10) fail('команд владельца больше двадцати в минуту');
  await seat(pages);
});

cases['28 и 29. Владелец пропал'] = () => scene(['Аня', 'Боря', 'Вика'], async ({ tv, pass, owner, agree, room }, anya, borya, vika) => {
  const { term } = anya;
  for (const away of [10, 40]) {
    await anya.cut();
    if (!borya.last('owner').wait) fail('никто не узнал, что владельца ждут');
    await pass(away * SECOND);
    await anya.connect();
    if (owner() !== anya.id || room().owner.term !== term || room().owner.until || borya.wait) fail(`владельца не было ${away} секунд, и права ушли`);
  }
  await anya.cut();
  await pass(59 * SECOND);
  if (owner() !== anya.id) fail('права ушли раньше, чем через минуту');
  await pass(2 * SECOND);
  if (owner() !== borya.id || borya.last('owner').why !== 'lost' || !borya.door) fail('владельца нет больше минуты, а права не у следующего');
  await anya.connect();
  if (owner() !== borya.id) fail('вернувшийся отобрал права');
  agree([tv, anya, borya, vika], 'владелец вернулся');
  await borya.say({ t: 'leave' });
  if (owner() !== vika.id || borya.code !== 1000) fail('владелец вышел сам, а права сразу не перешли тому, кто ещё не владел');
  await borya.connect();
  if (!borya.on) fail('вышедший сам не смог вернуться по своему пропуску');
});

cases['30. Пропали все'] = () => scene(['Аня', 'Боря', 'Вика'], async ({ pass, owner }, anya, borya, vika) => {
  for (const [late, who] of [[30, anya], [90, borya]]) {
    for (const one of [anya, borya, vika]) await one.cut();
    await pass(5 * MINUTE);
    if (owner() !== anya.id) fail('права ушли, хотя передавать их было некому');
    await borya.connect();
    await pass(late * SECOND);
    await anya.connect();
    await vika.connect();
    if (owner() !== who.id) fail(`все пропали, владелец вернулся через ${late} секунд после первого, а права у ${owner() === anya.id ? 'него' : 'другого'}`);
  }
});

cases['31. Очередь владельцев'] = () => scene([], async ({ tv, page, enter, seat, owner }) => {
  const [anya, borya, vika] = ['Аня', 'Боря', 'Вика'].map((name) => page(name));
  await enter(anya); // по коду, без билета
  await enter(borya, { ticket: tv.door.ticket });
  await enter(vika, { ticket: tv.door.ticket });
  if (owner()) fail('владелец есть, хотя за стол никто не сел');
  await seat([anya]);
  await seat([anya, borya, vika]);
  if (owner() !== anya.id) fail('первый севший не стал владельцем: вошёл по коду, а не по QR');
  await anya.say({ t: 'leave' });
  await seat([borya, vika]);
  if (owner() !== borya.id) fail('после первого владеет не второй');
  await anya.connect();
  await seat([borya, vika, anya]);
  await borya.say({ t: 'leave' });
  if (owner() !== vika.id) fail('прежний владелец получил права раньше того, кто ещё не владел');
  await vika.say({ t: 'leave' });
  await seat([anya]);
  if (owner() !== anya.id) fail('остался один прежний владелец, а права не у него');
});

// ---------- Голосование ----------

/** Сцена, где все за столом уже доиграли вместе партию. */
const afterGame = (names, play) => scene(names, async (world, ...pages) => {
  await world.seat(pages, { state: 'busy' });
  await world.seat(pages, { state: 'open', played: pages });
  await play(world, ...pages);
});
export const vote = (from, to) => from.wish('vote', { term: from.term, id: to.id });
export const ballot = (from, yes, number = from.poll) => from.wish('ballot', { vote: number, yes });

cases['33. Кто может голосовать'] = () => scene(['Аня', 'Боря', 'Вика', 'Гена'], async ({ seat, room, owner }, anya, borya, vika, gena) => {
  const all = [anya, borya, vika, gena];
  if ((await vote(borya, borya)) !== 'early') fail('голосует тот, кто не доиграл здесь ни одной партии');
  await seat(all, { state: 'busy' });
  await seat(all, { state: 'open' }); // «Закончить»: партия не доиграна
  if ((await vote(borya, vika)) !== 'early') fail('оборванная партия дала право голоса');
  await seat(all, { state: 'busy', played: all });
  if ((await vote(borya, anya)) !== 'self') fail('голосуют за того, кто и так владелец');
  if (await vote(borya, vika)) fail('после доигранной партии голосование не начать');
  if ((await vote(vika, borya)) !== 'vote') fail('два голосования сразу');
  if (room().vote.need !== 2 || room().vote.voters.length !== 3) fail(`вчетвером голосуют трое и нужно двое, а записано ${room().vote.voters.length} и ${room().vote.need}`);
  await ballot(vika, true);
  if (owner() !== vika.id || room().vote) fail('большинство «за», а владелец прежний');
});

cases['33. Сколько нужно голосов'] = async () => {
  for (const [people, voters, need] of [[3, 2, 2], [4, 3, 2], [5, 4, 3], [6, 5, 3], [8, 7, 4], [16, 15, 8]]) {
    await afterGame(Array.from({ length: people }, (_, i) => `Игрок ${i + 1}`), async ({ room, owner }, first, ...rest) => {
      await vote(rest[0], rest[1]);
      const { vote: poll } = room();
      if (poll.voters.length !== voters || poll.need !== need || poll.voters.includes(first.id)) fail(`за столом ${people}: голосуют ${poll.voters.length}, нужно ${poll.need}`);
      for (let yes = 2; yes <= need; yes++) {
        if (owner() !== first.id) fail(`за столом ${people}: хватило ${yes - 1} голосов`);
        await ballot(rest[yes - 1], true, poll.id);
      }
      if (owner() !== rest[1].id) fail(`за столом ${people}: ${need} «за», а владелец прежний`);
    });
  }
};

cases['34 и 35. Лишние голоса'] = () => afterGame(['Аня', 'Боря', 'Вика', 'Гена', 'Дима'], async ({ room, owner, page, enter, seat, pages, pass }, anya, borya, vika, gena, dima) => {
  const late = page('вошёл позже');
  await enter(late);
  await seat([...pages, late]);
  await vote(borya, vika);
  const first = borya.poll, yes = () => room().vote.yes.length;
  for (const [who, why] of [[borya, 'gone'], [anya, 'gone'], [late, 'gone']]) if ((await ballot(who, true, first)) !== why || yes() !== 1) fail(`голос: ${who.name} — посчитали лишнее`);
  await gena.say({ t: 'ballot', vote: first, yes: true, id: dima.id, from: dima.id });
  if (yes() !== 2 || !room().vote.yes.includes(gena.id)) fail('голос засчитали по номеру внутри записки');
  if ((await ballot(gena, false, first)) !== 'gone') fail('голос можно поменять');
  if ((await ballot(dima, false, first)) || !room().vote) fail('против голосует один, а голосование уже кончилось');
  await ballot(vika, false, first); // два на два: ничья
  if (room().vote || owner() !== anya.id) fail('при ничьей владелец сменился');
  if (JSON.stringify(borya.got).includes(gena.id)) fail('сервер рассказал, кто как голосовал');
  await pass(31 * SECOND);
  await vote(vika, dima);
  if ((await ballot(gena, true, first)) !== 'gone' || yes() !== 1) fail('голос из прошлого голосования посчитали в новом');
  await pass(29 * SECOND);
  if (!room().vote) fail('голосование кончилось раньше тридцати секунд');
  await pass(2 * SECOND);
  if (room().vote || owner() !== anya.id || dima.last('vote').end !== 'lost') fail('все промолчали, а владелец сменился');
});

cases['36. Владелец во время голосования'] = () => afterGame(['Аня', 'Боря', 'Вика', 'Гена'], async ({ room, owner, pass }, anya, borya, vika, gena) => {
  await vote(borya, vika);
  if ((await anya.order('kick', { id: borya.id })) !== 'vote' || (await anya.order('ban', { id: vika.id })) !== 'vote') fail('владелец убрал голосующего посреди голосования');
  await anya.order('give', { id: gena.id });
  if (room().vote || owner() !== gena.id || borya.last('vote').end !== 'off') fail('права передали, а голосование идёт');
  await pass(31 * SECOND);
  await vote(borya, vika);
  await gena.say({ t: 'leave' });
  if (room().vote || !owner() || owner() === gena.id) fail('владелец вышел, а голосование идёт или права у него');
});

cases['36. Владелец пропал посреди голосования'] = () => afterGame(['Аня', 'Боря', 'Вика', 'Гена'], async ({ room, owner, pass }, anya, borya, vika) => {
  await vote(borya, vika);
  await anya.cut();
  if (!room().vote) fail('владелец пропал, и голосование остановилось');
  if ((await vote(vika, borya)) !== 'vote') fail('второе голосование');
  await ballot(vika, true);
  if (owner() !== vika.id) fail('владелец пропал, и голоса не посчитали');
  await vika.cut();
  if ((await vote(borya, borya)) !== 'away') fail('голосование против пропавшего: через минуту права уйдут сами');
  await pass(61 * SECOND);
  if (owner() !== borya.id) fail('после голосования прежние владельцы не в конце очереди');
});

cases['37. Паузы'] = () => afterGame(['Аня', 'Боря', 'Вика', 'Гена', 'Дима'], async ({ pass, owner }, anya, borya, vika, gena, dima) => {
  await vote(borya, vika);
  for (const one of [vika, gena, dima]) await ballot(one, false);
  await pass(10 * SECOND);
  if ((await vote(gena, vika)) !== 'rest') fail('новое голосование раньше тридцати секунд');
  await pass(21 * SECOND);
  if ((await vote(borya, vika)) !== 'rest') fail('тот, чьё предложение не прошло, предложил снова раньше десяти минут');
  if (await vote(gena, vika)) fail('через полминуты новое голосование не начать');
  await ballot(vika, true);
  await ballot(dima, true);
  if (owner() !== vika.id) fail('три «за» из четырёх, а владелец прежний');
  await pass(31 * SECOND);
  if ((await vote(dima, gena)) !== 'rest') fail('нового владельца сместили раньше пяти минут');
  await pass(5 * MINUTE);
  if (await vote(dima, gena)) fail('через пять минут нового владельца не сместить');
  await pass(6 * MINUTE);
  if (await vote(borya, gena)) fail('через десять минут прежний зачинщик не может предложить снова');
});

cases['37. Просьба вдвоём'] = () => afterGame(['Аня', 'Боря'], async ({ pass, owner, room, seat }, anya, borya) => {
  await vote(borya, borya);
  if (!room().vote.pair || !anya.last('vote').can || borya.last('vote').can) fail('вдвоём вместо голосования — просьба, и отвечает на неё владелец');
  await ballot(anya, false);
  if (owner() !== anya.id || room().vote) fail('владелец оставил права себе, а просьба идёт');
  await pass(31 * SECOND);
  if ((await vote(borya, borya)) !== 'rest') fail('после отказа просьбу повторили раньше десяти минут');
  await pass(10 * MINUTE);
  await vote(borya, borya);
  await pass(30 * SECOND);
  await seat([borya, anya], { state: 'busy' });
  await pass(29 * SECOND);
  if (owner() !== anya.id) fail('права ушли раньше, чем через минуту молчания');
  await pass(2 * SECOND);
  if (owner() !== borya.id) fail('владелец молчал минуту, а права не перешли');
  await pass(6 * MINUTE);
  await vote(anya, anya);
  if (await borya.order('kick', { id: anya.id })) fail('вдвоём владелец не может исключить просящего');
  if (room().vote || owner() !== borya.id) fail('просящего исключили, а просьба идёт');
});

cases['38. Кандидат и голосующий отключаются'] = () => afterGame(['Аня', 'Боря', 'Вика', 'Гена', 'Дима'], async ({ pass, owner, room }, anya, borya, vika, gena, dima) => {
  await vote(borya, vika);
  await ballot(gena, true);
  await gena.cut();
  await vika.cut();
  await ballot(dima, true);
  if (room().vote.need !== 3 || room().vote.yes.length !== 3 || owner() !== anya.id) fail('порог снизился, или права достались тому, кого нет на связи');
  await vika.connect();
  if (owner() !== vika.id) fail('кандидат вернулся до конца голосования, голосов хватает, а права не его');
  await pass(6 * MINUTE);
  await gena.connect();
  await vote(gena, dima);
  await dima.cut();
  await ballot(borya, true);
  await ballot(anya, true);
  await pass(31 * SECOND);
  if (owner() !== vika.id || room().vote) fail('кандидат не вернулся, а права ушли к нему или голосование висит');
});

// ---------- Код и вход ----------

cases['39. Входят, пока меняется код'] = () => scene(['Аня'], async ({ tv, clock, page, cloud, pass }, anya) => {
  const { code } = tv.door, crowd = Array.from({ length: 10 }, (_, i) => page(`гость ${i}`));
  const [, ...answers] = await Promise.all([anya.order('code'), ...crowd.map((one) => one.join(code))]);
  await clock.settle();
  if (answers.some((why) => !['ok', 'none'].includes(why))) fail(`пока меняется код, ответили ${answers.join()}`);
  if ((await page('опоздал').join(code)) !== 'none' || (await page('вовремя').join(tv.door.code)) !== 'ok') fail('после смены кода прежний впускает или новый не впускает');
  if (cloud.stored('Door').length !== 1) fail('после смены кода осталась лишняя дверь');

  // Новый код записан, а прежнюю дверь стереть не вышло: она ещё стоит, но никуда не ведёт.
  const { code: second } = tv.door;
  cloud.deafen((kind, what) => what === 'drop');
  await anya.order('code');
  if (tv.door.code === second || cloud.stored('Door').length !== 2) fail('сцена не получилась: прежняя дверь должна была остаться');
  if ((await page('опоздал').join(second)) !== 'none') fail('прежняя дверь ещё стоит и впускает');
  cloud.deafen();
  await pass(5 * SECOND);
  if (cloud.stored('Door').length !== 1) fail('прежнюю дверь так и не стёрли');
});

cases['39. Код уже занят'] = () => scene(['Аня'], async ({ tv, page, cloud }, anya) => {
  const { getRandomValues } = crypto;
  let twos = 1;
  crypto.getRandomValues = (list) => (list.length === LENGTH * 2 && twos-- > 0 ? list.fill(0) : getRandomValues.call(crypto, list));
  await anya.order('code');
  twos = 1;
  const next = page('второй телевизор');
  await next.open();
  await next.connect();
  delete crypto.getRandomValues;
  if (tv.door.code !== '222222' || next.door.code === '222222' || cloud.stored('Door').length !== 2) fail(`две комнаты с одним кодом: ${tv.door.code} и ${next.door.code}`);
  const guest = page('гость');
  if ((await guest.join('222222')) !== 'ok' || guest.room !== tv.room) fail('по коду попали в чужую комнату');
});

cases['40 и 41. Закрытый вход и скрытый код'] = () => scene(['Аня', 'Боря'], async ({ tv, page, cloud, pass }, anya, borya) => {
  const { code, ticket } = tv.door;
  await anya.order('shut', { on: true });
  if (!tv.door.shut || !anya.door.shut) fail('телевизор и владелец не знают, что вход закрыт');
  const calls = cloud.count('Room');
  for (const more of [{}, { ticket }, { as: 'screen' }]) if ((await page('новый').join(code, more)) !== 'closed') fail('вход закрыт, а новый вошёл');
  if (cloud.count('Room') !== calls) fail('вход закрыт, а просьбы будят комнату');
  await borya.cut();
  await borya.connect();
  if (!borya.on) fail('вход закрыт, и свой не смог вернуться');
  await anya.order('shut', { on: false });
  borya.got = [];
  await anya.order('hide', { on: true });
  if (!tv.door.hidden || borya.got.some((note) => note.code) || !anya.door.code) fail('код скрыт, а знает его не только владелец');
  if ((await page('помнит код').join(code)) !== 'ok') fail('скрыть код — не то же, что закрыть вход');
  await anya.order('hide', { on: false });
  if (tv.door.hidden) fail('код не вернулся на экран');

  // До двери не дозваться: она ещё думает, что вход открыт. Комната верит своей записи, а двери скажет позже.
  cloud.deafen((kind, what) => what === 'tell');
  await anya.order('shut', { on: true });
  if ((await page('новый').join(code)) !== 'closed') fail('дверь не знает, что вход закрыт, и комната впустила');
  cloud.deafen();
  await pass(5 * SECOND);
  const asked = cloud.count('Room');
  if ((await page('новый').join(code)) !== 'closed' || cloud.count('Room') !== asked) fail('дверь так и не узнала, что вход закрыт');
});

// ---------- Дополнительные экраны ----------

/** Подключить ещё один телевизор. */
async function hang(world, name = 'экран') {
  const screen = world.page(name);
  if ((await world.enter(screen, { as: 'screen' })) !== 'ok' || !screen.on) fail(`${name} не вошёл по коду`);
  return screen;
}
const notes = (page, t) => page.got.filter((note) => note.t === t);

cases['Второй телевизор'] = () => scene(['Аня', 'Боря'], async (world, anya, borya) => {
  const { tv, seat, room, cloud } = world;
  await seat([anya, borya], { state: 'busy' });
  [tv, anya, borya].forEach((one) => (one.got = []));
  const screen = await hang(world), { role, no, main, on } = screen.welcome;
  if (role !== 'screen' || no !== 2 || main !== tv.id || !on) fail(`экран узнал о себе не то: ${JSON.stringify(screen.welcome)}`);
  [tv, anya].forEach((one) => {
    const news = one.last('screen') || {};
    if (news.id !== screen.id || news.no !== 2 || !news.on) fail('о втором экране не узнали основной телевизор или владелец');
  });
  if (borya.got.length) fail('о втором экране узнал и тот, кто комнатой не управляет');
  if (screen.got.some(({ code, ticket, key }) => code || ticket || key)) fail('экрану рассказали код комнаты');

  // Картинка идёт только тем экранам, кого назвали, и как есть. Телефонам её не отправить.
  const third = await hang(world, 'третий'), piece = 'n:7:0:1\n[["t",5,"Счёт: «5»\\n"]]';
  [screen, third, anya, borya].forEach((one) => (one.got = []));
  await tv.say(`pic ${screen.id},${anya.id},s000000000\n${piece}`);
  if (screen.got.length !== 1 || screen.got[0].data !== piece) fail('кусок картинки дошёл не таким, каким ушёл');
  if (third.got.length || anya.got.length || borya.got.length) fail('картинка попала к тому, кого не назвали, или на телефон');
  await tv.say({ t: 'msg', to: [screen.id, borya.id], d: { s: 1 } });
  if (notes(screen, 'msg').length || !borya.last('msg')) fail('записки телефонам попадают и на экран');

  // Экран подтверждает, что показал: это видит один основной телевизор.
  [tv, anya].forEach((one) => (one.got = []));
  await screen.say({ t: 'ack', k: 7 });
  if (tv.last('screen').ack !== 7 || tv.last('screen').id !== screen.id || anya.got.length) fail('подтверждение экрана не дошло или дошло не туда');

  // Проснулась и упала: роли и номера прежние, картинка идёт дальше.
  cloud.sleep();
  await tv.say(`pic ${screen.id}\n${piece}`);
  if (screen.last('pic').data !== piece) fail('комната поспала и забыла, кто здесь экран');
  cloud.crash();
  await world.pass(100);
  for (const one of [screen, tv, third, anya, borya]) await one.connect();
  if (screen.welcome.role !== 'screen' || third.welcome.no !== 3 || room().main.id !== tv.id) fail('после аварии экраны поменялись местами');
  if (tv.welcome.screens.map((one) => one.no).join() !== '2,3' || notes(anya, 'screen').length !== 2) fail('после аварии основной телевизор или владелец не знает, какие есть экраны');

  // Права перешли — о других экранах узнаёт новый владелец.
  borya.got = [];
  if ((await anya.order('give', { id: borya.id })) !== '' || notes(borya, 'screen').length !== 2) fail('новый владелец не узнал, какие есть экраны');
});

cases['42 и 43. Экран командует'] = () => scene(['Аня', 'Боря'], async (world, anya, borya) => {
  const { tv, room, pass } = world, screen = await hang(world), other = await hang(world, 'третий');
  const orders = [{ t: 'table', state: 'open', seats: [] }, { t: 'msg', to: [anya.id, other.id], d: { s: 1 } }, `pic ${other.id}\nn:1:0:1\n[]`, { t: 'drop', id: anya.id }, { t: 'end' }];
  for (const order of orders) {
    [tv, anya, borya, other, screen].forEach((one) => (one.got = []));
    await screen.say(order);
    if (!screen.last('re') || screen.last('re').why !== 'main' || !screen.on) fail(`экрану на ${JSON.stringify(order)} ответили не «main» или отключили его`);
    if ([tv, anya, borya, other].some((one) => one.got.length || !one.on) || room().room.closed || room().room.seats.length !== 2) fail(`экран прислал ${JSON.stringify(order)}, и это сработало`);
    await pass(SECOND);
  }
  for (const note of [{ t: 'off', id: other.id }, { t: 'kick', id: borya.id }, { t: 'hello', v: 1, pass: screen.pass, role: 'main' }, { t: 'ack', k: -1 }, { t: 'ack', k: '5' }, { t: 'vote', id: anya.id }]) {
    await screen.connect({ t: 'hello', v: 1, pass: screen.pass, id: tv.id, role: 'main', no: 1 });
    if (screen.welcome.role !== 'screen' || room().main.id !== tv.id) fail('экран сам назначил себя основным');
    await screen.say(note);
    if (screen.code !== 4400 || !other.on || !tv.on) fail(`экран прислал ${note.t}, а его не отключили, или это сработало`);
  }
  // Экран не унимается: лишнее не доходит, а потом и связь пропадает.
  await screen.connect();
  tv.got = [];
  for (let i = 0; i < 300 && screen.on; i++) await screen.say({ t: 'ack', k: i });
  if (screen.code !== 4429 || notes(tv, 'screen').filter(({ ack }) => ack !== undefined).length > 12) fail('экран завалил телевизор подтверждениями');
});

cases['44. Чужой экран посреди партии'] = () => scene(['Аня', 'Боря'], async (world, anya, borya) => {
  const { tv, seat, page, enter } = world;
  await seat([anya, borya], { state: 'busy' });
  const stranger = await hang(world, 'чужой');
  if ((await borya.order('off', { id: stranger.id })) !== 'owner') fail('экран отключил не владелец');
  tv.got = [];
  if ((await anya.order('off', { id: stranger.id })) !== '' || stranger.code !== 4403) fail(`чужой экран не отключился: ${stranger.code}`);
  if (tv.last('screen').on || tv.last('screen').out !== 'off' || anya.last('screen').out !== 'off') fail('об отключённом экране не узнали');
  await stranger.connect();
  if (stranger.code !== 4403) fail('отключённый экран вернулся с прежним пропуском');
  if ((await anya.order('off', { id: stranger.id })) !== 'gone' || (await anya.order('off', { id: tv.id })) !== 'main' || (await anya.order('off', { id: borya.id })) !== 'gone') fail('отключили то, чего нет, или основной телевизор');
  await anya.order('shut', { on: true });
  if ((await page('чужой').join(tv.door.code, { as: 'screen' })) !== 'closed') fail('вход закрыт, а экран впустили');
  await anya.order('shut', { on: false });
  const again = page('чужой');
  if ((await enter(again, { as: 'screen' })) !== 'ok' || again.welcome.no !== 2) fail('вход открыт, а экран не впустили, или номер отключённого пропал зря');
  // Забанен браузер, а не игрок: смотреть с него тоже нельзя.
  await seat([anya, borya]);
  await anya.order('ban', { id: borya.id });
  if ((await page('Боря', { id: borya.mark }).join(tv.door.code, { as: 'screen' })) !== 'banned') fail('забаненный вошёл экраном');
});

cases['48. Восемь телевизоров'] = () => scene(['Аня'], async (world, anya) => {
  const { tv, page, enter, pass, room } = world, screens = [];
  for (let i = 2; i < 9; i++) screens.push(await hang(world, `экран ${i}`));
  if (screens.map(({ welcome: { no } }) => no).join() !== '2,3,4,5,6,7,8') fail('номера экранов не по порядку');
  if ((await page('девятый').join(tv.door.code, { as: 'screen' })) !== 'full') fail('впустили девятый телевизор');
  if ((await enter(page('Боря'))) !== 'ok') fail('экраны заняли места телефонов');
  // Трое пропали, один из них — молча. Остальные этого не заметили.
  const [second, third, fourth, ...rest] = screens;
  [tv, anya, ...rest].forEach((one) => (one.got = []));
  await second.cut();
  await third.cut();
  await fourth.cut(true);
  await pass(11 * SECOND);
  await tv.say({ t: 'drop', id: fourth.id });
  const lost = (who) => notes(who, 'screen').filter(({ on }) => !on).map(({ no }) => no).sort().join();
  if (lost(tv) !== '2,3,4' || lost(anya) !== '2,3,4') fail(`пропали экраны 2, 3 и 4, а телевизор знает о ${lost(tv)}, владелец — о ${lost(anya)}`);
  if (rest.some((one) => one.got.length || !one.on)) fail('экраны пропали, и это заметили остальные');
  await tv.say(`pic ${screens.map(({ id }) => id)}\nn:1:0:1\n[]`);
  if (rest.some((one) => !one.last('pic'))) fail('трое пропали — и остальные без картинки');
  // Возвращаются вразнобой, каждый на своё место. А занять чужое, пока их не было, успел новый.
  const fresh = page('новый');
  if ((await enter(fresh, { as: 'screen' })) !== 'ok' || fresh.welcome.no !== 9) fail('место освободилось, а новый экран не вошёл, или взял чужой номер');
  for (const one of [fourth, second]) if (!(await one.connect())) fail('экран не вернулся');
  await third.connect();
  if (third.code !== 4413) fail(`мест нет, а вернувшемуся экрану ответили ${third.code}`);
  await fresh.say({ t: 'leave' });
  if (room().screens[fresh.id] || tv.last('screen').out !== 'left') fail('экран ушёл сам, а комната его помнит');
  await third.connect();
  if (!third.on || [second, third, fourth].map(({ welcome: { no } }) => no).join() !== '2,3,4') fail('экран вернулся под чужим номером');
  // Все места заняты, но основному его место обеспечено.
  await tv.cut();
  if (screens.some((one) => !one.on || one.last('main').on)) fail('экраны не узнали, что основной телевизор пропал');
  if (!(await tv.connect()) || screens.some((one) => !one.last('main').on)) fail('основной телевизор не вернулся');
});

cases['45, 47 и 50. Замена основного телевизора'] = () => scene(['Аня', 'Боря'], async (world, anya, borya) => {
  const { tv, room, pass, seat, cloud } = world, second = await hang(world), third = await hang(world, 'третий');
  await seat([anya, borya], { state: 'busy' });
  if ((await anya.order('main', { id: second.id })) !== 'alive') fail('живой основной телевизор можно заменить');
  if ((await borya.order('main', { id: second.id })) !== 'owner') fail('основной телевизор меняет не владелец');
  await tv.cut();
  for (const one of [anya, borya, second, third]) if (one.last('main').on || one.last('main').swap !== 15) fail('не все узнали, что основной телевизор пропал и сколько его ещё ждать');
  await pass(10 * SECOND);
  if ((await anya.order('main', { id: second.id })) !== 'alive') fail('основной телевизор заменили через десять секунд: он мог просто перезагружаться');
  await pass(6 * SECOND);
  if (room().main.id !== tv.id) fail('основной телевизор сменился сам');
  if ((await anya.order('main', { id: 's000000000' })) !== 'away' || (await anya.order('main', { id: borya.id })) !== 'away' || (await anya.order('main', { id: tv.id })) !== 'away') fail('основным стало то, чего нет, или телефон');

  // Шестнадцать секунд прошло, владелец выбрал экран. Люди, места, права и код те же.
  const { owner, room: { seats, code } } = room();
  if ((await anya.order('main', { id: second.id })) !== '') fail('основной телевизор пропал, а заменить его нельзя');
  if (second.code !== 4412 || room().main.id !== second.id || room().main.term !== 2) fail(`экран не стал основным: ${second.code}`);
  if (!(await second.connect()) || second.welcome.role !== 'main') fail('новый основной телевизор не вошёл с прежним пропуском');
  const { pads, screens } = second.welcome;
  if (pads.filter(({ on }) => on).length !== 2 || screens.map(({ no, on }) => `${no}${on ? '' : '−'}`).join() !== '1−,3') fail(`новый основной знает не всех: ${JSON.stringify([pads, screens])}`);
  if (JSON.stringify([room().owner.id, room().owner.term, room().room.seats, room().room.code]) !== JSON.stringify([owner.id, owner.term, seats, code])) fail('вместе с телевизором поменялись владелец, места или код');
  for (const one of [anya, borya, third]) if (one.last('main').id !== second.id || !one.last('main').on) fail('не все узнали, какой телевизор теперь основной');
  if (notes(anya, 'screen').slice(-2).map(({ no, out = '', on }) => `${no}${out}${on ? '' : '−'}`).join() !== '2main−,1−') fail('владелец не узнал, что второй экран теперь основной, а первый — экран');

  // Нажатия идут к новому. Прежний вернулся — он экран и ничего не решает.
  second.got = [];
  await borya.say({ t: 'msg', d: { n: 1 } });
  if (!second.last('msg') || second.last('msg').from !== borya.id) fail('нажатие не дошло до нового основного телевизора');
  await tv.connect();
  if (tv.welcome.role !== 'screen' || tv.welcome.no !== 1 || !second.last('screen').on) fail('прежний основной вернулся не экраном');
  [anya, second, third].forEach((one) => (one.got = []));
  for (const note of [{ t: 'table', state: 'open', seats: [] }, { t: 'msg', to: [anya.id], d: { s: 1 } }, `pic ${third.id}\nn:1:0:1\n[]`, { t: 'end' }]) {
    await tv.say(note);
    if (!tv.last('re') || tv.last('re').why !== 'main') fail('прежний основной телевизор всё ещё командует');
  }
  if (anya.got.length || third.got.length || room().room.closed || room().room.seats.length !== 2) fail('прежний основной телевизор что-то решил');
  await second.say(`pic ${tv.id},${third.id}\nn:5:0:1\n[]`);
  if (!tv.last('pic') || !third.last('pic')) fail('картинка нового основного не дошла до прежнего');
  if ((await anya.order('off', { id: second.id })) !== 'main') fail('основной телевизор отключили как экран');

  // Смена владельца телевизоры не трогает.
  await anya.order('give', { id: borya.id });
  if (room().main.id !== second.id || room().main.term !== 2 || !second.on || !tv.on) fail('сменился владелец, а с ним и основной телевизор');

  // Основной вышел сам — ждать нечего. Замолчал — ждём с тех пор, как замолчал.
  await second.say({ t: 'leave' });
  if (borya.last('main').swap !== 0 || (await borya.order('main', { id: third.id })) !== '') fail('основной телевизор ушёл сам, а место его держат');
  await third.connect();
  await third.cut(true);
  await pass(11.5 * SECOND);
  await anya.say({ t: 'quiet' });
  if (anya.last('main').on || anya.last('main').swap > 5) fail(`основной телевизор молчит одиннадцать секунд, а ждать ещё ${anya.last('main').swap}`);
  await pass(5 * SECOND);
  cloud.sleep();
  if ((await borya.order('main', { id: tv.id })) !== '' || !(await tv.connect()) || tv.welcome.role !== 'main' || room().main.term !== 4) fail('основным не стал тот, кто им уже был');
});

cases['51. Пропали и владелец, и основной телевизор'] = () => scene(['Аня', 'Боря'], async (world, anya, borya) => {
  const { tv, room, pass, owner, page, cloud } = world, second = await hang(world), { code } = tv.door;
  await anya.cut();
  await tv.cut();
  await pass(59 * SECOND);
  if (owner() !== anya.id) fail('права ушли раньше, чем через минуту');
  await pass(2 * SECOND);
  if (owner() !== borya.id || !borya.last('screen') || room().main.id !== tv.id) fail('владельца и телевизора нет минуту, а решать, на чём продолжать, некому');
  if ((await borya.order('main', { id: second.id })) !== '' || !(await second.connect())) fail('новый владелец не смог продолжить на другом экране');

  // Экранов не осталось совсем. Комната ждёт, и продолжить можно на любом телевизоре, который подключат по коду.
  await second.cut();
  await pass(3 * HOUR);
  if (!cloud.stored('Room').length) fail('телевизоров нет три часа, а комнаты уже нет');
  const fresh = page('новый телевизор');
  if ((await fresh.join(code, { as: 'screen' })) !== 'ok' || !(await fresh.connect())) fail('в комнату без телевизоров не войти экраном');
  if ((await borya.order('main', { id: fresh.id })) !== '' || !(await fresh.connect()) || fresh.welcome.role !== 'main') fail('новый телевизор не стал основным');
  if (room().room.seats.length !== 2 || room().room.code !== code) fail('места или код пропали вместе с телевизорами');
});

cases['Сервер без других экранов'] = () => scene(['Аня'], async ({ tv, page }) => {
  if (tv.welcome.tvs !== 1) fail('телевизор не знает, сколько их может быть');
  if ((await page('экран').join(tv.door.code, { as: 'screen' })) !== 'full') fail('экраны выключены, а второй телевизор впустили');
}, { SCREENS: 1 });

// ---------- Мимо правил ----------

cases['Чужие сайты, большие просьбы и чужие адреса'] = () => scene(['Аня'], async ({ tv, cloud, page }, anya) => {
  const body = JSON.stringify({ v: 1, as: 'phone', code: tv.door.code, mark: mark() }), ask = (more) => cloud.fetch('/v1/join', Object.assign({ method: 'POST', body }, more)).then(({ status }) => status);
  if ((await ask({ origin: 'https://example.com' })) !== 403 || (await ask({ origin: '' })) !== 403) fail('сервер слушает чужие сайты');
  if ((await ask({ origin: 'https://qqmarzy.github.io' })) !== 200) fail('сервер не слушает основной сайт игры');
  if ((await ask({ body: `${body}${' '.repeat(600)}` })) !== 400 || (await ask({ body: 'не JSON' })) !== 400 || (await ask({ body: 'null' })) !== 400) fail('сервер читает то, что на просьбу не похоже');
  if ((await ask({ method: 'GET', body: undefined })) !== 405) fail('просьба впустить — это POST');
  const socket = (more) => cloud.fetch(`/v1/room/${anya.room}`, Object.assign({ headers: { Upgrade: 'websocket' } }, more)).then(({ status }) => status);
  if ((await socket({ origin: 'https://example.com' })) !== 403) fail('чужой сайт открыл соединение');
  if ((await socket({ headers: {} })) !== 426) fail('соединение без WebSocket');
  if ((await cloud.fetch(`/v1/room/${'f'.repeat(64)}`, { headers: { Upgrade: 'websocket' } })).status !== 404) fail('выдуманный адрес комнаты куда-то ведёт');
  if ((await anya.ask('/v1/join', { v: 99, as: 'phone', code: tv.door.code, mark: mark() })) !== 'old') fail('слишком старой странице не сказали обновиться');
  if ((await page('без метки', { id: '' }).join(tv.door.code)) !== 'none') fail('впустили без метки браузера: бан к такому не применить');
});

cases['Молчун и живой телевизор'] = () => scene(['Аня', 'Боря'], async ({ tv, pass }, anya, borya) => {
  // Телефон жалуется, что телевизор молчит. Сервер верит своим часам.
  await tv.say({ t: 'msg', to: [anya.id], d: {} });
  await pass(9 * SECOND);
  await borya.say({ t: 'quiet' });
  if (!tv.on) fail('телефон выбил живой телевизор');
  await tv.say('ping');
  await pass(9 * SECOND);
  await borya.say({ t: 'quiet' });
  if (!tv.on || !tv.last('pong')) fail('телевизор только что подал голос, а его выбили');
  await tv.cut(true);
  await pass(12 * SECOND);
  borya.got = [];
  await borya.say({ t: 'quiet' });
  if (!borya.last('main') || borya.last('main').on) fail('телевизор пропал молча, а сервер ему верит');
  // Телефон пропал молча: это первым видит телевизор.
  await tv.connect();
  await anya.cut(true);
  await tv.say({ t: 'drop', id: anya.id });
  if (tv.last('pad').on !== false || !borya.last('owner').wait) fail('телевизор попросил закрыть мёртвое соединение, а отсчёт для владельца не пошёл');
});

cases['Семнадцатый телефон'] = () => scene([], async ({ tv, enter, page, pass, cloud }) => {
  const crowd = Array.from({ length: 16 }, (_, i) => page(`телефон ${i + 1}`));
  for (const guest of crowd) if ((await enter(guest)) !== 'ok') fail('в комнате нет шестнадцати мест');
  const extra = page('семнадцатый');
  if ((await extra.join(tv.door.code)) !== 'full') fail('впустили семнадцатый телефон');
  await crowd[3].cut();
  if ((await enter(extra)) !== 'ok') fail('место освободилось, а войти нельзя');
  await crowd[3].connect();
  if (crowd[3].code !== 4413) fail(`мест нет, а вернувшемуся ответили ${crowd[3].code}`);
  // Все пишут, кроме одного: его соединение мёртвое, и место достаётся тому, кто жив.
  await crowd[5].cut(true);
  await pass(6 * SECOND);
  for (const guest of [...crowd, extra]) if (guest.on) await guest.say('ping');
  await pass(6 * SECOND);
  await crowd[3].connect();
  if (!crowd[3].on) fail('мёртвое соединение не уступило место');
  // Толпа новых: дверь отвечает сама, комнату не будит.
  for (let i = 0; i < 40; i++) await page('новый', { net: `10.1.${i}.1` }).join(tv.door.code);
  for (const guest of crowd) if (guest.on) await guest.cut();
  const answers = [];
  for (let i = 0; i < 40; i++) answers.push(await page('новый', { net: `10.2.${i}.1` }).join(tv.door.code));
  if (answers.filter((why) => why === 'ok').length > 30 || !answers.includes('slow')) fail('за десять минут в комнату вошло больше тридцати новых');
  const calls = cloud.count('Room');
  for (let i = 0; i < 40; i++) await page('новый', { net: `10.3.${i}.1` }).join(tv.door.code);
  if (cloud.count('Room') !== calls) fail('толпа новых будит комнату каждой просьбой');
});

cases['Пустая комната почти не тратит запросов'] = () => scene([], async ({ tv, cloud, pass }) => {
  const all = () => cloud.count('Room') + cloud.count('Room', 'rings'), calls = all();
  for (let i = 0; i < 360; i++) {
    await pass(10 * SECOND);
    await tv.say('ping');
  }
  if (all() - calls > 2) fail(`за час пустого приглашения комнату будили ${all() - calls} раз`);
  await pass(24 * HOUR);
  if (tv.on || cloud.stored('Room').length || cloud.stored('Door').length) fail('пустая комната живёт дольше суток');
});

// ---------- Авария на каждом шаге ----------

/** Телефон потерял ответ на команду: подключается и повторяет её с тем же номером, если он всё ещё владелец. */
async function retry(world, page, order) {
  for (const one of [world.tv, ...world.pages]) if (!one.on && one !== world.away && ![4403, 4423, 4410].includes(one.code)) await one.connect();
  if (page.owner === page.id && page.term === order.term) await page.order(order.t, order.more, { n: order.n });
  await world.pass(5 * SECOND);
}

cases['32, 38 и 39. Авария на каждом шаге'] = async () => {
  let crashes = 0;
  const jobs = {
    give: [(w, a, b) => ({ id: b.id }), (w, a, b) => w.owner() === b.id && w.room().owner.term === 2],
    kick: [(w, a, b) => ({ id: b.id }), (w, a, b) => w.owner() === a.id && w.room().phones[b.id].out === 'kick' && !b.on],
    ban: [(w, a, b) => ({ id: b.id }), (w, a, b) => w.owner() === a.id && w.room().phones[b.id].out === 'ban' && !b.on],
    unban: [(w, a, b, c) => ({ id: c.id }), (w, a, b, c) => w.room().phones[c.id].out === 'kick'],
    shut: [() => ({ on: true }), (w) => w.room().room.shut && w.cloud.stored('Door')[0].data.door.shut],
    hide: [() => ({ on: true }), (w) => w.room().room.hidden && w.tv.door.hidden],
    off: [(w) => ({ id: w.wall.id }), (w) => w.room().screens[w.wall.id].out === 'off' && !w.wall.on],
    main: [(w) => ({ id: w.wall.id }), (w) => w.room().main.id === w.wall.id && w.room().main.term === 2],
    code: [() => ({}), (w, a) => w.room().room.code !== w.was && w.tv.door.code === w.room().room.code && a.door.code === w.room().room.code],
  };
  for (const [t, [more, done]] of Object.entries(jobs)) {
    for (const [kind, twice] of [['Room', false], ['Room', true], ['Door', false]]) {
      for (let step = 1, fell = true; fell; step++) {
        await scene(['Аня', 'Боря', 'Вика'], async (world, anya, borya, vika) => {
          const { cloud, tv, page } = world;
          if (t === 'unban') await anya.order('ban', { id: vika.id });
          if (t === 'off' || t === 'main') world.wall = await hang(world);
          if (t === 'main') {
            await (world.away = tv).cut();
            await world.pass(16 * SECOND);
          }
          world.was = tv.door.code;
          const writes = cloud.count(kind, 'writes'), order = { t, more: more(world, anya, borya, vika), term: anya.term, n: anya.n + 1 };
          cloud.fuse(step, kind);
          await anya.order(t, order.more);
          await world.pass(100);
          fell = cloud.count(kind, 'writes') - writes >= step;
          if (fell) crashes++;
          cloud.fuse(fell && twice ? 1 : 0, kind); // и ещё раз, как только поднимется
          await retry(world, anya, order);
          cloud.fuse(0);
          await retry(world, anya, order);
          await retry(world, anya, order);
          const where = `${t}, авария после записи ${step}${twice ? ' и ещё раз' : ''}, ${kind}`;
          if (!done(world, anya, borya, vika)) fail(`${where}: команда не выполнена или выполнена дважды`);
          if (cloud.stored('Door').length !== 1 || cloud.stored('Door')[0].name !== world.room().room.code) fail(`${where}: осталась лишняя дверь`);
          world.agree([tv, anya, borya, vika], where);
          if (t === 'code' && (await page('чужой').join(world.was)) !== 'none') fail(`${where}: прежний код впускает`);
          if (!['shut'].includes(t) && (await page('гость').join(tv.door.code)) !== 'ok') fail(`${where}: нынешний код не впускает`);
        });
      }
    }
  }

  // Голосование: упасть после первого, решающего и последнего голоса, а будильник пусть звонит дважды.
  for (let step = 1; step <= 5; step++) {
    await afterGame(['Аня', 'Боря', 'Вика', 'Гена', 'Дима'], async (world, anya, borya, vika, gena, dima) => {
      const { cloud, room, owner, pass, tv, pages } = world;
      cloud.fuse(step);
      const back = async () => {
        for (const one of [tv, ...pages]) if (!one.on) await one.connect();
      };
      await vote(borya, vika);
      await back();
      if (!room().vote) await vote(borya, vika);
      for (const one of [gena, dima, vika]) {
        if (room().vote && !room().vote.yes.includes(one.id)) await ballot(one, true, room().vote.id);
        await back();
        if (room().vote && !room().vote.yes.includes(one.id)) await ballot(one, true, room().vote.id);
      }
      cloud.fuse(0);
      if (owner() !== vika.id || room().owner.term !== 2 || room().vote) fail(`голосование, авария после записи ${step}: владелец не тот или голос посчитан дважды`);
      await pass(MINUTE);
      if (owner() !== vika.id) fail(`голосование, авария после записи ${step}: права ушли дальше`);
    });
  }

  // Комната закрывается: на каком бы шаге она ни упала, от неё ничего не останется.
  for (let step = 1, fell = true; fell; step++) {
    await scene(['Аня'], async ({ cloud, tv, pass }) => {
      const writes = cloud.count('Room', 'writes');
      cloud.fuse(step);
      await tv.say({ t: 'end' });
      fell = cloud.count('Room', 'writes') - writes >= step;
      await pass(4 * HOUR);
      if (cloud.stored('Room').length || cloud.stored('Door').length) fail(`комнату закрыли, авария после записи ${step}: что-то осталось`);
    });
  }
  return crashes;
};

// ---------- Код комнаты ----------

cases['Знаки кода'] = async () => {
  const seen = {};
  const many = 200000;
  for (let i = 0; i < many; i++) for (const sign of newCode()) seen[sign] = (seen[sign] || 0) + 1;
  const mean = (many * LENGTH) / SIGNS.length;
  if (Object.keys(seen).sort().join('') !== SIGNS || Object.values(seen).some((n) => Math.abs(n / mean - 1) > 0.025)) fail('одни знаки в кодах встречаются чаще других');
  const ticket = 'Ab3-_x9QwErTyUiOpAs0Zz', link = `https://qqmarzy.github.io/kubik/#K7MP2X.${ticket}`;
  for (const [text, code, odd = ''] of [
    ['K7MP2X', 'K7MP2X'], ['k7mp2x', 'K7MP2X'], ['K7M P2X', 'K7MP2X'], [' k7m-p2x\n', 'K7MP2X'], ['К7МР2Х', 'K7MP2X'], ['к7м р2х', 'K7MP2X'],
    ['https://qqmarzy.github.io/kubik/#K7MP2X', 'K7MP2X'], [link, 'K7MP2X'], ['Заходи: https://qqmarzy.github.io/kubik/#K7MP2X', 'K7MP2X'],
    ['K7BP5X'.replace('5', 'S'), 'K78P5X'], ['Z7MP2X', '27MP2X'], ['K7', 'K7'], ['', ''], ['O7MP2X', '7MP2X', 'O'], ['1', '', '1'],
  ]) {
    const got = readCode(text);
    if (got.code !== code || got.odd !== odd) fail(`вставили «${text}», а прочитали ${JSON.stringify(got)}`);
  }
  if (readCode(link).ticket !== ticket || readCode('#K7MP2X').ticket !== '') fail('билет из ссылки прочитан неверно');
  if (['tv', 'pad', 'farkle', 'ludo', 'tycoon'].some((name) => isCode(readCode(name).code))) fail('адрес экрана похож на код комнаты');
};

// ---------- Настоящие страницы ----------

/**
 * Дальше с тем же сервером говорят настоящие room.js и guest.js, только без экранов: телевизор и телефоны, какими их
 * откроют люди. table — что лежит на столе у телевизора.
 */
async function party(names, play) {
  const clock = createClock(), cloud = createCloud(server, settings, clock), browser = createBrowser(cloud, clock);
  const { createRoom } = await import('../js/party/room.js'), { createGuest } = await import('../js/party/guest.js'), { createLink } = await import('../js/party/link.js');
  const opened = [];
  const world = {
    clock, cloud, browser, pads: [],
    pass: (ms) => clock.pass(ms),
    record: () => cloud.stored('Room')[0].data,

    /** Телевизор; saved — что он помнил до перезагрузки. */
    async screen(saved = null) {
      const tv = { acts: [], over: '', linked: 0, vote: null, play: null, news: 0, screens: [], arrivals: [], acks: [] };
      tv.room = createRoom({
        saved: JSON.parse(JSON.stringify(saved)),
        compose: () => ({ stage: 'lobby', play: tv.play }),
        onAct: ({ id }, { n }) => tv.acts.push([id, n]),
        onEnd: (why) => (tv.over = why),
        onLink(n) {
          tv.linked = n;
          if (!n) tv.vote = null; // так же делают и страницы: вернётся связь — сервер расскажет заново
        },
        onVote: (vote) => (tv.vote = vote),
        onPeople: () => void tv.news++,
        onScreens(list, news) {
          tv.screens = list;
          if (news) tv.arrivals.push(news);
        },
        onAck: (id, k) => tv.acks.push([id, k]),
        onKeys() {}, onNewer() {}, onDoor() {},
      });
      tv.room.seat(true, 8);
      opened.push(() => tv.room.close(false));
      world.tv = tv;
      await clock.settle();
      return tv;
    },

    /** Ещё один телевизор: по коду с экрана или со своим ключом. */
    async second(key, side = 'screen') {
      const it = { key: null, pics: [], main: null, over: '', linked: 0, waits: [] };
      it.link = createLink({
        side,
        key: key || { code: world.tv.room.door.code, mark: mark() },
        onRoom: (next) => (it.key = next),
        onPicture: (text) => it.pics.push(text),
        onMain: (on) => (it.main = on),
        onEnd: (why) => (it.over = why),
        onChange: (n) => (it.linked = n),
        onWait: (why) => it.waits.push(why),
        onNote() {}, onOwner() {},
      });
      opened.push(() => it.link.close());
      await pass(200);
      return it;
    },

    /** Телефон. Без key навёл камеру на экран, а с ним — вернулся на своё место. */
    async phone(name, key) {
      const { code, ticket } = world.tv.room.door || {}, pad = { key: null, state: null, waits: [], over: '', quiet: false, linked: 0, vote: null, replies: [], owner: '', news: [], states: 0 };
      pad.guest = createGuest({
        key: key || { code, ticket, mark: mark() },
        name,
        onRoom: (next) => (pad.key = next),
        onState(state) {
          pad.state = state;
          pad.states++;
        },
        onQuiet: (quiet) => (pad.quiet = quiet),
        onLink(n) {
          pad.linked = n;
          if (!n) pad.vote = null;
        },
        onOwner: ({ id }) => (pad.owner = id),
        onWait: (why) => pad.waits.push(why),
        onEnd: (why) => (pad.over = why),
        onVote: (vote) => (pad.vote = vote),
        onReply: ({ t }, why) => pad.replies.push(`${t} ${why}`.trim()),
        onNews: (news) => pad.news.push(news),
        onDoor() {},
      });
      opened.push(() => pad.guest.close());
      await pass(200);
      return pad;
    },
  };
  const { pass } = world;
  try {
    await world.screen();
    for (const name of names) world.pads.push(await world.phone(name));
    await play(world, ...world.pads);
  } finally {
    opened.forEach((close) => close());
    browser.close();
    clock.stop();
    cloud.close();
  }
}

cases['Страницы: второй телевизор'] = () => party(['Аня', 'Боря'], async (world, anya, borya) => {
  const { pass, second, screen, browser, cloud } = world, extra = await second(), { tv } = world, list = () => world.tv.screens.map(({ no, on }) => `${no}${on ? '' : '−'}`).join();
  if (!extra.linked || !extra.main || extra.key.room !== tv.room.save().key.room) fail('второй телевизор не вошёл по коду');
  if (list() !== '2' || tv.arrivals.length !== 1 || anya.guest.screens.length !== 1 || borya.guest.screens.length) fail('о втором экране не узнали телевизор и владелец — или узнал кто-то лишний');
  if (tv.room.door.tvs !== 8) fail('телевизор не знает, сколько их может быть');

  // Кусок картинки доходит как есть, а подтверждение — обратно.
  const { id } = tv.screens[0], piece = 'n:1:0:1\n[["t",5,"Счёт"]]';
  if (!tv.room.picture(piece, [id]) || !(await pass(100), extra.pics.includes(piece))) fail('картинка не дошла до второго экрана');
  extra.link.ack(1);
  await pass(100);
  if (JSON.stringify(tv.acks) !== JSON.stringify([[id, 1]])) fail('основной телевизор не узнал, что показал экран');

  // Картинок хочется отправить слишком много: лишнее подождёт, а записки телефонам идут, и сервер телевизор не отключает.
  let sent = 0;
  for (let i = 0; i < 3000; i++) {
    if (tv.room.picture(`p:${i}:0:1\n=1`, [id])) sent++;
    if (i % 10 === 0) await pass(20);
  }
  if (sent < 100 || sent > 6 * 40 + 80) fail(`за шесть секунд ушло ${sent} кусков картинки`);
  const { states } = anya;
  tv.room.send();
  await pass(200);
  if (!tv.linked || tv.over || anya.states <= states) fail('картинка для экранов помешала телефонам, или сервер отключил телевизор');

  // Обрыв, перезагрузка основного, авария сервера: экран возвращается сам и на своё место.
  await browser.cut(extra.key.pass);
  await pass(50);
  if (list() !== '2−') fail('экран пропал, а телевизор об этом не знает');
  await pass(3 * SECOND);
  if (!extra.linked || list() !== '2') fail('экран не вернулся после обрыва');
  const saved = tv.room.save();
  tv.room.close(false);
  await pass(300);
  if (extra.main) fail('экран не заметил, что основной телевизор пропал');
  const again = await screen(saved);
  again.room.gather(saved.people);
  await pass(300);
  if (!extra.main || list() !== '2' || anya.guest.screens.length !== 1) fail('основной телевизор перезагрузили, и он не знает, какие есть экраны');
  cloud.crash();
  await pass(5 * SECOND);
  if (!extra.linked || list() !== '2' || anya.guest.screens.length !== 1) fail('после аварии второй экран не вернулся');

  // Страница помнит, кем была, а сервер — кто она на самом деле.
  const liar = await second(extra.key, 'tv');
  if (liar.over !== 'screen') fail(`экран назвался основным телевизором: ${liar.over}`);
  await pass(5 * SECOND);

  // Владелец отключает экран: сам он не возвращается, а с прежним ключом не войти.
  const mine = extra.over === 'taken' ? await second(extra.key) : extra;
  anya.guest.order('off', { id });
  await pass(300);
  if (mine.over !== 'kick' || list() !== '' || anya.guest.screens.length || !anya.replies.includes('off')) fail(`владелец отключил экран, а тот: ${mine.over}`);
  if ((await second(extra.key)).over !== 'kick') fail('отключённый экран вернулся с прежним ключом');
  if ((await second({ code: '222222', mark: mark() })).over !== 'none') fail('экран вошёл по коду, которого нет');
});

cases['Страницы: замена основного телевизора'] = () => party(['Аня', 'Боря'], async (world, anya, borya) => {
  const { pass, second, screen } = world, extra = await second(), old = world.tv, saved = old.room.save(), { code } = old.room.door, [{ id }] = old.screens;
  const orphans = () => [anya, borya].map(({ guest }) => Number(guest.orphan)).join('');

  // Основной выключили. Пятнадцать секунд его ждут, и только потом место можно отдать.
  old.room.close(false);
  await pass(5 * SECOND);
  if (extra.main) fail('экран не заметил, что основной пропал');
  anya.guest.order('main', { id });
  await pass(300);
  if (extra.over || anya.replies.join() !== 'main alive') fail(`основной только что пропал, а его уже заменили: ${extra.over} ${anya.replies}`);
  await pass(9 * SECOND);
  if (orphans() !== '00') fail('телефоны раньше времени решили, что телевизор не вернётся');
  await pass(2 * SECOND);
  if (orphans() !== '11' || anya.guest.screens.length !== 1 || borya.guest.screens.length) fail('основного нет, а продолжить на другом экране владельцу не предложить');

  // Не владелец этого не может, а владелец — может.
  borya.guest.order('main', { id });
  await pass(300);
  if (extra.over || borya.replies.join() !== 'main owner') fail(`не владелец сменил основной телевизор: ${borya.replies}`);
  anya.guest.act({ n: 1 }); // нажали, пока телевизора нет: дождётся нового
  anya.guest.order('main', { id });
  await pass(300);
  if (extra.over !== 'main' || anya.replies[1] !== 'main') fail(`экран не назначили основным: ${extra.over} ${anya.replies}`);
  if (orphans() !== '00') fail('основной назначен, а его всё ещё предлагают заменить');

  const now = await screen(Object.assign({}, saved, { key: extra.key }));
  if (!now.linked || now.over || now.room.door.code !== code) fail('новый основной телевизор не открыл ту же комнату');
  if (now.room.people.map(({ name }) => name).join() !== 'Аня,Боря' || now.room.host !== anya.key.id) fail(`на новом основном не те люди или не тот владелец: ${now.room.people.map(({ name }) => name)}`);
  await pass(SECOND);
  if (now.acts.map(([, n]) => n).join() !== '1' || anya.guest.waiting || anya.quiet || borya.quiet) fail('телефоны не узнали новый основной телевизор');

  // Прежний включили: он экран, ничего не решает и вернуться в основные сам не может.
  const back = await screen(saved);
  if (back.over !== 'screen' || back.room.people.length || !now.linked) fail(`прежний основной вернулся: ${back.over}`);
  world.tv = now;
  const twin = await second(saved.key);
  if (!twin.linked || !twin.main || twin.over || now.screens.map(({ no, on }) => `${no}${on}`).join() !== '1true' || anya.guest.screens.length !== 1) fail('прежний основной не стал дополнительным экраном со своим номером');
  anya.guest.act({ n: 2 });
  await pass(300);
  if (now.acts.length !== 2 || old.acts.length || back.acts.length) fail('нажатие досталось не тому телевизору');

  // Сменился владелец — телевизоры на местах.
  anya.guest.order('give', { id: borya.key.id });
  await pass(300);
  if (now.over || twin.over || now.room.host !== borya.key.id || borya.guest.screens.length !== 1 || anya.guest.screens.length) fail('владелец сменился, и что-то случилось с телевизорами');

  // Основной ушёл сам: ждать его незачем.
  now.room.leave();
  now.room.close(false);
  await pass(4 * SECOND);
  if (orphans() !== '11') fail('основной ушёл сам, а телефоны его ждут');
  borya.guest.order('main', { id: borya.guest.screens[0].id });
  await pass(300);
  if (twin.over !== 'main') fail(`после ухода основного экран не занял его место: ${twin.over} ${borya.replies}`);
});

cases['Телевизор: обрыв, перезагрузка, вторая вкладка'] = () => party([], async ({ tv, cloud, pass, screen, record, browser }) => {
  const { code } = tv.room.door, { pass: own } = tv.room.save().key;
  if (!isCode(code) || !tv.linked) fail('телевизор не получил код от сервера');
  cloud.crash();
  await pass(SECOND);
  if (!tv.linked || tv.room.door.code !== code || record().room.left) fail('сервер упал, а телевизор сам не вернулся за секунду');
  await browser.cut(own, true); // связь пропала молча: ни одна сторона не знает
  await pass(16 * SECOND);
  if (!tv.linked || !browser.alive(own)) fail('телевизор за пятнадцать секунд не заметил, что связи нет');
  await browser.cut(own, true);
  await browser.wake();
  await pass(3 * SECOND);
  if (!tv.linked || !browser.alive(own)) fail('сеть вернулась, а телевизор проверил связь не сразу');

  const saved = tv.room.save();
  tv.room.close(false);
  const again = await screen(saved);
  if (again.room.door.code !== code || cloud.stored('Room').length !== 1) fail('после перезагрузки у телевизора другая комната');
  const second = await screen(saved);
  if (again.over !== 'taken' || !second.linked) fail('вторая вкладка не забрала комнату, или первая об этом не знает');
  await pass(MINUTE);
  if (again.linked || !second.linked) fail('вкладки отнимают комнату друг у друга');
  again.room.back();
  await pass(SECOND);
  if (!again.linked || second.over !== 'taken') fail('вернуть комнату в первую вкладку не вышло');
});

cases['Сколько стоит приставка: пустое приглашение и партия'] = () => party([], async ({ tv, cloud, pass, phone }) => {
  const calls = () => cloud.count('Room') + cloud.count('Room', 'rings'), pings = () => cloud.count('Room', 'pings');
  await pass(10 * SECOND);
  const [woken, asked] = [calls(), pings()];
  await pass(HOUR);
  const cost = calls() - woken + (pings() - asked) / 20; // двадцать записок — один оплаченный запрос
  if (!tv.linked || calls() - woken > 2 || cost > 20) fail(`за час пустого приглашения комнату будили ${calls() - woken} раз, оплаченных запросов ${cost}`);
  await phone('Аня');
  await phone('Боря');
  const before = pings();
  await pass(10 * MINUTE);
  if (pings() !== before) fail('кто-то играет, а страницы всё равно спрашивают, на месте ли сервер');
});

cases['Соединение пропало молча: за сколько это видно'] = () => party(['Аня', 'Боря'], async ({ tv, pass, browser }, anya, borya) => {
  /** Сколько секунд прошло, пока это не заметили. */
  const until = async (test) => {
    let ms = 0;
    for (; !test() && ms < MINUTE; ms += 100) await pass(100);
    return ms / SECOND;
  };
  const vanish = async (own) => {
    browser.dark.add(own);
    await browser.cut(own, true);
  };
  const heal = async () => {
    browser.dark.clear();
    await browser.wake();
    await pass(20 * SECOND);
  };
  const { pass: own } = borya.key, { pass: big } = tv.room.save().key, worst = [0, 0];
  for (let shift = 0; shift < 4; shift++) { // телефон и телевизор напоминают о себе раз в четыре секунды: пробуем с разных мест
    await pass(shift * SECOND + 100);
    await vanish(own);
    worst[0] = Math.max(worst[0], await until(() => !tv.room.people[1].on));
    await heal();
    await vanish(big);
    worst[1] = Math.max(worst[1], await until(() => anya.quiet));
    await heal();
  }
  if (worst[0] > 11 || worst[1] > 10) fail(`телевизор заметил пропажу телефона за ${worst[0]} с, а телефон — телевизора за ${worst[1]} с`);
  anya.guest.close();
  borya.guest.close();
  await pass(MINUTE);
  await vanish(big);
  const alone = await until(() => !tv.linked);
  if (alone > 15) fail(`в пустом приглашении телевизор заметил, что связи нет, за ${alone} с`);
});

cases['Телевизор: новая комната'] = () => party([], async ({ tv, cloud, pass, screen, browser }) => {
  const { pass: own } = tv.room.save().key;
  browser.dark.add(own); // нажали «Новую комнату», а интернета в этот миг нет
  await browser.cut(own);
  tv.room.close(true);
  const next = await screen();
  if (!next.linked || cloud.stored('Room').length !== 2) fail('новая комната не открылась');
  browser.dark.clear();
  await pass(30 * SECOND);
  if (cloud.stored('Room').length !== 1 || cloud.stored('Door').length !== 1) fail('прежняя комната осталась на сервере, хотя связь вернулась');
  if (tv.over) fail('комнату закрыли сами, а телевизор думает, что её у него отняли');
  const saved = next.room.save();
  next.room.close(false);
  await pass(4 * HOUR);
  const late = await screen(saved);
  if (late.over !== 'gone') fail(`комната закрылась по сроку, а телевизор узнал другое: ${late.over}`);
  const crowd = [];
  for (let i = 0; i < 5; i++) crowd.push(await screen()); // больше трёх комнат в минуту одной сети не дают
  if (crowd.every(({ linked }) => linked)) fail('одна сеть открыла пять комнат за минуту');
  await pass(2 * MINUTE);
  if (!crowd.every(({ linked }) => linked)) fail('телевизору отказали из-за частых попыток, и больше он не просился');
});

cases['Телефон: вход, имя и возвращение'] = () => party([], async ({ tv, pass, phone, record, browser }) => {
  const seats = () => tv.room.people.map(({ name, on }) => `${name}${on ? '' : '*'}`).join();
  let anya = await phone('');
  if (!anya.key || seats()) fail('телефон впустили, но имени ещё нет: на телевизоре его быть не должно');
  anya.guest.rename('Аня');
  await pass(200);
  const { id } = anya.key;
  if (seats() !== 'Аня' || anya.owner !== id || anya.state.code !== tv.room.door.code) fail('назвалась, а за стол не села или не владелец');

  anya.guest.close(); // страницу открыли заново
  anya = await phone('Аня', anya.key);
  if (seats() !== 'Аня' || anya.key.id !== id || !anya.state) fail('после перезагрузки страницы место другое');
  anya.guest.order('code');
  await pass(200);
  await browser.cut(anya.key.pass);
  await pass(SECOND);
  if (!anya.linked || seats() !== 'Аня') fail('код сменили, и свой не смог вернуться по пропуску');
  const again = await phone('Аня', Object.assign({ code: tv.room.door.code, ticket: tv.room.door.ticket, mark: mark() }, anya.key));
  if (again.key.id !== id || anya.over !== 'taken') fail('навела камеру ещё раз, а место новое или занято дважды');
  await pass(MINUTE);
  if (anya.linked || !again.linked) fail('две вкладки отнимают место друг у друга');
  anya.guest.back();
  await pass(200);
  if (!anya.linked || again.over !== 'taken' || seats() !== 'Аня') fail('«Играть здесь» место не вернуло');
  await browser.cut(anya.key.pass);
  await pass(SECOND);
  if (!anya.linked) fail('после «Играть здесь» телефон больше не возвращается сам');

  anya.guest.order('shut', { on: true });
  await pass(200);
  const borya = await phone('Боря');
  if (borya.waits.join() !== 'closed' || Object.keys(record().phones).length !== 1) fail('вход закрыт, а телефон этого не узнал');
  anya.guest.order('shut', { on: false });
  await pass(16 * SECOND);
  if (seats() !== 'Аня,Боря') fail('вход открыли, а ждавший сам не вошёл');
  tv.room.seat(false, 8); // партия
  await pass(200);
  const vika = await phone('Вика');
  await pass(31 * SECOND);
  if (vika.waits.join() !== 'busy,busy,busy' || seats() !== 'Аня,Боря') fail('посреди партии впустили нового, или он об этом не знает');
  tv.room.seat(true, 2);
  await pass(16 * SECOND);
  if (vika.waits.pop() !== 'full') fail('мест нет, а телефон об этом не знает');
  tv.room.seat(true, 8);
  await pass(16 * SECOND);
  if (seats() !== 'Аня,Боря,Вика') fail('место освободилось, а ждавший сам не вошёл');

  const wrong = await phone('Гена', { code: tv.room.door.code === '222222' ? '333333' : '222222', ticket: '', mark: mark() });
  if (wrong.over !== 'none') fail(`не тот код: ${wrong.over}`);
  const stale = await phone('Гена', Object.assign({}, anya.key, { pass: 'x'.repeat(43) }));
  if (stale.over !== 'pass') fail(`сервер не помнит пропуска, а телефон узнал другое: ${stale.over}`);
});

cases['Владелец пропал: место за ним минуту'] = () => party(['Аня', 'Боря'], async ({ tv, pass, browser, record }, anya, borya) => {
  const seats = () => tv.room.people.map(({ name, on }) => `${name}${on ? '' : '*'}`).join(), { pass: own, id } = anya.key;
  browser.dark.add(own);
  await browser.cut(own, true); // заблокировала телефон: соединение ещё открыто, но она молчит
  await pass(13 * SECOND);
  if (seats() !== 'Аня*,Боря' || !record().owner.until) fail('владелец молчит, а телевизор или сервер этого не заметил');
  await pass(45 * SECOND);
  if (seats() !== 'Аня*,Боря' || tv.room.awaited.id !== id || borya.owner !== id) fail('владельца ещё ждём, а его плитки уже нет или права уже ушли');
  await pass(20 * SECOND);
  if (borya.owner !== borya.key.id || seats() !== 'Боря') fail('минута прошла, а права не перешли или место всё ещё занято');
  await pass(10 * MINUTE);
  browser.dark.clear(); // сеть вернулась, но телефон об этом не сказал: ждём его очередной попытки
  await pass(35 * SECOND);
  if (!anya.linked || seats() !== 'Боря,Аня' || anya.owner !== borya.key.id) fail('после долгого отсутствия телефон не вернулся за полминуты или отобрал права');
});

cases['Телефон пишет слишком часто или слишком много'] = () => party(['Аня', 'Боря'], async ({ tv, pass, browser }, anya, borya) => {
  const { pass: big } = tv.room.save().key;
  browser.dark.add(big);
  await browser.cut(big); // телевизора нет, а Аня всё жмёт: столько нажатий в одну записку не поместится
  for (let i = 0; i < 40; i++) {
    for (let k = 0; k < 15; k++) anya.guest.act({ n: i * 15 + k, list: Array(30).fill(12345678) });
    await pass(SECOND);
  }
  browser.dark.clear();
  await pass(20 * SECOND);
  const done = tv.acts.map(([, n]) => n);
  if (!anya.linked || anya.waits.length || anya.guest.waiting || done.length < 20 || done.some((n, i) => n !== i)) fail(`пока телевизора не было, нажатий накопилось слишком много: дошло ${done.length}, просился ${anya.waits}`);
  for (let i = 0; i < 400; i++) borya.guest.hello(); // так бывает, разве что страница сломалась
  await pass(5 * SECOND);
  if (borya.linked || borya.waits.join() !== 'slow') fail(`сервер отключил того, кто слишком частит, а телефон лезет обратно: ${borya.waits}`);
  await pass(40 * SECOND);
  if (!borya.linked || !tv.room.people[1].on || !anya.linked) fail('через полминуты он не вернулся');
});

cases['Телефон: обрывы'] = () => party(['Аня', 'Боря'], async ({ tv, pass, browser, cloud }, anya, borya) => {
  const on = (name) => tv.room.people.find((one) => one.name === name).on, { pass: own } = borya.key;
  await browser.cut(own); // связь моргнула: на телевизоре этого не видно
  await pass(100);
  if (!on('Боря')) fail('телефон только что пропал, а плитка уже бледная');
  await pass(SECOND);
  if (!borya.linked || !on('Боря')) fail('связь моргнула, и телефон сам не вернулся за секунду');
  browser.dark.add(own);
  await browser.cut(own);
  await pass(5 * SECOND);
  if (on('Боря')) fail('телефона нет пять секунд, а на телевизоре он на связи');
  await pass(MINUTE);
  if (!borya.quiet) fail('у телефона нет связи, а он об этом молчит');
  browser.dark.clear();
  await browser.wake();
  await pass(SECOND);
  if (!borya.linked || borya.quiet) fail('сеть появилась, а телефон не вернулся за секунду');

  await browser.cut(own, true); // пропал молча: первым это видит телевизор
  browser.dark.add(own);
  await pass(13 * SECOND);
  if (on('Боря') || cloud.stored('Room')[0].data.room.left) fail('телефон молчит, а телевизор ему верит');
  browser.dark.clear();
  await pass(16 * SECOND);
  if (!on('Боря')) fail('телефон вернулся, а на телевизоре его нет');

  const { pass: big } = tv.room.save().key; // телевизор пропал: сначала с обрывом, потом молча
  browser.dark.add(big);
  await browser.cut(big);
  await pass(4 * SECOND);
  if (!anya.quiet || !anya.linked) fail('телевизора нет, а телефоны об этом не знают');
  await pass(20 * SECOND);
  browser.dark.clear();
  for (let i = 0; !tv.linked && i < 200; i++) await pass(100);
  for (let i = 0; i < 10; i++) {
    await pass(100);
    if (!on('Аня') || !on('Боря')) fail('связи не было у телевизора, а пропавшими он считает телефоны');
  }
  await pass(5 * SECOND);
  if (anya.quiet || !on('Аня') || !on('Боря')) fail('телевизор вернулся, а кто-то этого не заметил');
  await browser.cut(big, true);
  browser.dark.add(big);
  await pass(17 * SECOND);
  if (!anya.quiet || !cloud.stored('Room')[0].data.main.left) fail('телевизор пропал молча, а сервер от телефонов об этом не узнал');
});

cases['Владелец: телефоны и телевизор вместе'] = () => party(['Аня', 'Боря', 'Вика'], async ({ tv, cloud, pass, phone, screen, record }, anya, borya, vika) => {
  const seats = () => world.room.people.map(({ name, on }) => `${name}${on ? '' : '*'}`).join(), last = (pad) => pad.news[pad.news.length - 1] || {};
  const order = async (pad, what, more) => {
    pad.replies.length = 0;
    pad.guest.order(what, more);
    await pass(200);
    return pad.replies.join();
  };
  let world = tv;
  const { door } = tv.room, enter = (name, own) => phone(name, { code: world.room.door.code, ticket: '', mark: own }); // по коду, без билета
  if ([anya, borya, vika].some(({ owner }) => owner !== anya.key.id) || !anya.guest.door || borya.guest.door) fail('владелец не тот, кто сел первым, или код знает не только он');

  // Исключить: место свободно, код прежний, а вернётся он новым игроком, и владелец узнает, кто это был.
  const own = mark(), gena = await enter('Гена', own);
  if (await order(anya, 'kick', { id: gena.key.id }) !== 'kick' || gena.over !== 'kick' || seats() !== 'Аня,Боря,Вика' || world.room.door.code !== door.code) fail('исключить не вышло, или код сменился сам');
  const again = await enter('Геннадий', own);
  if (again.key.id === gena.key.id || last(anya).back.name !== 'Гена' || last(anya).back.id !== again.key.id || borya.news.length) fail('исключённый вернулся, а владелец этого не узнал или узнал кто-то ещё');

  // Забанить: имя помнит телевизор, даже если его перезагрузили, а видит только владелец.
  if (await order(anya, 'ban', { id: again.key.id }) !== 'ban' || again.over !== 'ban' || (await enter('Гена', own)).over !== 'ban') fail('забанили, а он всё равно вошёл');
  if (last(anya).banned.map(({ name }) => name).join() !== 'Геннадий' || borya.news.length) fail('список забаненных не тот, или его видят все');
  const saved = world.room.save();
  world.room.close(false);
  world = await screen(saved);
  await pass(5 * SECOND);
  if (seats() !== 'Аня,Боря,Вика' || last(anya).banned.map(({ name }) => name).join() !== 'Геннадий') fail('после перезагрузки телевизора список забаненных пропал');

  // Страницу открыли заново: команды нумеруются дальше, иначе сервер примет их за повтор.
  anya.guest.close();
  anya = await phone('Аня', anya.key);
  if (await order(anya, 'hide', { on: true }) !== 'hide' || !world.room.door.hidden || await order(anya, 'hide', { on: false }) !== 'hide' || world.room.door.hidden) fail('после перезагрузки страницы команды владельца не выполняются');

  // Передать права: у нового владельца и код, и список, у прежнего — ничего.
  if (await order(borya, 'kick', { id: vika.key.id }) !== 'kick owner' || seats() !== 'Аня,Боря,Вика') fail('участник исключил другого');
  if (await order(anya, 'give', { id: borya.key.id }) !== 'give' || [anya, borya, vika].some(({ owner }) => owner !== borya.key.id)) fail('права передали, а знают об этом не все');
  if (anya.guest.door || !borya.guest.door || last(borya).banned.length !== 1 || last(borya).back) fail('у нового владельца нет кода или списка забаненных, либо код остался у прежнего');
  if (await order(borya, 'unban', { id: again.key.id }) !== 'unban' || last(borya).banned.length || (await enter('Гена', own)).over) fail('бан сняли, а войти нельзя');
  if (last(borya).back.name !== 'Геннадий') fail('владелец не узнал, что вернулся тот, кого он банил');
  await order(borya, 'give', { id: anya.key.id });
  if (last(anya).back) fail('новому владельцу сказали о возвращении, которое его не касается');
  await order(anya, 'give', { id: borya.key.id });

  // Посреди партии: исключили, отложили, продолжили — его больше не ждём.
  const table = world.room.save().people;
  world.room.seat(false, 8);
  await pass(200);
  if (await order(borya, 'kick', { id: vika.key.id }) !== 'kick' || vika.over !== 'kick') fail('посреди партии исключить не вышло');
  if ((await enter('Вика', mark())).waits.join() !== 'busy') fail('посреди партии впустили нового');
  world.room.seat(true, 8);
  world.room.gather(table);
  if (seats() !== 'Аня,Боря,Гена') fail(`продолжили партию и ждём того, кого исключили: ${seats()}`);

  // Код и вход: порознь и вместе, и никого не отключают.
  await order(borya, 'hide', { on: true });
  if (anya.state.code || borya.guest.door.code !== world.room.door.code) fail('код скрыли, а участник его видит или владелец — нет');
  await order(borya, 'shut', { on: true });
  await order(borya, 'code');
  if (world.room.door.code === door.code || !world.room.door.hidden || !world.room.door.shut || seats() !== 'Аня,Боря,Гена') fail('код сменили, а вход открылся, код показался или кого-то отключило');
  if ((await phone('Даша')).waits.join() !== 'closed') fail('вход закрыт, а нового впустили');
  if (Object.keys(record().phones).some((id) => record().phones[id].out === 'ban') || !cloud.stored('Door').length) fail('в записях сервера не то');
});

cases['15. Телевизор заваливают изнутри, а партия идёт'] = () => party(['Аня', 'Боря'], async ({ tv, clock, cloud, pass, phone }, anya, borya) => {
  const [spammer, renamer, stranger, nester] = Array.from({ length: 4 }, (_, i) => new Page(cloud, clock, `враг ${i}`)), late = await phone('Вика'), { warn } = console;
  for (const enemy of [spammer, renamer, stranger, nester]) if ((await enemy.join(tv.room.door.code)) !== 'ok' || !(await enemy.connect())) fail('враг не вошёл: проверять нечего');
  const card = (enemy, more) => enemy.say({ t: 'msg', d: Object.assign({ v: 8, got: 0, acts: [] }, more) });
  await late.guest.leave(); // вышла и вернётся посреди партии: места за столом ей уже нет
  late.guest.close();
  await card(spammer, { name: 'Гена' });
  await card(renamer, { name: 'Дима' });
  await pass(SECOND);
  tv.room.seat(false, 8);
  tv.play = { own: Object.assign({}, ...tv.room.people.map(({ id }) => ({ [id]: { card: 1 } }))) }; // ключей враги не назвали: их личное уходит отдельно
  await pass(SECOND);
  const back = await phone('Вика', late.key), { news } = tv;
  let slow = 0, cut = 0;
  anya.states = 0;
  console.warn = () => {}; // о каждой выброшенной записке телевизор пишет в журнал
  for (let i = 0; i < 400; i++) { // двадцать секунд каждый шлёт столько, сколько терпит сервер
    await card(spammer, { name: 'Гена', acts: Array.from({ length: 200 }, (_, k) => [clock.time * 1000 + k, { n: 1e6 }]) });
    await pass(17);
    await card(renamer, { name: `Имя ${i}`, lang: `l${i}` });
    await pass(17);
    await card(stranger, { name: 'Чужой' });
    await nester.say(`{"t":"msg","d":${'['.repeat(3900)}${']'.repeat(3900)}}`);
    if (i % 20 === 10) {
      anya.guest.act({ n: i });
      const from = clock.time;
      while (!tv.acts.some(([, n]) => n === i) && clock.time - from < 2 * SECOND) await pass(10);
      slow = Math.max(slow, clock.time - from);
    }
    if (!tv.linked || !anya.linked || !borya.linked) cut++;
    await pass(16);
  }
  console.warn = warn;
  if (cut) fail('телевизор заваливают, и связь рвётся');
  if (slow > 200) fail(`телевизор заваливают, и нажатие идёт ${slow} мс`);
  if (anya.states > 34 * 25) fail(`телефонам приходит слишком много: ${anya.states} записок`);
  const spam = tv.acts.filter(([, n]) => n === 1e6).length;
  if (spam > 80 + 40 * 25) fail(`с одного телефона телевизор сделал ${spam} нажатий`);
  if (tv.news - news > 40) fail(`один телефон меняет имя, а телевизор ${tv.news - news} раз рисует всех заново`);
  const { decent } = await import('../js/party/link.js'), nested = (n) => JSON.parse(`${'['.repeat(n)}1${']'.repeat(n)}`);
  if (!decent(nested(12)) || decent(nested(30))) fail('предел вложенности не тот');
  if (!back.state || back.state.out[late.key.id] !== 'busy' || tv.room.people.some(({ name }) => name === 'Чужой' || name === 'Вика')) fail('посреди партии за стол сел чужой, или вернувшаяся не знает, почему ждёт');
});

cases['Телефон без имени не получает ни одной записки'] = () => party(['Аня', 'Боря'], async ({ tv, pass, phone, record }) => {
  const mute = await phone('');
  await pass(MINUTE);
  if (!mute.linked || mute.state || mute.news.length || tv.room.people.length !== 2 || record().room.seats.length !== 2) fail('телефон не назвался, а телевизор ему что-то рассказал');
});

// ---------- Случайные вечера с телевизорами ----------

/**
 * Три телевизора и три телефона: все пропадают и возвращаются, сервер спит и падает, владелец меняет основной телевизор и
 * отключает экраны. Основной в комнате всегда один, сменить его может только владелец, а решает и рассылает только он.
 */
async function hall(number, stats) {
  seed = Math.imul(number, 2654435761) >>> 0;
  await scene(['Аня', 'Боря', 'Вика'], async (world, ...people) => {
    const { cloud, pass, room, page } = world, tvs = [world.tv, page('второй'), page('третий')], count = (what) => (stats[what] = (stats[what] || 0) + 1);
    const linked = ({ line }) => Boolean(line) && line.other.readyState === 1 && !(line.other.mark || {}).gone, wrong = (what) => fail(`вечер с телевизорами № ${number}, ${step}: ${what}`);
    let step = 'начало', { term, id: main } = room().main, given = 0;
    const back = async (one) => {
      if (one.on) return;
      if (!one.pass || [4403, 4401].includes(one.code)) {
        if ((await one.join(room().room.code, { as: 'screen' })) !== 'ok') return;
        count('экранов');
      }
      await one.connect();
    };
    const steps = {
      hang: () => back(one(tvs)),
      cut: () => {
        const some = one(tvs.concat(people));
        return some.on && some.cut(chance() < 0.3);
      },
      phone: async () => {
        const some = one(people);
        if (!some.on) await some.connect();
      },
      async main() {
        const boss = people.find(({ on, id, owner }) => on && id === owner), next = one(tvs.filter(({ on, id }) => on && id !== room().main.id).concat(one(tvs))), alive = tvs.find((some) => some.id === room().main.id && linked(some));
        if (!boss || !next.id) return;
        const why = await boss.order('main', { id: next.id });
        if (why === '') given++, count('замен основного');
        if (why === '' && alive) wrong('живой основной телевизор заменили');
      },
      /** Основной выключили из розетки, и владелец не стал ждать его дольше, чем нужно. */
      async leave() {
        const main = tvs.find(({ id, on }) => on && id === room().main.id);
        if (main && chance() < 0.3) await main.say({ t: 'leave' });
        else if (main) await main.cut(chance() < 0.3);
        await pass(one([0, 9, 16, 28]) * SECOND);
        await steps.quiet();
        await steps.main();
      },
      async off() {
        const boss = people.find(({ on, id, owner }) => on && id === owner), next = one(tvs);
        if (boss && next.id) await boss.order('off', { id: next.id });
      },
      /** Каждый телевизор командует, но слушают только основной. */
      async speak() {
        const who = one(tvs), seats = room().room.seats.slice(), mark = random(1e9);
        if (!who.on) return;
        await who.say({ t: 'msg', to: people.map(({ id }) => id), d: { mark } });
        await who.say({ t: 'table', state: 'busy', seats });
        if (people.some((some) => some.got.some(({ d }) => d && d.mark === mark)) && who.id !== room().main.id) wrong('записку от чужого имени прислал не основной телевизор');
      },
      async press() {
        const from = one(people), mark = random(1e9);
        if (from.on) await from.say({ t: 'msg', d: { mark } });
        if (tvs.some((some) => some.id !== room().main.id && some.got.some(({ d }) => d && d.mark === mark))) wrong('нажатие попало не к основному телевизору');
      },
      crash: () => cloud.crash(),
      fuse: () => cloud.fuse(1 + random(3)),
      sleep: () => cloud.sleep(),
      quiet: () => people[random(3)].say({ t: 'quiet' }),
      time: () => pass(one([100, 2 * SECOND, 8 * SECOND, 17 * SECOND])),
    }, names = [...Object.keys(steps), 'hang', 'hang', 'hang', 'leave', 'time', 'time', 'phone', 'phone'];
    const look = () => {
      const { main: now, screens, owner } = room(), mains = tvs.filter((some) => linked(some) && (some.line.other.mark || {}).role === 'main');
      if (mains.length > 1 || (mains.length && mains[0].id !== now.id)) wrong('основных телевизоров двое, или основной — не тот, что в записях');
      if (now.term < term || (now.term === term && now.id !== main)) wrong('номер смены пошёл назад, или основной сменился сам');
      if (now.term > term + 1) wrong('основной сменился дважды за раз');
      if (screens[now.id].out) wrong('основной телевизор отключён');
      if (people.some((some) => some.on && some.owner !== owner.id)) wrong('телефон считает владельцем не того');
      ({ term, id: main } = now);
    };
    for (let i = 0; i < 70 && !process.exitCode; i++) {
      step = one(names);
      if (!cloud.stored('Room').length) return wrong('комната пропала сама');
      await steps[step]();
      await pass(20);
      look();
      tvs.concat(people).forEach((some) => (some.got = some.got.slice(-30)));
    }
    step = 'конец вечера';
    cloud.fuse(0);
    for (let i = 0; i < 3; i++) {
      for (const some of tvs.concat(people)) await back(some);
      await pass(3 * SECOND);
    }
    look();
    const { main: now, room: { seats } } = room();
    if (tvs.some((some) => !some.on || (some.welcome.role === 'main') !== (some.id === now.id))) wrong('все вернулись, а роли у телевизоров не те');
    if (seats.length !== 3) wrong('места за столом пропали');
    count('вечеров с телевизорами');
    return undefined;
  });
}

// ---------- Случайные вечера ----------

const OFTEN = {
  enter: 12, back: 14, cut: 6, leave: 2, table: 12, order: 14, echo: 4, vote: 10, ballot: 14, press: 4, drop: 3, quiet: 2,
  screen: 3, crash: 2, fuse: 3, sleep: 3, ring: 3, time: 12, long: 1,
  hang: 4, unhang: 3, picture: 4,
};
const BAG = Object.keys(OFTEN).flatMap((name) => Array(OFTEN[name]).fill(name));

/**
 * Вечер, где случается что угодно: входят и пропадают, командуют и голосуют, сервер спит, падает на любой записи и слышит
 * будильник дважды, а команды приходят ещё раз. После каждого шага сверяем то, что обязано быть верным всегда, а в конце,
 * когда все вернулись, — что спорить не о чем. number — номер вечера, stats — чего сколько случилось.
 */
export async function evening(number, stats) {
  seed = Math.imul(number, 2654435761) >>> 0;
  await scene(Array.from({ length: 2 + random(4) }, (_, i) => `№ ${i + 1}`), async (world, ...people) => {
    const { tv, cloud, clock, page, pass, seat, room } = world;
    const count = (what) => (stats[what] = (stats[what] || 0) + 1);
    const wrong = (what) => fail(`случайный вечер № ${number}, ${step}: ${what}`);
    const owners = {}, sent = [], codes = [], banned = new Set(), played = new Set(); // played — кто правда доиграл здесь партию
    let step = 'начало', was = room(), seen = clock.time, ended = 0;
    const walls = Array.from({ length: 3 }, (_, i) => page(`экран ${i + 1}`)); // другие телевизоры
    people.push(page('№ 6'), page('вторая вкладка № 1', { id: people[0].mark }));

    const refused = [4403, 4423]; // после этих кодов страница сама обратно не просится
    const linked = ({ line }) => Boolean(line) && line.other.readyState === 1 && !(line.other.mark || {}).gone;
    const present = (id) => people.some((guest) => guest.id === id && linked(guest)) && room().room.seats.includes(id);
    const boss = () => people.find(({ on, id, owner }) => on && id === owner);
    const some = (test) => one(people.filter(test).concat(null)) || people.find(test);

    /** Что бы ни случилось, это верно. */
    const look = () => {
      const now = room(), { owner, vote: poll, room: { code, seats }, phones, main } = now, { term } = owner;
      if (owners[term] !== undefined && owners[term] !== owner.id) wrong('один номер смены, а владельцев двое');
      owners[term] = owner.id;
      if (term < was.owner.term || main.id !== tv.id || main.term !== 1) wrong('номер смены пошёл назад, или основной телевизор сменился сам');
      if (owner.id && phones[owner.id].out) wrong('владелец исключён');
      if (owner.id && owner.id !== was.owner.id) {
        count('владельцев');
        const { why } = people.concat(tv).map((guest) => guest.last('owner')).find((note) => note && note.term === term) || {};
        if (!seats.includes(owner.id)) wrong('права у того, кого нет за столом');
        if (why === 'lost' && clock.time - seen < MINUTE) wrong('права ушли раньше, чем через минуту');
      }
      if (!owner.id || present(owner.id)) seen = clock.time;
      if (poll) {
        const said = poll.yes.concat(poll.no);
        if (new Set(said).size !== said.length || said.some((id) => !poll.voters.includes(id))) wrong('лишний голос');
        if (poll.voters.concat(poll.to).some((id) => !played.has(id) || id === owner.id)) wrong('голосует тот, кому нельзя');
        if (poll.term !== term || poll.need !== Math.floor(poll.voters.length / 2) + 1) wrong('порог не тот, или голосуют против прежнего владельца');
        if (!was.vote || was.vote.id !== poll.id) {
          count('голосований');
          if (ended && clock.time - ended < 30 * SECOND) wrong('новое голосование раньше, чем через тридцать секунд');
        }
      }
      if (was.vote && (!poll || poll.id !== was.vote.id)) ended = Math.min(clock.time, was.vote.until);
      if (code !== was.room.code) {
        codes.push(was.room.code);
        count('кодов');
        if (codes.length > new Set(sent.filter(({ t }) => t === 'code').map(({ term: of, n }) => `${of} ${n}`)).size) wrong('код сменился сам');
      }
      if (people.some((guest) => linked(guest) && guest.id && phones[guest.id].out)) wrong('исключённый на связи');
      const { screens } = now, nos = Object.values(screens).filter(({ out }) => !out).map(({ no }) => no);
      if (walls.some((wall) => linked(wall) && wall.id && (screens[wall.id] || { out: 'забыт' }).out)) wrong('отключённый экран на связи');
      if (new Set(nos).size !== nos.length || screens[main.id].out) wrong('у двух экранов один номер, или основной телевизор отключён');
      was = now;
    };

    const steps = {
      /** Кто-то новый просится по нынешнему коду или по прежнему. */
      async enter() {
        const guest = some(({ on }) => !on), old = codes.length && chance() < 0.3 ? one(codes) : '';
        if (!guest) return;
        const { shut } = room().room, why = await guest.join(old || room().room.code);
        if (why !== 'ok') return;
        if (old || shut || banned.has(guest.mark)) wrong('впустили по прежнему коду, при закрытом входе или забаненного');
        count('вошло');
        await guest.connect();
      },
      async back() {
        const guest = some(({ on, pass: own, code }) => !on && own && !refused.includes(code));
        if (guest) await guest.connect();
      },
      async cut() {
        const guest = some(({ on }) => on), silent = chance() < 0.4;
        if (!guest) return;
        const { line } = guest;
        await guest.cut(silent);
        // Весть о том, что прежнее соединение умерло, порой приходит, когда уже есть новое.
        if (silent) clock.after(random(40 * SECOND), () => (line.mute = false) || line.close(1006));
      },
      async leave() {
        const guest = some(({ on }) => on);
        if (guest) await guest.say({ t: 'leave' });
      },
      async table() {
        if (!tv.on) return;
        const { phones } = room(), list = people.filter(({ id }) => id && !phones[id].out && chance() < 0.9), whole = chance() < 0.6;
        if (whole) list.forEach(({ id }) => played.add(id));
        await seat(list, { state: one(['open', 'busy']), played: whole ? list : [] });
      },
      async order() {
        const from = chance() < 0.85 ? boss() : some(({ on }) => on), t = one(['give', 'kick', 'ban', 'unban', 'code', 'hide', 'shut', 'off']), target = one(t === 'off' ? walls.concat(tv) : people);
        if (!from) return;
        const more = { id: target.id, on: chance() < 0.4 }, order = { t, more, from, term: from.term, n: from.n + 1 };
        sent.push(order);
        await from.order(t, more);
      },
      /** Прежняя команда приходит ещё раз. */
      async echo() {
        const { from, t, more, term, n } = one(sent.concat({ from: {} }));
        if (from.on) await from.say(Object.assign({ t, term, n }, more));
      },
      async vote() {
        const from = some(({ on, id }) => on && id !== room().owner.id), to = chance() < 0.5 ? from : one(people);
        if (from) await vote(from, to);
      },
      async ballot() {
        const { vote: poll } = room(), from = poll && (poll.pair ? boss() : some(({ on, id }) => on && poll.voters.includes(id)));
        if (from) await ballot(from, chance() < 0.75, poll.id);
      },
      async press() {
        const from = some(({ on }) => on);
        tv.got = [];
        if (!from) return;
        await from.say({ t: 'msg', d: { n: 1 } });
        if (tv.last('msg') && (tv.last('msg').from !== from.id || room().phones[from.id].out)) wrong('нажатие пришло от чужого имени или от исключённого');
      },
      async drop() {
        const guest = some(({ on, id }) => !on && id);
        if (guest) await tv.say({ t: 'drop', id: guest.id });
      },
      async quiet() {
        const guest = some(({ on }) => on);
        if (guest) await guest.say({ t: 'quiet' });
      },
      async screen() {
        if (tv.on) await tv.cut(chance() < 0.4);
        else await tv.connect();
      },
      /** Другой телевизор входит по коду или возвращается. */
      async hang() {
        const wall = one(walls);
        if (wall.on) return;
        if (!wall.pass || refused.includes(wall.code)) {
          const { shut } = room().room;
          if ((await wall.join(room().room.code, { as: 'screen' })) !== 'ok') return;
          if (shut) wrong('вход закрыт, а экран впустили');
          count('экранов');
        }
        await wall.connect();
      },
      async unhang() {
        const wall = one(walls);
        if (wall.on && chance() < 0.3) await wall.say({ t: 'leave' });
        else if (wall.on) await wall.cut(chance() < 0.4);
        if (wall.code === 1000) wall.pass = '';
      },
      async picture() {
        const mark = `n:${random(1e9)}:0:1\n[]`, named = walls.filter(({ id }) => id && chance() < 0.7);
        if (!tv.on || !named.length) return;
        await tv.say(`pic ${named.map(({ id }) => id)}\n${mark}`);
        const got = walls.filter((wall) => wall.got.some(({ data }) => data === mark));
        if (got.some((wall) => !named.includes(wall)) || people.some((guest) => guest.got.some(({ data }) => data === mark))) wrong('картинка пришла не тому');
        if (tv.on && named.some((wall) => wall.on && linked(wall) && !got.includes(wall))) wrong('картинка не дошла до экрана, который на связи');
      },
      async crash() {
        count('аварий');
        cloud.crash();
      },
      /** Упадёт позже, посреди какого-то дела. */
      async fuse() {
        cloud.fuse(1 + random(3), one(['Room', 'Room', 'Door']));
      },
      async sleep() {
        cloud.sleep();
      },
      async ring() {
        await cloud.ring();
      },
      time: () => pass(one([300, 2 * SECOND, 11 * SECOND, 31 * SECOND, 61 * SECOND])),
      long: () => pass(one([5 * MINUTE, 11 * MINUTE])),
    };

    for (let i = 0; i < 100; i++) {
      step = one(BAG);
      if (!cloud.stored('Room').length) return wrong('комната пропала сама');
      const before = JSON.stringify(Object.keys(room().phones).filter((id) => room().phones[id].out === 'ban'));
      await steps[step]();
      await clock.settle();
      look();
      const { phones } = room(), bans = Object.keys(phones).filter((id) => phones[id].out === 'ban');
      if (JSON.stringify(bans) !== before) {
        banned.clear();
        people.forEach((guest) => people.some(({ mark: same, id }) => same === guest.mark && bans.includes(id)) && banned.add(guest.mark));
      }
    }

    // Все вернулись, сервер больше не падает.
    step = 'конец вечера';
    cloud.fuse(0);
    [tv, ...people].forEach((guest) => guest.line && guest.line.mute && (guest.on = false));
    for (let i = 0; i < 3; i++) {
      for (const guest of [tv, ...people]) if (!guest.on && guest.pass && !refused.includes(guest.code)) await guest.connect();
      await pass(20 * SECOND);
    }
    const here = people.filter(({ on }) => on);
    await seat(here);
    await pass(2 * MINUTE);
    look();
    const { owner, room: { code, shut, hidden }, vote: poll } = room(), doors = cloud.stored('Door'), { door } = doors[0].data;
    if (poll) wrong('голосование пережило свой срок');
    if (here.length && !here.some(({ id }) => id === owner.id)) wrong('все на месте, а владельца нет');
    world.agree([tv, ...here], 'случайный вечер');
    if (doors.length !== 1 || doors[0].name !== code || door.state !== 'open' || door.shut !== shut) wrong('дверь думает иначе, чем комната, или дверей две');
    if (tv.door.code !== code || tv.door.shut !== shut || tv.door.hidden !== hidden) wrong('на телевизоре не тот код');
    await tv.say({ t: 'end' });
    await pass(5 * SECOND);
    if (cloud.stored('Room').length || cloud.stored('Door').length) wrong('от закрытой комнаты что-то осталось');
    return undefined;
  });
}

const HABITS = {
  enter: 12, reload: 6, press: 24, cut: 6, dark: 3, light: 8, order: 9, vote: 12, ballot: 14, leave: 2, table: 4, finish: 9, screen: 3, crash: 2, fuse: 2, sleep: 2, ring: 2, time: 16,
  hang: 5, unhang: 2, swap: 4,
};
const SACK = Object.keys(HABITS).flatMap((name) => Array(HABITS[name]).fill(name));

/**
 * Такой же вечер, но телевизоры и телефоны настоящие, из js/party: обрывы, перезагрузки, исключения, голосования и замены
 * основного телевизора вперемешку с нажатиями. В конце, когда всё успокоилось, телевизоры, телефоны и сервер должны думать
 * одинаково, а каждое нажатие — дойти ровно один раз.
 */
export async function gathering(number, stats) {
  seed = Math.imul(number, 2246822519) >>> 0;
  const { random: real } = Math;
  Math.random = chance; // страницы ждут случайное время: пусть и оно повторяется
  await party([], async (world) => {
    const { cloud, browser, pass, phone, screen, second, record } = world, { dark } = browser;
    const count = (what) => (stats[what] = (stats[what] || 0) + 1);
    const wrong = (what) => fail(`вечер со страницами № ${number}, ${step}: ${what}`);
    const people = Array.from({ length: 2 + random(5) }, (_, i) => ({ name: `№ ${i + 1}`, mark: mark(), door: null, pad: null, key: null })), screens = [world.tv];
    let step = 'начало', open = true, last = 0;
    const some = (test) => one(people.filter(test).concat(null)) || people.find(test), live = ({ pad }) => Boolean(pad) && !pad.over;
    const boss = () => people.find((guest) => live(guest) && guest.pad.key && guest.pad.owner === guest.pad.key.id);

    /**
     * Телевизоры в квартире. leads — страница ведёт комнату сама: tv — она открыта, saved — что она помнит; иначе it — экран,
     * который повторяет другой, key — его ключ, а copy — запись о комнате, которую прислал основной.
     */
    const sets = [{ leads: true, tv: world.tv }, {}, {}], lit = ({ tv, it }) => Boolean(tv || it), ours = ({ key, saved }) => (key || (saved && saved.key) || {}).id;
    const lead = async (set, saved) => {
      Object.assign(set, { leads: true, it: null, key: null, saved, tv: (world.tv = await screen(saved)) });
      screens.push(set.tv);
      set.tv.room.seat(open, 8);
    };
    const mirror = async (set, key) => Object.assign(set, { leads: false, tv: null, saved: null, it: await second(key) });
    /** То же, что делает tv.js, когда у телевизора сменилась роль. */
    async function follow() {
      for (const set of sets) {
        if (set.tv && !set.tv.over) set.saved = JSON.parse(JSON.stringify(set.tv.room.save()));
        if (set.it) set.key = set.it.key || set.key;
        if (set.it && set.it.linked && set.it.main && !world.tv.over) set.copy = JSON.parse(JSON.stringify(world.tv.room.save()));
        if (set.it && set.it.over === 'main') {
          count('замен основного');
          await lead(set, Object.assign({}, set.copy || { removed: [], crew: [], banned: [], played: [], people: [] }, { key: set.key }));
        } else if (set.tv && set.tv.over === 'screen') await mirror(set, set.saved.key);
        else if (set.it && set.it.over) Object.assign(set, { it: null, key: null });
      }
    }
    /** Выключить телевизор: из розетки или кнопкой «Назад». */
    function unplug(set, politely) {
      if (set.tv) {
        if (politely) set.tv.room.leave();
        set.tv.room.close(false);
      } else {
        if (politely) set.it.link.leave();
        set.it.link.close();
        if (politely) set.key = null;
      }
      set.tv = set.it = null;
    }

    /** Открыть страницу: своим пропуском, а если его нет или он отозван — по коду, который в адресе. */
    async function visit(guest) {
      if (guest.pad) guest.pad.guest.close();
      guest.pad = Object.assign(await phone(guest.name, guest.key || Object.assign({ mark: guest.mark }, guest.door)), { sent: [], orders: 0 });
    }
    /** Кого убрали, у того пропуска больше нет. */
    function look() {
      people.forEach((guest) => {
        const { pad } = guest;
        if (!pad) return;
        guest.key = pad.over ? null : pad.key || guest.key;
        if (!pad.over) return;
        count(pad.over);
        pad.guest.close();
        guest.pad = null;
      });
      screens.forEach(({ acts }) => new Set(acts.map(([, n]) => n)).size !== acts.length && wrong('одно нажатие сработало дважды'));
      const { main } = record(), lost = sets.find((set) => set.leads && set.tv && set.tv.over && !(set.tv.over === 'screen' && ours(set) !== main.id));
      if (lost) wrong(`телевизор потерял комнату: ${lost.tv.over}`);
      if (sets.filter((set) => set.leads && set.tv && set.tv.linked && !set.tv.over).length > 1) wrong('комнату ведут два телевизора');
    }

    const steps = {
      async enter() {
        const guest = some((it) => !it.pad), { code, ticket } = world.tv.room.door || {};
        if (!guest || !(guest.key || code)) return;
        guest.door = { code, ticket }; // навели камеру на экран
        await visit(guest);
      },
      async reload() {
        const guest = some(live);
        if (guest) await visit(guest);
      },
      press() {
        const guest = some(live);
        if (!guest) return;
        guest.pad.sent.push(++last);
        guest.pad.guest.act({ n: last });
        count('нажатий');
      },
      async cut() {
        const guest = some(({ key }) => key), { pass: own } = chance() < 0.25 || !guest ? world.tv.room.save().key : guest.key;
        if (own) await browser.cut(own, chance() < 0.5);
      },
      async dark() {
        const guest = some(({ key }) => key), { pass: own } = chance() < 0.25 || !guest ? world.tv.room.save().key : guest.key;
        if (!own) return;
        dark.add(own);
        if (chance() < 0.5) await browser.cut(own);
      },
      async light() {
        dark.clear();
        if (chance() < 0.5) await browser.wake();
      },
      order() {
        const guest = boss(), other = one(people), t = one(['give', 'kick', 'ban', 'unban', 'code', 'hide', 'shut']);
        if (!guest) return;
        const known = Object.keys(record().phones);
        guest.pad.orders++;
        guest.pad.guest.order(t, { id: other.pad && other.pad.key ? other.pad.key.id : one(known), on: chance() < 0.3 });
        count('команд');
      },
      async vote() {
        const guest = some(live), other = some(live);
        if (!guest || !other.pad.key) return;
        const { vote: before } = record();
        guest.pad.guest.propose(other.pad.key.id);
        await pass(0);
        if (!before && record().vote) count('голосований');
      },
      ballot() {
        const guest = some((it) => live(it) && it.pad.vote && it.pad.vote.can);
        if (!guest) return;
        guest.pad.guest.ballot(guest.pad.vote.vote, chance() < 0.7);
        count('голосов');
      },
      leave() {
        const guest = some(live);
        if (!guest) return;
        guest.pad.guest.leave();
        guest.pad.guest.close();
        guest.pad = null;
      },
      table() {
        open = !open;
        world.tv.room.seat(open, 8);
      },
      finish: () => void world.tv.room.finish(),
      async screen() {
        const set = sets.find(({ leads, tv, saved }) => leads && (tv || saved) && (tv ? tv.room.save() : saved).key.pass);
        if (!set) return;
        const saved = set.tv ? set.tv.room.save() : set.saved;
        if (set.tv) unplug(set);
        await lead(set, saved);
        count('перезагрузок телевизора');
      },
      /** Повесить ещё один телевизор: по коду с экрана основного, или он возвращается сам. */
      async hang() {
        const set = one(sets.filter((it) => !lit(it) && !it.leads).concat(null)), { code } = (sets.some(({ tv }) => tv) && world.tv.room.door) || {};
        if (!set || !(set.key || code)) return;
        await mirror(set, set.key);
        count('экранов');
      },
      unhang() {
        const set = one(sets.filter(({ it }) => it).concat(null));
        if (set) unplug(set, chance() < 0.3);
      },
      /** Основной телевизор пропал, владелец подождал сколько нужно — или не стал — и продолжает на другом. */
      async swap() {
        const main = sets.find(({ tv }) => tv), next = one(sets.filter(({ it, key }) => it && key).concat(null));
        if (!main || !next) return;
        const how = random(3), { key } = main.tv.room.save();
        if (how) unplug(main, how > 1);
        else {
          dark.add(key.pass); // сети у него нет, а страница открыта
          await browser.cut(key.pass);
        }
        await pass(one([1, 9, 17, 25]) * SECOND);
        await follow();
        const guest = boss();
        if (!guest) return;
        guest.pad.orders++;
        guest.pad.guest.order('main', { id: next.key ? next.key.id : 's000000000' });
        await pass(400);
      },
      crash: () => void (count('аварий'), cloud.crash()),
      fuse: () => cloud.fuse(1 + random(3), one(['Room', 'Room', 'Door'])),
      sleep: () => cloud.sleep(),
      ring: () => cloud.ring(),
      time: () => pass(one([100, 700, 2 * SECOND, 6 * SECOND, 13 * SECOND, 40 * SECOND, 70 * SECOND])),
    };

    for (let i = 0; i < 90 && !process.exitCode; i++) {
      step = one(SACK);
      await steps[step]();
      await pass(chance() < 0.5 ? 0 : 60);
      look();
      await follow();
    }

    // Всё наладилось: сеть есть, сервер не падает, вход открыт, а все телевизоры включили.
    step = 'конец вечера';
    cloud.fuse(0);
    dark.clear();
    open = true;
    for (let i = 0; i < 4; i++) {
      for (const set of sets) {
        if (!lit(set) && set.leads) await lead(set, set.saved);
        else if (!lit(set) && set.key) await mirror(set, set.key);
      }
      await pass(MINUTE);
      look();
      await follow();
    }
    world.tv = sets.find(({ tv }) => tv).tv;
    world.tv.room.seat(true, 8);
    // Экран выключили, когда у него не было сети: сервер об этом не знает. Кто не подтверждает картинку, того основной отключает сам, см. screens.js.
    world.tv.screens.forEach(({ id, on }) => on && !sets.some(({ it }) => it && it.key && it.key.id === id) && world.tv.room.drop(id));
    await pass(2 * MINUTE);
    look();
    await pass(SECOND);
    const extra = sets.filter(({ it }) => it && it.key), nos = (list) => list.map(({ id, on }) => `${id}${on ? '' : '−'}`).sort().join(), hung = nos(extra.map(({ it }) => ({ id: it.key.id, on: true })));
    if (sets.filter(({ tv }) => tv).length !== 1 || ours(sets.find(({ tv }) => tv)) !== record().main.id) wrong('основной телевизор не тот, что на сервере, или их двое');
    if (extra.some(({ it }) => it.over || !it.linked || !it.main)) wrong('всё наладилось, а какой-то экран не на связи');
    if (sets.some(({ it }) => it && !it.key && !record().room.shut && !['closed', 'slow'].includes(it.waits.slice(-1)[0]))) wrong('вход открыт, а экран всё ещё снаружи');
    // Экран выключили кнопкой «Назад», а сервер в это время лежал: такой так и останется в списке «не в сети».
    if (nos(world.tv.screens.filter(({ on }) => on)) !== hung) wrong(`экраны ${hung}, а основной думает — ${nos(world.tv.screens)}`);
    if (boss() && nos(boss().pad.guest.screens) !== nos(world.tv.screens)) wrong('владелец и основной телевизор знают разные экраны');
    if (people.some((guest) => live(guest) && guest.pad.guest.orphan)) wrong('основной телевизор на месте, а кто-то его ещё хоронит');
    const { tv } = world, { owner, room: { code, hidden, shut }, vote: poll } = record(), here = people.filter(live), done = new Set(screens.flatMap(({ acts }) => acts.map(([, n]) => n)));
    const seated = tv.room.people.filter(({ on }) => on).map(({ id }) => id).sort().join(), waits = here.filter(({ pad }) => !pad.key);
    if (seated !== here.filter(({ pad }) => pad.key).map(({ pad }) => pad.key.id).sort().join()) wrong(`за столом ${seated}, а страниц открыто ${here.map(({ pad }) => (pad.key ? pad.key.id : pad.waits.slice(-1)))}`);
    if (waits.some(({ pad }) => !shut && !['closed', 'slow'].includes(pad.waits.slice(-1)[0]))) wrong(`вход открыт, а кто-то всё ещё снаружи: ${waits.map(({ name, pad }) => `${name} ${pad.waits.join() || 'не ответили'}`)}`);
    if (poll || (tv.vote && !tv.vote.end)) wrong('голосование пережило свой срок, или телевизор о нём ещё пишет');
    if (tv.room.host !== owner.id || tv.room.door.code !== code || tv.room.door.hidden !== hidden || tv.room.door.shut !== shut) wrong('телевизор и сервер думают о владельце или о коде разное');
    here.filter(({ pad }) => pad.key).forEach(({ name, pad }) => {
      const { guest, sent, orders, replies, quiet, linked, state } = pad, leads = pad.key.id === owner.id;
      if (!linked || quiet || !state) wrong(`${name}: всё наладилось, а связи нет`);
      if (pad.owner !== owner.id) wrong(`${name} считает владельцем не того`);
      if (Boolean(guest.door) !== leads || (leads && guest.door.code !== code)) wrong(`${name}: код знает не только владелец, или он не тот`);
      if (pad.vote && !pad.vote.end) wrong(`${name}: голосования нет, а телефон о нём ещё спрашивает`);
      if (guest.waiting || sent.some((n) => !done.has(n))) wrong(`${name}: нажатие не дошло`);
      if (orders !== replies.filter((one) => !/^(vote|ballot) /.test(one)).length) wrong(`${name}: команд ${orders}, а ответов ${replies.length}: ${replies}`);
    });
    count('вечеров');
    return undefined;
  });
  Math.random = real;
}

/** evenings — сколько случайных вечеров, from — номер первого. */
export async function checkRelay(evenings = 150, from = 1 + Math.floor(Math.random() * 1e6)) {
  let crashes = 0;
  for (const name of Object.keys(cases)) {
    const failed = process.exitCode;
    process.exitCode = 0;
    try {
      crashes += Number(await cases[name]()) || 0;
    } catch (error) {
      fail(`случай сломался: ${error.stack}`);
    }
    if (process.exitCode) console.error(`  в случае «${name}»`);
    process.exitCode = process.exitCode || failed;
  }
  const stats = {};
  const list = (all) => Object.keys(all).map((what) => `${what} ${all[what]}`).join(', '), pages = {};
  for (let i = 0; i < evenings && !process.exitCode; i++) await evening(from + i, stats);
  for (let i = 0; i < evenings / 2 && !process.exitCode; i++) await hall(from + i, stats);
  for (let i = 0; i < evenings / 3 && !process.exitCode; i++) await gathering(from + i, pages); // они дольше
  console.log(`Комнаты: ${Object.keys(cases).length} случаев, аварий на каждом шаге ${crashes}; случайных вечеров ${evenings}: ${list(stats)}; со страницами — ${list(pages)}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  await checkRelay(...process.argv.slice(2).map(Number));
  process.exit();
}
