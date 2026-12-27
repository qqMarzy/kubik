// Телефон в комнате: рассказывает телевизору, кто он и что нажато, и слушает ответ.

import { EDITION, createLink, decent } from './link.js';
import { createSeal } from './seal.js';
import { createWire } from './wire.js';
import { lang } from '../lang.js';

const BEAT = 4000; // как часто напоминаем о себе
const AGAIN = 700; // нажатие повторяем, пока телевизор его не подтвердит
const QUIET = 9500; // столько телевизор молчит — связи с ним нет
const FEW = 3; // больше реакций без ответа не копим: вернётся связь — и они посыплются разом
const FAST = 33, SLOW = 140; // мс между записками о пальце: по прямому проводу и почтой…
const STILL = 450; // …а если палец не двигается, хватит и так
const FRESH = 40000; // столько верим последней сверке часов
const TRIES = 3; // столько раз подряд пробуем протянуть провод
const PULSE = 1000; // так часто сверяем часы по проводу: заодно видно, что он живой
const MUTE = [2600, 6500]; // столько мс провод молчит: пока шлём почтой… и — провода больше нет, тянем новый

/**
 * onState(состояние) — новости от телевизора; onQuiet(да/нет) — он пропал или вернулся;
 * onLink(n) — сколько серверов на связи: 0 — телефон без интернета;
 * onTell(записка) — телевизор шепнул что-то этому телефону.
 */
export function createGuest({ code, id, name, onState, onQuiet, onLink, onTell = () => {} }) {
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
    code,
    side: 'pad',
    onNote: receive,
    onChange(n) {
      onLink(n);
      if (n) send();
    },
  });

  async function send() {
    const seal = await sealing;
    link.send({ id, name, v: EDITION, lang: lang.id, got: last, acts, c: Date.now(), key: seal ? seal.key : '' });
  }

  function act(what) {
    if (what.light && acts.length >= FEW) return;
    count = Math.max(count + 1, Date.now());
    acts.push([count, what]);
    send();
  }

  // ---------- Рычаги ----------

  let keys = null; // где сейчас палец; null — игра на ловкость не идёт
  let keyed = 0; // номер последней записки
  let repeats = 0; // сколько раз ещё повторить: записка по проводу может и потеряться
  let told = 0; // когда её отправили
  let pump = 0;

  function tellKeys() {
    keyed = Math.max(keyed + 1, Date.now());
    told = performance.now();
    repeats--;
    const note = { k: [keyed, keys] };
    if (swift()) wire.send(note);
    else link.send(Object.assign({ id }, note));
  }

  function turnKeys() {
    clearTimeout(pump);
    if (keys === null) return;
    const wait = (repeats > 0 ? (swift() ? FAST : SLOW) : STILL) - (performance.now() - told);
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
    if (!state || !state.s) return;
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
    const now = Date.now() - heard > QUIET;
    if (now !== quiet) onQuiet((quiet = now));
    if (wire.open && Date.now() - spoke > MUTE[1]) again();
  }, 500);

  // Телефон разблокировали: сразу спрашиваем, что нового, и даем телевизору время ответить.
  const wake = () => {
    if (document.visibilityState !== 'visible') return;
    heard = Math.max(heard, Date.now() - QUIET + 4000);
    setTimeout(send, 60);
  };
  // Страницу закрыли: на телевизоре это видно сразу, а не через десять секунд.
  const bye = () => link.send({ id, bye: true });
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('pagehide', bye);

  return {
    code,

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

    rename(next) {
      name = next;
      send();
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
      keys = null;
      wire.close();
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('pagehide', bye);
      bye();
      setTimeout(() => link.close(), 400);
    },
  };
}
