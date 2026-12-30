// Телефон в комнате: рассказывает телевизору, кто он и что нажато, и слушает ответ.

import { EDITION, createLink, decent, strict } from './link.js';
import { createSeal } from './seal.js';
import { createWire } from './wire.js';
import { lang } from '../lang.js';

const BEAT = 4000; // как часто напоминаем о себе
const AGAIN = 700; // нажатие повторяем, пока телевизор его не подтвердит
const QUIET = 9500; // столько телевизор молчит — связи с ним нет
const BLINK = 2500; // сервер сказал, что телевизора нет: вдруг связь у него только моргнула, столько молчим
const FEW = 3; // больше реакций без ответа не копим: вернётся связь — и они посыплются разом…
const MANY = 60; // …а остальных нажатий — вот столько
const FAT = 6000; // знаков на нажатия в одной записке: длиннее восьми тысяч сервер её не примет
const FAST = 33, SLOW = 140; // мс между записками о пальце: по прямому проводу и почтой…
const STILL = 450; // …а если палец не двигается, хватит и так
const FRESH = 40000; // столько верим последней сверке часов
const TRIES = 3; // столько раз подряд пробуем протянуть провод
const PULSE = 1000; // так часто сверяем часы по проводу: заодно видно, что он живой
const MUTE = [2600, 6500]; // столько мс провод молчит: пока шлём почтой… и — провода больше нет, тянем новый

/**
 * key — чем войти, см. link.js; name — имя. Его ещё не спросили — проситься уже можно, а за стол сядем, когда узнаем;
 * onState(состояние) — новости от телевизора; onQuiet(да/нет) — он пропал или вернулся;
 * onLink(n) — сколько серверов на связи: 0 — телефон без интернета;
 * onTell(записка) — телевизор шепнул что-то этому телефону;
 * onOrphan() — основной телевизор пропал надолго или вернулся, см. orphan;
 * onNews({ banned, back }) — телевизор говорит владельцу, кого он забанил и кто вернулся после исключения;
 * onRoom, onOwner, onDoor, onVote, onReply, onWait и onEnd — от самой связи, что они значат — в link.js.
 */
