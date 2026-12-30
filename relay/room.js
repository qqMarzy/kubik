// Комната: кто в ней, у кого какие права и кому переслать записку. Во что играют, она не знает и в сами записки не
// смотрит, поэтому новые игры её не касаются.
//
// Телефону и телевизору комната не верит: номер, роль и права берёт только из своих записей. Записи переживают всё — сон,
// обновление, аварию, а в оперативной памяти лежат лишь счётчики частоты. Поэтому правила такие:
//   — сначала запись, потом ответ: о том, чего нет в хранилище, никто не должен узнать;
//   — одно решение — одна запись: новый владелец, номер смены и конец голосования ложатся вместе;
//   — никаких таймеров: все сроки считает один будильник, и он сверяется с записями, потому что мог зазвонить дважды.
//
// Cloudflare здесь не упомянут: всё, что снаружи, даёт box. Настоящий собирает worker.js, понарошечный —
// tools/check-relay.mjs, а захочется другого провайдера — подойдёт обычный сервер.

import { LENGTH, SIGNS, VERSION } from '../js/party/code.js';

const SECOND = 1000, MINUTE = 60 * SECOND, HOUR = 60 * MINUTE;

// Сроки. Почему они такие — в спецификации, раздел 4.
const WAIT = MINUTE; // столько права ждут пропавшего владельца, а вдвоём столько же ждём ответа на просьбу
const POLL = 30 * SECOND; // столько идёт голосование…
const PAUSE = 30 * SECOND; // …и столько после его конца новое не начать
const AGAIN = 10 * MINUTE; // тому, чьё предложение не прошло
const SAFE = 5 * MINUTE; // столько не трогаем того, кого выбрали голосованием
const HELLO = 5 * SECOND; // за столько соединение должно представиться
const MUTE = 11 * SECOND; // столько молчит — связи с ним нет
const SWAP = 15 * SECOND; // столько ждём основной телевизор, прежде чем отдать его место: вдруг его просто перезагружают
const EMPTY = 10 * MINUTE; // телевизор пропал, а в комнату никто не вошёл
const LEFT = 3.5 * HOUR; // телевизор пропал: чуть дольше, чем он сам помнит партию
const DAY = 24 * HOUR; // старше комната живёт, только пока в ней кто-то есть
const FRESH = 10 * MINUTE; // за столько в комнату входит не больше NEW новых
const LATER = 2 * SECOND; // дверь не ответила — пробуем снова

// Пределы. Сколько телевизоров, скажет тот, кто поставил сервер, см. SCREENS в wrangler.jsonc.
const PHONES = 16; // телефонов на связи
const NEW = 30;
const GUESTS = 24; // соединений, которые ещё не представились
const BANS = 100;
const RECORDS = 300; // столько телефонов помним…
const PANES = 40; // …и столько экранов
const ORDERS = 20; // команд владельца в минуту
const FLOWS = { // записок в секунду
  phone: { rate: 20, burst: 40, size: 8 * 1024 },
  main: { rate: 40, burst: 80, size: 64 * 1024 },
  screen: { rate: 2, burst: 10, size: 1024 }, // экран только подтверждает, что показал
};
const LOST = 100; // столько лишних записок за 10 секунд — и полминуты без связи
const GROUND = 30 * SECOND;

const bytes = (n) => crypto.getRandomValues(new Uint8Array(n));

/** Случайное слово из знаков signs. Байты, из-за которых одни знаки выпадали бы чаще других, пропускаем. */
export function word(signs, length) {
  const fair = 256 - (256 % signs.length);
  let out = '';
  while (out.length < length) for (const byte of bytes(length * 2)) if (byte < fair && out.length < length) out += signs[byte % signs.length];
  return out;
}