export function createGuest({ key, name, onState, onQuiet, onLink, onRoom, onOwner, onDoor, onVote, onReply, onWait, onEnd, onNews = () => {}, onTell = () => {}, onOrphan = () => {} }) {
  let { id } = key; // наш номер: его выдаёт сервер, а у прежней связи — мы сами
  let owner = { id: '', wait: 0 }; // кто владелец комнаты и ждём ли его
  let door = null; // код комнаты, если владелец — мы…
  let screens = []; // …и какие в ней ещё есть телевизоры: { id, no, on }
  let linked = 0;
  let gone = 0; // когда сервер сказал, что телевизора нет; 0 — он на связи
  let main = ''; // какой телевизор основной
  let orphan = false; // он пропал, и его место уже можно отдать другому
  let mourning = 0;
  let told = 0; // когда пожаловались серверу, что телевизор молчит
  let acts = []; // нажатия, которых телевизор ещё не видел: [номер, что нажато]
  let count = 0;
  let last = 0; // номер последнего состояния…
  let shown = 0; // …и последнего, которое показали: личное в нём открывается не сразу
  let tv = '';
  let heard = Date.now();
  let nudged = 0;
  let quiet = false;
  let closed = false;
  const sealing = createSeal(); // чем открываем личное
  let checks = []; // сверки часов: { trip — сколько шла записка, ahead — на сколько часы телевизора впереди, time }

  /** Записка ушла в sent, телевизор получил её в came, ответил в left (по своим часам). */
  function compare(sent, came, left) {
    const now = Date.now();
    checks = checks.filter(({ time }) => now - time < FRESH);
    checks.push({ trip: now - sent - (left - came), ahead: (came - sent + left - now) / 2, time: now });
    checks.sort((a, b) => a.trip - b.trip); // чем быстрее дошла, тем точнее
  }

  // ---------- Прямой провод ----------

  let tries = 0;
  let calls = 0; // таймер: сверяем часы и по проводу
  let spoke = 0; // когда по проводу в последний раз что-то пришло
  let wanted = false; // просила ли игра провод
  const wire = createWire({
    onNote(note) {
      spoke = Date.now();
      if (note.t && note.r) compare(note.t, note.r, note.r);
      else onTell(note);
    },
    onChange(open) {
      clearInterval(calls);
      if (!open) return;
      spoke = Date.now();
      tries = 0;
      const call = () => wire.send({ t: Date.now() });
      [0, 90, 180, 300, 450].forEach((wait) => setTimeout(call, wait));
      calls = setInterval(call, PULSE);
    },
  });
  let asked = 0; // какое приглашение ждёт ответа

  /** Провод есть и отвечает. Страницу на другом конце могли закрыть, а он узнаёт об этом не сразу. */
  const swift = () => wire.open && Date.now() - spoke < MUTE[0];

  async function direct() {
    wanted = true;
    if (wire.open || tries >= TRIES || Date.now() - asked < 9000) return;
    tries++;
    const mine = (asked = Date.now()), sdp = await wire.invite();
    if (sdp && asked === mine) act({ do: 'wire', n: mine, sdp, light: 1 });
  }

  const link = createLink({
    key,
    side: 'pad',
    onNote: receive,
    onRoom(next) {
      ({ id } = next);
      onRoom(next);
    },
    onOwner(next) {
      owner = next;
      if (owner.id !== id) door = null; // код владельца прежнему больше знать незачем
      onOwner(owner);
    },
    onDoor(next) {
      door = next;
      onDoor(door);
    },
    onMain(on, who, swap) {
      const other = main && who !== main, back = on && (other || gone);
      gone = on ? 0 : gone || Date.now();
      if (on) heard = Date.now();
      if (other) again(); // провод ведёт к прежнему телевизору, а решает уже другой
      main = who;
      if (back) send(); // его открыли заново, и он ещё не знает, что мы здесь
      clearTimeout(mourning);
      orphan = false;
      onOrphan();
      if (on) return;
      mourning = setTimeout(() => {
        orphan = true;
        onOrphan();
      }, Math.max(BLINK, swap * 1000) + 500);
    },
    onScreens(list) {
      screens = list;
      onDoor(door);
    },
    onVote,
    onReply,
    onWait,
    onEnd,
    onChange(n) {
      linked = n;
      onLink(n);
      if (n) send();
    },
  });

  async function send() {
    if (!name) return;
    const seal = await sealing;
    let some = acts; // не поместятся все — остальные уйдут, когда телевизор ответит на первые
    while (some.length > 1 && JSON.stringify(some).length > FAT) some = some.slice(0, some.length >> 1);
    link.send({ name, v: EDITION, lang: lang.id, got: last, acts: some, c: Date.now(), key: seal ? seal.key : '' });
  }

  function act(what) {
    if (acts.length >= (what.light ? FEW : MANY)) return;
    count = Math.max(count + 1, Date.now());
    acts.push([count, what]);
    send();
  }

  // ---------- Рычаги ----------

  let keys = null; // где сейчас палец; null — игра на ловкость не идёт
  let keyed = 0; // номер последней записки
  let repeats = 0; // сколько раз ещё повторить: записка по проводу может и потеряться
  let sent = 0; // когда её отправили
  let pump = 0;

  function tellKeys() {
    keyed = Math.max(keyed + 1, Date.now());
    sent = performance.now();
    repeats--;
    const note = { k: [keyed, keys] };
    if (swift()) wire.send(note);
    else link.send(note);
  }

  function turnKeys() {
    clearTimeout(pump);
    if (keys === null) return;
    const wait = (repeats > 0 ? (swift() ? FAST : SLOW) : STILL) - (performance.now() - sent);
    if (wait <= 0) tellKeys();
    pump = setTimeout(turnKeys, Math.max(wait, FAST / 2));
  }

  /** Нас в комнате не видят или не знают нашего ключа: рассказываем о себе, но не чаще, чем нужно. */
  function nudge() {
    if (Date.now() - nudged <= 800) return;
    nudged = Date.now();
    send();
  }

  async function receive(state) {
    if (!state) return;
    if (state.banned) onNews(state);
    if (!state.s) return;
    if (state.tv === tv && state.s <= last) return; // пришло позже, чем более новое
    if (tv && state.tv !== tv) again();
    if (state.tv !== tv) shown = 0;
    tv = state.tv;
    last = state.s;
    heard = Date.now();
    if (state.acks) acts = acts.filter(([n]) => n > (state.acks[id] || 0));
    if (state.pong && state.pong[id]) compare(state.pong[id][0], state.pong[id][1], state.s);
    if (state.wires && state.wires[id] && state.wires[id].n === asked) wire.accept(state.wires[id].sdp);
    if (quiet) onQuiet((quiet = false));
    const seat = state.people && state.people.find((one) => one.id === id);
    // Нас там нет или мы «пропали» — например, страницу на телевизоре открыли заново.
    if (state.people && !(state.out && state.out[id]) && !(seat && seat.on)) nudge();
    // Личное запечатано нашим ключом. Не открылось — телевизор ещё не знает нового ключа, и следующее состояние откроется.
    const own = state.play && state.play.own;
    if (seat && own && typeof own[id] === 'string') {
      const seal = await sealing, mine = seal && (await seal.open(state.key, own[id]));
      if (closed || state.tv !== tv || state.s < shown) return; // пока открывали, показали более новое
      if (!mine || !decent(mine)) {
        nudge();
        return;
      }
      own[id] = mine;
    }
    shown = state.s;
    onState(state);
  }

  /** Прежний провод больше никуда не ведёт: тянем новый. */
  function again() {
    wire.close();
    tries = asked = 0;
    if (wanted) direct();
  }

  const beat = setInterval(send, BEAT);
  const remind = setInterval(() => acts.length && send(), AGAIN);
  const watch = setInterval(() => {
    const now = Date.now(), silent = (Boolean(name) || !linked) && now - heard > QUIET, lost = silent || Boolean(gone && now - gone > BLINK);
    if (lost !== quiet) onQuiet((quiet = lost));
    // Соединение у телевизора открыто, а он молчит: о таком сервер узнаёт от нас.
    if (silent && linked && !gone && now - told > 5000) {
      told = now;
      link.quiet();
    }
    if (wire.open && now - spoke > MUTE[1]) again();
  }, 500);

  // Телефон разблокировали: сразу спрашиваем, что нового, и даем телевизору время ответить.
  const wake = () => {
    if (document.visibilityState !== 'visible') return;
    heard = Math.max(heard, Date.now() - QUIET + 4000);
    setTimeout(send, 60);
  };
  // Страницу закрыли: на телевизоре это видно сразу, а не через десять секунд.
  const bye = () => link.bye();
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('pagehide', bye);

  return {
    get id() {
      return id;
    },
    /** Кто владелец комнаты: { id, wait }. wait — он пропал, и столько секунд мы его ещё ждём. */
    get owner() {
      return owner;
    },
    /** Код комнаты и что с ним сделано: { code, hidden, shut }. Знает его только владелец. */
    get door() {
      return door;
    },
    /** Основной телевизор пропал, и ждать его дальше незачем: владелец может продолжить на другом экране. */
    get orphan() {
      return orphan;
    },
    /** Другие телевизоры комнаты, кроме основного. О них тоже знает только владелец. */
    get screens() {
      return screens;
    },

    /** Нажатие уйдёт сейчас и будет повторяться, пока не дойдёт. light — не важное: реакция, салют. */
    act,

    /** Попробовать протянуть прямой провод: игре понадобится быстрая связь. */
    direct,

    /** Где сейчас палец, для игры на ловкость: уходит потоком, важно только последнее. null — хватит. */
    keys(now) {
      if (now !== null && JSON.stringify(now) === JSON.stringify(keys)) return;
      keys = now;
      repeats = 3;
      turnKeys();
    },

    /** Который час на телевизоре: по нему сравнивают, кто нажал раньше. */
    now: () => Date.now() + (checks.length ? checks[0].ahead : 0),

    /** Есть ли важные нажатия, на которые телевизор ещё не ответил. */
    get waiting() {
      return acts.some(([, what]) => !what.light);
    },

    /** Назваться или сменить имя. С ним садимся за стол. */
    rename(next) {
      if (!name) heard = Date.now();
      name = next;
      send();
    },

    /** Команда владельца, см. order() в relay.js. На прежней связи он может только убрать игрока. */
    order(what, more) {
      if (strict) link.order(what, more);
      else if (what === 'kick') act({ do: 'kick', id: more.id });
    },
    /** Предложить владельца и проголосовать. */
    propose: (who) => link.propose(who),
    ballot: (vote, yes) => link.ballot(vote, yes),

    /** Выйти самому: место свободно. */
    leave() {
      if (strict) link.leave();
      else act({ do: 'leave' });
    },

    /** «Играть здесь»: место открыли в другой вкладке. */
    back() {
      heard = Date.now();
      link.back();
    },

    /** Рассказать о себе ещё раз: например, сменился язык. */
    hello: send,

    close() {
      closed = true;
      clearInterval(beat);
      clearInterval(remind);
      clearInterval(watch);
      clearInterval(calls);
      clearTimeout(pump);
      clearTimeout(mourning);
      keys = null;
      wire.close();
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('pagehide', bye);
      bye();
      link.close();
    },
  };
}