const LETTERS = '0123456789abcdefghijklmnopqrstuvwxyz';
export const newCode = () => word(SIGNS, LENGTH);
/** Тайная строка из n байт: только буквы, цифры, «-» и «_». */
export const secret = (n) => btoa(String.fromCharCode(...bytes(n))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');

const isText = (value, most) => typeof value === 'string' && value.length > 0 && value.length <= most;
const isList = (value) => Array.isArray(value) && value.length <= 64 && value.every((one) => isText(one, 24));

/**
 * address — адрес комнаты;
 * store   — хранилище: get(имя), put({ имя: значение, … }) одной записью, wipe();
 * now()   — который час, мс; wake(время) — завести будильник, 0 — он не нужен;
 * lines() — соединения: { who, send(текст), close(код), heard() }. who — пометка, она переживает сон: у нового соединения
 *           { key, since }, у знакомого ещё { role, id }, у закрытого нами { gone: true }; heard() — когда платформа сама
 *           ответила ему на ping;
 * doors   — двери, см. door.js: claim, tell и drop(код, что сказать) → обещание;
 * digest(текст) — обещание отпечатка: сами пропуска и метки не храним;
 * tvs     — сколько телевизоров на связи, вместе с основным.
 */
export function createRoom({ address, store, now, wake, lines, doors, digest, tvs = 8 }) {
  let S = null; // записи комнаты; null — такой комнаты нет
  let working = false; // занимаем новую дверь: команды владельца пока ждут
  let waiting = []; // эти команды: [соединение, команда]
  let telling = false; // говорим двери, впускают ли сейчас
  let untold = 0; // не дозвались: во сколько попробовать снова
  let said = ''; // что дверь знает о комнате
  let retry = 0; // то же, когда занимаем или освобождаем дверь
  let alarm = -1; // на когда заведён будильник; −1 — после сна не помним
  let rang = 0; // когда он звонил
  let orders = []; // когда владелец командовал
  const traffic = {}; // ключ соединения → сколько записок ему ещё можно и когда мы его слышали
  const grounded = {}; // номер телефона → до какого времени его не пускаем: слишком много писал

  const NAMES = ['room', 'owner', 'main', 'vote', 'rest', 'phones', 'screens'];
  /** Записать всё названное разом. */
  const keep = (...names) => store.put(Object.assign({}, ...names.map((name) => ({ [name]: S[name] }))));

  if (store.get('room')) {
    S = {};
    NAMES.forEach((name) => (S[name] = store.get(name)));
    // Проснулись без телевизора, а в записях он на связи: была авария. Все отсчёты начинаются с этой минуты.
    if (!S.room.left && !lines().some(({ who }) => who.role === 'main')) {
      S.main.left = S.room.left = now();
      S.owner.until = 0;
      keep('main', 'room', 'owner');
    }
  }

  // ---------- Соединения ----------

  const live = () => lines().filter(({ who }) => !who.gone);
  const lineOf = (id) => (id ? live().find(({ who }) => who.id === id) : undefined);
  const tv = () => lineOf(S.main.id);
  const phones = () => live().filter(({ who }) => who.role === 'phone');
  const panes = () => live().filter(({ who }) => who.role === 'screen');
  const say = (line, note) => line && line.send(JSON.stringify(note));
  /** Собрать чужую записку; '' — не вышло: в ней тысячи скобок в скобках. */
  function pack(note) {
    try {
      return JSON.stringify(note);
    } catch (error) {
      return '';
    }
  }
  /** Одно и то же всем, кого впустили. */
  function sayAll(note) {
    const text = JSON.stringify(note);
    live().forEach((line) => line.who.id && line.send(text));
  }

  /**
   * Закрыть соединение. Причину говорим ещё и запиской: о самом закрытии страница порой узнаёт лишь через десять секунд,
   * так на Cloudflare бывает. Весть об этом придёт и нам, но комнате до неё уже нет дела.
   */
  function drop(line, code) {
    delete traffic[line.who.key];
    line.who = { gone: true };
    say(line, { t: 'bye', code });
    line.close(code);
  }

  /** Когда соединение в последний раз подавало голос. */
  function heard(line) {
    const flow = traffic[line.who.key];
    return Math.max(line.who.since, flow ? flow.at : 0, line.heard() || 0);
  }

  /** Не слишком ли часто. Лишнее выбрасываем, а кто не унимается, того отключаем. */
  function flows(line) {
    const { role, id, key } = line.who, { rate, burst } = FLOWS[role], time = now();
    const flow = (traffic[key] = traffic[key] || { left: burst, at: time, lost: 0, from: time });
    flow.left = Math.min(burst, flow.left + ((time - flow.at) / SECOND) * rate);
    flow.at = time;
    if (flow.left >= 1) {
      flow.left--;
      return true;
    }
    if (time - flow.from > 10 * SECOND) Object.assign(flow, { from: time, lost: 0 });
    if (++flow.lost > LOST) {
      grounded[id] = time + GROUND;
      drop(line, 4429);
      lost(role, id);
    }
    return false;
  }

  // ---------- Кто здесь ----------

  const known = (id) => (typeof id === 'string' && Object.prototype.hasOwnProperty.call(S.phones, id) ? S.phones[id] : null);
  /** Дополнительные экраны: все, кроме основного и тех, кого владелец отключил. */
  const extras = () => Object.keys(S.screens).filter((id) => id !== S.main.id && !S.screens[id].out);
  /** На месте — на связи и за столом. */
  const here = (id) => Boolean(lineOf(id)) && S.room.seats.includes(id);
  /** Следующий владелец — кто дольше всех за столом из тех, кто на месте. Кто уже владел, встаёт в конец очереди. */
  function heir(but = '') {
    const list = S.room.seats.filter((id) => id !== but && here(id)).sort((a, b) => S.phones[a].sat - S.phones[b].sat || S.phones[a].born - S.phones[b].born);
    const led = (mark) => Object.keys(S.phones).some((id) => S.phones[id].mark === mark && S.phones[id].led);
    return list.find((id) => !led(S.phones[id].mark)) || list[0] || '';
  }

  /** Что знает об экранах и владельце тот, кто только что подключился. */
  const about = () => ({ owner: S.owner.id, term: S.owner.term, wait: patience(), main: S.main.id, on: Boolean(tv()), swap: swap() });
  /** Через сколько секунд пропавший основной телевизор можно будет заменить; 0 — уже можно, или он на связи. */
  const swap = () => (tv() ? 0 : Math.max(0, Math.ceil((S.main.left + SWAP - now()) / SECOND)));
  /** Сколько секунд ещё ждём пропавшего владельца; 0 — не ждём. */
  const patience = () => (S.owner.until ? Math.max(1, Math.ceil((S.owner.until - now()) / SECOND)) : 0);
  const door = () => ({ t: 'door', code: S.room.code, ticket: S.room.ticket, hidden: S.room.hidden, shut: S.room.shut });
  const sayOwner = (why) => sayAll({ t: 'owner', id: S.owner.id, term: S.owner.term, why, wait: patience() });
  const sayMain = () => sayAll({ t: 'main', id: S.main.id, term: S.main.term, on: Boolean(tv()), swap: swap() });
  /** Код видят телевизор и владелец. Скрыт ли он, знает и телевизор: тогда он его не покажет. */
  function sayDoor() {
    say(tv(), door());
    say(lineOf(S.owner.id), door());
  }
  const screen = (id) => ({ t: 'screen', id, no: S.screens[id].no, on: Boolean(lineOf(id)) });
  /** Что знает только владелец: код и какие есть экраны. */
  function initiate(line) {
    say(line, door());
    extras().forEach((id) => say(line, screen(id)));
  }

  // ---------- Владелец ----------

  /** Права переходят к id; '' — владеть некому. Всё — одной записью. */
  function appoint(id, why) {
    const { vote, rest } = S, time = now();
    S.owner = { id, term: S.owner.term + 1, until: 0, n: 0 };
    if (id) S.phones[id].led = true;
    if (vote) {
      S.vote = null;
      rest.room = time + PAUSE;
      if (why === 'vote') rest.safe = time + SAFE;
    }
    keep('owner', 'phones', 'vote', 'rest');
    orders = [];
    if (vote) sayAll({ t: 'vote', vote: vote.id, end: why === 'vote' ? 'won' : 'off' });
    sayOwner(why);
    initiate(lineOf(id));
  }

  /** Всё ли в порядке с владельцем: зовём после каждой перемены. */
  function check() {
    tally();
    const { owner } = S;
    if (!owner.id) {
      const first = heir();
      if (first) appoint(first, 'first');
      return;
    }
    // Отсчёт идёт, только пока права есть кому передать: пропали все — у владельца будет минута, когда вернётся первый. Пропал и
    // основной телевизор — отсчёт нужен, если есть другой экран: решать, на нём ли продолжать, будет уже новый владелец.
    const present = here(owner.id), next = present || !(tv() || panes().length) ? '' : heir(owner.id);
    if (next && owner.until && now() >= owner.until) {
      appoint(next, 'lost');
      return;
    }
    if (Boolean(next) === Boolean(owner.until)) return;
    owner.until = next ? now() + WAIT : 0;
    keep('owner');
    sayOwner(next ? 'wait' : present ? 'back' : 'hold');
  }

  // ---------- Голосование ----------

  /** Как идёт голосование. Кто как голосовал, не говорим никому, а можно ли голосовать — каждому своё. */
  const voteFor = (id) => {
    const { vote, owner } = S, asked = vote.pair ? owner.id === id : vote.voters.includes(id) && !vote.yes.concat(vote.no).includes(id);
    return { t: 'vote', vote: vote.id, id: vote.to, by: vote.by, pair: vote.pair, yes: vote.yes.length, need: vote.need, left: Math.max(0, Math.ceil((vote.until - now()) / SECOND)), can: asked };
  };
  const sayVote = () => live().forEach((line) => (line.who.role === 'main' || S.room.seats.includes(line.who.id)) && say(line, voteFor(line.who.id)));

  /** Голосование закончено, а владелец прежний. */
  function dismiss(end, blame = '') {
    const { vote, rest } = S, time = now();
    S.vote = null;
    rest.room = time + PAUSE;
    if (blame) rest.by[blame] = time + AGAIN;
    keep('vote', 'rest');
    sayAll({ t: 'vote', vote: vote.id, end });
  }

  /** Не пора ли подвести итог. Вдвоём права переходят, если владелец промолчал весь срок. */
  function tally() {
    const { vote } = S;
    if (!vote) return;
    const over = now() >= vote.until, won = vote.pair ? over : vote.yes.length >= vote.need;
    if (won && here(vote.to)) appoint(vote.to, 'vote');
    else if (over || (!vote.pair && vote.no.length > vote.voters.length - vote.need)) dismiss('lost', vote.by);
  }

  /** Телефон from предлагает владельцем to. Вернёт, почему нельзя. */
  function propose(from, { term, id: to }) {
    const { owner, rest, phones: all } = S, time = now();
    if (!owner.id || term !== owner.term) return { why: 'owner' }; // пока записка шла, владелец сменился
    if (S.vote) return { why: 'vote' };
    if (from === owner.id || to === owner.id) return { why: 'self' };
    if (!known(to) || all[to].out) return { why: 'gone' };
    if (!all[from].played || !all[to].played) return { why: 'early' };
    if (!here(owner.id) || !here(from) || !here(to)) return { why: 'away' };
    const until = Math.max(rest.room, rest.safe, rest.by[from] || 0);
    if (time < until) return { why: 'rest', wait: Math.ceil((until - time) / SECOND) };
    const voters = S.room.seats.filter((one) => one !== owner.id && here(one) && all[one].played), pair = voters.length === 1;
    S.vote = {
      id: `v${word(LETTERS, 7)}`, term: owner.term, by: from, to, pair, voters,
      need: Math.floor(voters.length / 2) + 1, yes: [from], no: [], until: time + (pair ? WAIT : POLL),
    };
    keep('vote');
    sayVote();
    return {};
  }

  /** Голос. Чей он, видно по соединению, а что написано внутри, не читаем. */
  function ballot(from, { vote: number, yes }) {
    const { vote, owner } = S;
    if (!vote || vote.id !== number) return { why: 'gone' };
    if (vote.pair) {
      if (from !== owner.id) return { why: 'gone' };
      if (!yes) dismiss('kept', vote.by);
      else if (here(vote.to)) appoint(vote.to, 'given');
      else return { why: 'away' };
      return {};
    }
    if (!vote.voters.includes(from) || vote.yes.concat(vote.no).includes(from)) return { why: 'gone' };
    (yes ? vote.yes : vote.no).push(from);
    keep('vote');
    tally();
    if (S.vote) sayVote();
    return {};
  }

  // ---------- Команды владельца ----------

  /** Отозвать пропуска: с этой секунды ни нажатия, ни сами пропуска не действуют. how — 'kick' или 'ban'. */
  function revoke(ids, how) {
    const { room, vote, rest } = S;
    ids.forEach((id) => (S.phones[id].out = how));
    room.seats = room.seats.filter((id) => !ids.includes(id));
    const gone = vote && vote.pair && ids.includes(vote.by);
    if (gone) {
      S.vote = null; // просил тот, кого убрали
      rest.room = now() + PAUSE;
    }
    keep('phones', 'room', 'vote', 'rest', 'owner');
    if (gone) sayAll({ t: 'vote', vote: vote.id, end: 'off' });
    ids.forEach((id) => {
      const line = lineOf(id);
      if (line) drop(line, how === 'ban' ? 4423 : 4403);
      tellPad(id, { on: false, out: how });
    });
  }

  /** Телефон появился, пропал или его убрали: об этом знает телевизор, а о двух последних вещах — ещё и владелец. */
  function tellPad(id, { on, out = '', was = '' }) {
    const note = Object.assign({ t: 'pad', id, on }, out && { out }, was && { was });
    say(tv(), note);
    if ((out || was) && id !== S.owner.id) say(lineOf(S.owner.id), note);
  }

  /** Экран появился или пропал. Видят это основной телевизор и владелец: чужой экран не должен остаться незамеченным. */
  function tellScreen(note) {
    say(tv(), note);
    say(lineOf(S.owner.id), note);
  }

  /** Экрана в комнате больше нет. Ушёл сам — забываем его, отключил владелец — помним, чтобы не пустить с тем же пропуском. */
  function part(id, out) {
    const note = Object.assign(screen(id), { on: false, out });
    if (out === 'left') delete S.screens[id];
    else S.screens[id].out = out;
    keep('screens', 'owner');
    tellScreen(note);
  }

  const ORDER = {
    give({ id }) {
      if (id === S.owner.id) return 'self';
      if (!known(id) || !here(id)) return 'away';
      return () => appoint(id, 'given');
    },
    kick: (order) => remove(order, 'kick'),
    ban: (order) => remove(order, 'ban'),
    unban({ id }) {
      if (!known(id) || S.phones[id].out !== 'ban') return 'gone';
      const { mark } = S.phones[id], ids = Object.keys(S.phones).filter((one) => S.phones[one].mark === mark && S.phones[one].out === 'ban');
      // Прежний пропуск не оживает: войти можно только заново, по коду.
      return () => {
        ids.forEach((one) => (S.phones[one].out = 'kick'));
        keep('phones', 'owner');
        ids.forEach((one) => say(tv(), { t: 'pad', id: one, on: false, out: 'kick' }));
      };
    },
    hide: ({ on }) => () => {
      S.room.hidden = Boolean(on);
      keep('room', 'owner');
      sayDoor();
    },
    shut: ({ on }) => () => {
      S.room.shut = Boolean(on);
      keep('room', 'owner');
      sayDoor();
      tellDoor();
    },
    /** Этот экран теперь основной. Никогда не само: на какой из них все смотрят, знает только человек. */
    main({ id }) {
      if (tv() || now() - S.main.left < SWAP) return 'alive';
      const line = lineOf(id), { id: was, term } = S.main;
      if (!line || !extras().includes(id)) return 'away';
      return () => {
        S.main = { id, term: term + 1, left: now() };
        S.room.left = now();
        keep('main', 'room', 'owner');
        const boss = lineOf(S.owner.id);
        say(boss, { t: 'screen', id, no: S.screens[id].no, on: false, out: 'main' });
        say(boss, screen(was));
        drop(line, 4412); // роль у соединения одна на всю жизнь: пусть подключится ещё раз, уже основным
        sayMain();
      };
    },
    off({ id }) {
      if (id === S.main.id) return 'main';
      if (!extras().includes(id)) return 'gone';
      return () => {
        const line = lineOf(id);
        part(id, 'off');
        if (line) drop(line, 4403);
      };
    },
    // Сначала записываем, какую дверь займём: упадём посреди дела — будет видно, что доделать.
    code: () => () => {
      if (!S.room.next) S.room.next = newCode();
      keep('room', 'owner');
      move();
    },
  };

  function remove({ id }, how) {
    const { vote, owner, phones: all } = S;
    if (id === owner.id) return 'self';
    if (vote && !vote.pair) return 'vote'; // иначе владелец убрал бы тех, кто против него
    if (!known(id) || all[id].out) return 'gone';
    // Забанен браузер, а не игрок: другие его вкладки уходят вместе с ним.
    const ids = how === 'kick' ? [id] : Object.keys(all).filter((one) => all[one].mark === all[id].mark && !all[one].out && one !== owner.id);
    if (how === 'ban' && Object.keys(all).filter((one) => all[one].out === 'ban').length + ids.length > BANS) return 'many';
    return () => {
      revoke(ids, how);
      check();
    };
  }

  /** Команду слушаем только от нынешнего владельца, который знает номер смены, и каждую — один раз. */
  function obey(line, order) {
    const { t, term, n } = order, { id } = line.who, { owner } = S, time = now();
    const reply = (why) => say(line, Object.assign({ t: 're', n }, why && { why }));
    if (id !== owner.id || term !== owner.term || !Number.isInteger(n)) return reply('owner');
    if (n <= owner.n) return reply(); // повтор: она уже выполнена
    if (working) return waiting.push([line, order]);
    orders = orders.filter((one) => time - one < MINUTE);
    if (orders.length >= ORDERS) return reply('slow');
    orders.push(time);
    const run = ORDER[t](order);
    if (typeof run === 'string') return reply(run);
    owner.n = n; // запишется вместе с самим делом
    run();
    return reply();
  }

  // ---------- Двери ----------

  /** Сказать двери, впускают ли сейчас. По одному разу за раз, чтобы свежее не пришло раньше прежнего. */
  async function tellDoor() {
    const { code, state, shut } = S.room, news = [code, state, shut].join();
    if (telling) return;
    untold = 0;
    if (!code || news === said) return;
    telling = true;
    try {
      await doors.tell(code, { room: address, state, shut });
      said = news;
    } catch (error) {
      said = ''; // могла и записать, а ответить не успела
      untold = now() + LATER;
    }
    telling = false;
    if (!S || S.room.closed) return;
    if (!untold) tellDoor(); // пока говорили, могло измениться
    plan();
  }

  /** Стереть прежнюю дверь. */
  async function sweep() {
    const { room } = S;
    if (!room.old) return;
    await doors.drop(room.old, { room: address });
    room.old = '';
    if (S && S.room === room) keep('room');
  }

  /**
   * Переехать к новой двери: занять её, записать новый код, показать его, стереть прежнюю. Прежний код не впускает с той
   * секунды, как записан новый, хотя дверь его ещё цела: комната сверяет, та ли это дверь.
   */
  async function move() {
    const { room } = S;
    if (working || room.closed) return;
    working = true;
    try {
      await sweep(); // долг с прошлого раза
      for (let tries = 5; room.next; tries--) {
        const ticket = secret(16), seal = await digest(ticket), { next, state, shut } = room;
        const { ok } = await doors.claim(next, { room: address, ticket: seal, state, shut });
        if (room.closed) {
          if (ok) await doors.drop(next, { room: address }); // комнату закрыли, пока мы ждали
          break;
        }
        if (ok) Object.assign(room, { old: room.code, code: next, next: '', ticket });
        else room.next = tries > 1 ? newCode() : '';
        keep('room');
        if (ok) {
          said = [next, state, shut].join();
          sayDoor();
          tellDoor(); // пока ждали, могла начаться партия
          await sweep();
        }
      }
      retry = 0;
    } catch (error) {
      retry = now() + LATER; // дверь не ответила. Что делать дальше, записано
    }
    working = false;
    if (!S || S.room !== room || room.closed) return;
    const orders = waiting;
    waiting = [];
    orders.forEach(([line, order]) => !line.who.gone && obey(line, order));
    check();
    plan();
  }

  // ---------- Телевизор ----------

  /** Что говорит телевизор о столе: кто за ним, идёт ли партия и кто уже доиграл здесь хотя бы одну. */
  function setTable({ state, seats, played }) {
    const { room, phones: all } = S;
    const sit = seats.filter((id, i) => known(id) && !all[id].out && seats.indexOf(id) === i).slice(0, PHONES);
    const fresh = sit.filter((id) => !all[id].sat), whole = (played || []).filter((id) => known(id) && !all[id].out && !all[id].played);
    const turned = room.state !== state;
    if (!turned && !fresh.length && !whole.length && sit.join() === room.seats.join()) return;
    fresh.forEach((id, i) => (all[id].sat = now() + i / 100)); // сели разом — первым считается тот, кто в списке раньше
    whole.forEach((id) => (all[id].played = true));
    Object.assign(room, { state, seats: sit });
    keep('room', ...(fresh.length || whole.length ? ['phones'] : []));
    if (turned) tellDoor();
    check();
  }

  /** Комнаты больше нет: стираем о ней всё. Упадём на полдороге — пометка скажет, что доделать. */
  async function end() {
    const { room } = S;
    if (!room.closed) {
      room.closed = true;
      keep('room');
    }
    live().forEach((line) => drop(line, 4410));
    try {
      await Promise.all([room.code, room.next, room.old].filter(Boolean).map((code) => doors.drop(code, { room: address })));
    } catch (error) {
      wake((alarm = now() + LATER));
      return;
    }
    S = null;
    await store.wipe();
    wake((alarm = 0));
  }

  // ---------- Записки ----------

  const FROM_TV = {
    msg({ to, d }) {
      const text = isList(to) && d && pack({ t: 'msg', d });
      if (!text) return false;
      phones().forEach((line) => to.includes(line.who.id) && line.send(text));
      return true;
    },
    /** Кусок картинки. Кому он, сказано в первой строке, а что дальше, комната не смотрит. */
    pic({ data }) {
      const end = data.indexOf('\n'), to = end > 0 && end < 200 ? data.slice(4, end).split(',') : [], text = data.slice(end + 1);
      if (!to.length || !text) return false;
      panes().forEach((line) => to.includes(line.who.id) && line.send(text));
      return true;
    },
    table(note) {
      if (!['open', 'full', 'busy'].includes(note.state) || !isList(note.seats) || (note.played && !isList(note.played))) return false;
      setTable(note);
      return true;
    },
    /** Телефон или экран замолчал: закрываем его соединение. Пропуск действует, и он вернётся сам. */
    drop({ id }) {
      const line = lineOf(id), { role } = line ? line.who : {};
      if (role === 'phone' || role === 'screen') {
        drop(line, 4408);
        lost(role, id);
      }
      return true;
    },
    end() {
      end();
      return true;
    },
  };

  const FROM_PHONE = {
    msg(line, note) {
      const text = note.d && !note.to && pack({ t: 'msg', from: line.who.id, d: note.d }), screen = tv(); // телефон говорит только с телевизором
      if (!text) return false;
      if (screen) screen.send(text);
      return true;
    },
    /** Телевизор молчит? Верим не телефону, а своим часам: выбить живой телевизор так нельзя. */
    quiet() {
      const line = tv(), last = line ? heard(line) : 0;
      if (line && now() - last > MUTE) {
        drop(line, 4408);
        lost('main', S.main.id, last); // его нет не с этой минуты, а с тех пор, как он замолчал
      }
      return true;
    },
    vote: (line, note) => answer(line, 'vote', propose(line.who.id, note)),
    ballot: (line, note) => answer(line, 'ballot', ballot(line.who.id, note)),
  };

  const FROM_SCREEN = {
    /** Экран показал всё до куска k; 0 — картинка сбилась, нужна целиком. */
    ack({ who: { id } }, { k }) {
      if (!Number.isInteger(k) || k < 0) return false;
      say(tv(), { t: 'screen', id, ack: k });
      return true;
    },
  };

  function answer(line, of, { why, wait }) {
    if (why) say(line, Object.assign({ t: 're', of, why }, wait && { wait }));
    return true;
  }

  /** Человек уходит сам: место свободно, а пропуск ещё пригодится. */
  function leave(line) {
    const { role, id } = line.who;
    drop(line, 1000);
    if (role === 'main') return lost(role, id, 1); // ушёл нарочно: ждать его незачем, место можно отдать сразу
    if (role === 'screen') return part(id, 'left');
    S.room.seats = S.room.seats.filter((one) => one !== id);
    keep('room');
    tellPad(id, { on: false, out: 'left' });
    if (S.owner.id === id) appoint(heir(id), 'left');
    return check();
  }

  /** Соединения больше нет. left — с какого времени его нет на самом деле. */
  function lost(role, id, left = now()) {
    if (role === 'main') {
      S.main.left = left;
      S.room.left = now();
      keep('main', 'room');
      sayMain();
    } else if (role === 'screen') tellScreen(screen(id));
    else tellPad(id, { on: false });
    check();
  }

  /** Новое соединение предъявляет пропуск. */
  async function greet(line, { v, pass }) {
    if (v !== VERSION) return drop(line, 4426);
    if (!isText(pass, 64)) return drop(line, 4400);
    const hash = await digest(pass), time = now();
    if (line.who.gone || !S || S.room.closed) return undefined; // пока сверяли, всё закрылось
    const find = (all) => Object.keys(all).find((id) => all[id].hash === hash);
    const phone = find(S.phones), id = phone || find(S.screens), role = phone ? 'phone' : id === S.main.id ? 'main' : 'screen';
    if (!id) return drop(line, 4401);
    const { out } = phone ? S.phones[id] : S.screens[id];
    if (out) return drop(line, out === 'ban' ? 4423 : 4403);
    if (grounded[id] > time) return drop(line, 4429);

    const twin = lineOf(id), [crowd, most] = role === 'phone' ? [phones(), PHONES] : role === 'screen' ? [panes(), tvs - 1] : [[], 1];
    if (!twin && crowd.length >= most) {
      // Мест нет. Но если кто-то давно молчит, его соединение, скорее всего, мёртвое.
      const [quietest] = crowd.sort((a, b) => heard(a) - heard(b));
      if (!quietest || time - heard(quietest) <= MUTE) return drop(line, 4413);
      const { id: idle } = quietest.who;
      drop(quietest, 4408);
      lost(role, idle);
    }
    if (twin) drop(twin, 4409); // то же место открыли в другой вкладке: новое вытесняет прежнее
    line.who = { key: line.who.key, role, id, since: time };

    if (role === 'main') {
      S.main.left = S.room.left = 0;
      keep('main', 'room');
      const pads = Object.keys(S.phones).map((one) => ({ id: one, on: Boolean(lineOf(one)), out: S.phones[one].out || '' }));
      say(line, Object.assign({ role, id, pads, screens: extras().map(screen), tvs }, about(), door(), { t: 'welcome' }));
      sayMain();
      tellDoor(); // после аварии дверь могла не узнать последнего
    } else if (role === 'screen') {
      say(line, Object.assign({ t: 'welcome', role, id, no: S.screens[id].no }, about()));
      tellScreen(screen(id));
    } else {
      const { was } = S.phones[id];
      say(line, Object.assign({ t: 'welcome', id, n: S.owner.id === id ? S.owner.n : 0 }, about()));
      if (S.owner.id === id) initiate(line);
      if (was) {
        S.phones[id].was = '';
        keep('phones');
      }
      tellPad(id, { on: true, was });
    }
    check();
    if (S.vote) say(line, voteFor(id));
    return undefined;
  }

  /** Место для нового экрана. Номер — первый свободный: его видит владелец. Основной телевизор — первый. */
  function seatScreen(hash, time) {
    const { screens } = S, taken = Object.values(screens).filter(({ out }) => !out).map((one) => one.no), idle = Object.keys(screens).filter((id) => id !== S.main.id && !lineOf(id));
    if (Object.keys(screens).length >= PANES) idle.sort((a, b) => screens[a].born - screens[b].born).slice(0, 10).forEach((id) => delete screens[id]);
    let id = '', no = 1;
    while (!id || screens[id]) id = `s${word(LETTERS, 9)}`;
    while (taken.includes(no)) no++;
    screens[id] = { hash, no, born: time, out: '' };
    keep('screens');
    return { id };
  }

  // ---------- Будильник ----------

  /** Завести будильник на ближайшее дело. */
  function plan() {
    if (!S) return;
    const { room, owner, vote } = S, dues = [owner.until, vote ? vote.until : 0, untold, retry];
    live().forEach(({ who }) => !who.id && dues.push(who.since + HELLO));
    if (room.closed || ((room.next || room.old) && !working && !retry)) dues.push(now() + LATER);
    dues.push(tv() ? Math.max(room.born + DAY, phones().length ? now() + HOUR : 0) : room.left + (room.used ? LEFT : EMPTY));
    const at = Math.max(rang + SECOND, Math.min(...dues.filter(Boolean))); // не чаще раза в секунду: ошибка в сроках не съест запас запросов
    if (at === alarm || (alarm > 0 && at > alarm)) return; // раньше — не беда: проснёмся, посмотрим и заведём снова
    wake((alarm = at));
  }

  return {
    /** Телевизор открывает новую комнату → { room, id, pass }. */
    async open() {
      if (S) return { why: 'busy' };
      const pass = secret(32), hash = await digest(pass), id = `s${word(LETTERS, 9)}`, time = now();
      S = {
        room: { v: VERSION, born: time, code: '', ticket: '', next: newCode(), old: '', state: 'open', shut: false, hidden: false, seats: [], left: time, used: false },
        owner: { id: '', term: 0, until: 0, n: 0 },
        main: { id, term: 1, left: time },
        vote: null,
        rest: { room: 0, safe: 0, by: {} },
        phones: {}, // номер → { hash, mark, born, sat, played, led, out, was }
        screens: { [id]: { hash, no: 1, out: '' } }, // номер → { hash, no, born, out }
      };
      keep(...NAMES);
      await move();
      if (S.room.code) return { room: address, id, pass };
      await end();
      return { why: 'down' };
    },

    /** Дверь пропустила: впускаем ли мы → { room, id, pass } или { why }. */
    async admit({ as, code, mark }) {
      const pass = secret(32), [hash, print] = await Promise.all([digest(pass), digest(`${address}.${mark}`)]), time = now();
      if (!S || S.room.closed) return { why: 'none', dead: true }; // дверь пережила свою комнату: пусть сотрёт себя
      if (S.room.code !== code) return { why: 'none' }; // код уже другой, а прежнюю дверь ещё не стёрли
      const { room, phones: all, screens } = S, ids = Object.keys(all), phone = as === 'phone';
      if (room.shut) return { why: 'closed' };
      if (phone && room.state !== 'open') return { why: room.state }; // экрану партия не помеха: места за столом ему не нужно
      if (ids.some((id) => all[id].mark === print && all[id].out === 'ban')) return { why: 'banned' };
      if (phone ? phones().length >= PHONES : panes().length >= tvs - 1) return { why: 'full' };
      if (Object.values(all).concat(Object.values(screens)).filter(({ born }) => time - born < FRESH).length >= NEW) return { why: 'slow' };
      if (!phone) return Object.assign({ room: address, pass }, seatScreen(hash, time));

      // Место в памяти не бесконечное: забываем тех, кто приходил давно и за стол так и не сел.
      if (ids.length >= RECORDS) ids.filter((id) => !here(id) && !lineOf(id) && all[id].out !== 'ban' && id !== S.owner.id).sort((a, b) => all[a].born - all[b].born).slice(0, 50).forEach((id) => delete all[id]);
      let id = '';
      while (!id || all[id]) id = `p${word(LETTERS, 9)}`;
      const was = ids.filter((one) => all[one].mark === print && all[one].out === 'kick').pop() || ''; // этого владелец исключал
      all[id] = { hash, mark: print, born: time, sat: 0, played: false, led: false, out: '', was };
      room.used = true;
      keep('phones', 'room');
      return { room: address, id, pass };
    },

    /** Новое соединение: кто это, ещё не знаем. */
    enter(line) {
      if (!S || S.room.closed) {
        drop(line, 4410);
        return;
      }
      line.who = { key: word(LETTERS, 8), since: now() };
      const strangers = live().filter(({ who }) => !who.id).sort((a, b) => a.who.since - b.who.since);
      if (strangers.length > GUESTS) drop(strangers[0], 4408);
      plan();
    },

    /** Пришла записка. */
    async hear(line, data) {
      const { who } = line;
      if (who.gone || !S || S.room.closed) return;
      const wrong = () => {
        const { role, id } = line.who;
        drop(line, 4400);
        if (id) lost(role, id);
      };
      if (typeof data !== 'string' || data.length > (who.role ? FLOWS[who.role].size : 256)) wrong();
      else if (data === 'ping') line.send('pong'); // обычно на это отвечает сама платформа, не будя нас
      else if (!who.role || flows(line)) {
        let note = data.startsWith('pic ') ? { t: 'pic', data } : null;
        try {
          note = note || JSON.parse(data);
        } catch (error) {
          // Не JSON: разберёмся строчкой ниже.
        }
        const kind = note && typeof note === 'object' && typeof note.t === 'string' ? note.t : '', has = (list) => Object.prototype.hasOwnProperty.call(list, kind);
        if (!who.role) {
          if (kind === 'hello' && !who.greeted) {
            line.who = Object.assign({ greeted: true }, who);
            await greet(line, note);
          } else wrong();
        } else if (kind === 'leave') leave(line);
        else if (who.role === 'main') (has(FROM_TV) && FROM_TV[kind](note)) || wrong();
        else if (who.role === 'screen') {
          // Права решать за всех экран мог лишиться секунду назад: это не повод его отключать.
          if (has(FROM_TV)) say(line, { t: 're', of: kind, why: 'main' });
          else (has(FROM_SCREEN) && FROM_SCREEN[kind](line, note)) || wrong();
        } else if (has(ORDER)) obey(line, note);
        else (has(FROM_PHONE) && FROM_PHONE[kind](line, note)) || wrong();
      }
      plan();
    },

    /** Соединение закрылось. То, что закрыли мы сами, уже ни при чём. */
    left(line) {
      const { gone, role, id, key } = line.who;
      if (gone) return;
      delete traffic[key];
      line.who = { gone: true };
      if (!id || !S || S.room.closed) return;
      lost(role, id);
      plan();
    },

    /** Подошёл какой-то срок. Какой — смотрим по записям. */
    async alarm() {
      const time = (rang = now());
      alarm = 0;
      if (!S) return;
      const { room } = S;
      const old = !tv() && time >= room.left + (room.used ? LEFT : EMPTY), stale = time >= room.born + DAY && !phones().length;
      if (room.closed || old || stale) {
        await end();
        return;
      }
      live().forEach((line) => !line.who.id && time >= line.who.since + HELLO && drop(line, 4408));
      if (untold && time >= untold) tellDoor();
      if (retry && time >= retry) retry = 0;
      if ((room.next || room.old) && !retry) await move();
      if (S) check();
      plan();
    },

    /** Для проверок: что записано. */
    get records() {
      return S;
    },
  };
}
