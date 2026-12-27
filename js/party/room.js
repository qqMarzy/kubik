// Комната на телевизоре: её код, кто в ней сидит и что нажато на телефонах.
//
// Телевизор здесь главный, решает только он. Телефон присылает карточку «кто я и что
// нажато», телевизор в ответ рассылает всем полное состояние комнаты и игры.
// Потерялась записка — следующая принесёт то же самое, поэтому ни пропуски, ни
// порядок не страшны.

import { listOf, text } from '../memory.js';
import { EDITION, createLink } from './link.js';
import { createSeal, isKey } from './seal.js';
import { createSwitchboard } from './wire.js';
import { t } from '../lang.js';

const BEAT = 4000; // как часто напоминаем телефонам, что мы здесь
const GONE = 11000; // столько телефон молчит — он не на связи…
const FORGET = 40000; // …а столько — и до начала игры его место свободно
const NAME = 12; // букв в имени
const SOON = 20; // мс: несколько перемен подряд уходят одной запиской…
const LATER = 250; // …а ради реакций и салюта телефоны не торопим: их видно на телевизоре

/** Номер телефона: его придумывает сам телефон, а прислать могут что угодно. */
export const isId = (id) => text(id) && /^\w{4,24}$/.test(id);

/** Похожа ли на комнату запись о ней, см. save(), и на людей — список тех, кто в ней был. */
export const isCrowd = (people) => listOf(people, ({ id, name }) => isId(id) && text(name));
export const isRoom = ({ code, removed, crew, people }) => text(code) && /^\d{6}$/.test(code) && listOf(removed, isId) && listOf(crew, isId) && isCrowd(people);

const newCode = () => String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));

/**
 * saved   — комната до перезагрузки страницы, см. save();
 * compose — что ещё положить в состояние: { stage, game, options, play }; в play.own — личное: { номер телефона:
 *           что покажут только ему }, остальные его не прочтут;
 * onPeople() — кто-то пришёл, ушёл или пропал; onAct(человек, нажатие);
 * onKeys(человек, рычаги) — где сейчас палец: их телефон шлёт потоком, пока идёт игра на ловкость;
 * onNewer(версия) — у телефона страница новее, чем здесь;
 * onLink(n)  — сколько серверов на связи: 0 — телевизор без интернета.
 */
export function createRoom({ saved, compose, onPeople, onAct, onKeys, onNewer, onLink }) {
  const code = saved ? saved.code : newCode();
  const me = Math.random().toString(36).slice(2, 10); // чтобы телефон заметил перезагрузку
  const removed = saved ? saved.removed : []; // кого убрали: с этим кодом они не вернутся
  // После перезагрузки все заходят заново, это секунда, но порядок остаётся прежним: кто вёл, тот и ведёт.
  const order = saved ? saved.people.map(({ id }) => id) : [];
  let people = [];
  let refused = {}; // кого не впустили и почему
  let open = true; // во время игры новых не сажаем…
  let crew = saved ? saved.crew : []; // …но кто её начинал, может вернуться
  let limit = 6;
  let last = 0; // номер состояния: только растёт, даже после перезагрузки
  let queued = 0; // записка, которая вот-вот уйдёт, и во сколько
  let due = 0;
  let linked = 0;
  let answers = {}; // ответы на приглашения к прямому проводу, см. wire.js
  const sealing = createSeal(); // чем запечатываем личное

  const wires = createSwitchboard({
    onNote(id, note) {
      if (note.t) wires.send(id, { t: note.t, r: Date.now() }); // телефон сверяет часы
      const one = note.k && people.find((other) => other.id === id);
      if (one) turn(one, note.k);
    },
  });

  const link = createLink({
    code,
    side: 'tv',
    onNote: receive,
    onChange(n) {
      linked = n;
      onLink(n);
      if (n) send();
    },
  });

  /** Рассылаем состояние через wait миллисекунд. */
  function send(wait = SOON) {
    if (queued && Date.now() + wait >= due) return;
    clearTimeout(queued);
    due = Date.now() + wait;
    queued = setTimeout(async () => {
      queued = 0;
      const seal = await sealing;
      last = Math.max(last + 1, Date.now());
      const acks = {};
      people.forEach((one) => (acks[one.id] = one.done));
      const out = {}, pong = {};
      Object.keys(refused).forEach((id) => (out[id] = refused[id].why));
      people.forEach((one) => one.ping && (pong[one.id] = one.ping));
      people.forEach((one) => (one.ping = null));
      const note = Object.assign({
        s: last,
        v: EDITION,
        tv: me,
        key: seal ? seal.key : '',
        host: host(),
        people: people.map(({ id, name, on }) => ({ id, name, on })),
        acks,
        out,
        pong,
        wires: answers,
      }, compose());
      if (note.play && note.play.own) note.play = Object.assign({}, note.play, { own: await hide(note.play.own, seal) });
      link.send(note);
    }, wait);
  }

  /** Личное — каждому, кто в комнате, под его ключом: записка одна на всех, но прочтёт свою часть только хозяин. */
  async function hide(own, seal) {
    const hidden = {}, ids = Object.keys(own);
    await Promise.all(people.filter(({ id }) => ids.includes(id)).map(async ({ id, key }) => {
      hidden[id] = ''; // ключа ещё не слышали: телефон увидит, что личное есть, и пришлёт его
      if (key === null) return;
      try {
        hidden[id] = seal && key ? await seal.close(key, own[id]) : own[id]; // браузер так не умеет: открытым, иначе не сыграть
      } catch (e) {
        hidden[id] = own[id];
      }
    }));
    return hidden;
  }

  /** Ведущий — кто раньше всех вошёл и сейчас на связи: он начинает и меняет правила. */
  function host() {
    const first = people.find((one) => one.on) || people[0];
    return first ? first.id : null;
  }

  /** stayed — страница у него так и была открыта: он не вошёл, а вернулся; key — открытый ключ, '' — у телефона его нет. */
  const newcomer = (id, name = '') => ({ id, name, raw: null, lang: '', on: false, stayed: false, seen: Date.now(), done: 0, keyed: 0, ping: null, key: null });

  /** Имя без лишних пробелов; двум Аням разные номера. */
  function naming(raw, id) {
    const name = String(raw || '').replace(/\s+/g, ' ').trim().slice(0, NAME) || t('Игрок');
    const taken = people.filter((one) => one.id !== id).map((one) => one.name.toLowerCase());
    for (let i = 1; ; i++) {
      const next = i === 1 ? name : `${name.slice(0, NAME - 2)} ${i}`;
      if (!taken.includes(next.toLowerCase())) return next;
    }
  }

  /** Место освободилось или партия кончилась: кого не впустили, пусть пробуют снова. */
  function invite() {
    Object.keys(refused).forEach((id) => refused[id].why !== 'removed' && delete refused[id]);
  }

  /** Рычаги: старые записки могут прийти позже новых, их не слушаем. */
  function turn(one, note) {
    const [n, keys] = Array.isArray(note) ? note : [];
    if (!(n > one.keyed)) return;
    one.keyed = n;
    one.seen = Date.now();
    onKeys(one, keys);
  }

  /** Телефон предлагает прямой провод: ответ уйдёт ему вместе с состоянием. */
  async function connect(one, { n, sdp }) {
    const answer = await wires.answer(one.id, String(sdp));
    if (!answer) return;
    answers[one.id] = { n, sdp: answer };
    send();
    setTimeout(() => (answers[one.id] || {}).n === n && delete answers[one.id], 6000);
  }

  function receive(card) {
    if (!card || !isId(card.id)) return; // записку мог прислать кто угодно, кто знает код
    const { id } = card;
    const now = Date.now();
    if (card.v > EDITION) onNewer(card.v);
    let one = people.find((other) => other.id === id);
    let changed = false;
    if (card.k) {
      if (one && one.on) turn(one, card.k);
      return;
    }

    if (!one) {
      if (card.bye) return;
      const why = removed.includes(id) ? 'removed' : !open && !crew.includes(id) ? 'busy' : people.length >= limit ? 'full' : '';
      if (why) {
        refused[id] = { why, seen: now };
        send();
        return;
      }
      one = newcomer(id);
      people.push(one);
      const place = ({ id: who }) => (order.includes(who) ? order.indexOf(who) : order.length);
      people = people.map((who, i) => [who, i]).sort((a, b) => place(a[0]) - place(b[0]) || a[1] - b[1]).map(([who]) => who);
      changed = true;
    }
    delete refused[id];

    if (card.bye) {
      if (!one.on) return;
      one.on = false;
      one.seen = now - GONE;
      onPeople();
      send();
      return;
    }
    one.seen = now;
    if (card.c) one.ping = [card.c, now];
    if (!one.on) {
      one.on = true;
      one.stayed = card.got > 0;
      changed = true;
    }
    if (one.raw !== card.name) {
      one.raw = card.name;
      const name = naming(card.name, id);
      changed = changed || name !== one.name;
      // Посреди партии имя на плитке не меняем: по нему все помнят, кто где.
      if (open || !one.name) one.name = name;
    }
    if (card.lang !== one.lang) {
      one.lang = card.lang;
      changed = true;
    }
    if (changed) onPeople();
    const key = isKey(card.key) ? card.key : '', rekeyed = key !== one.key;
    one.key = key;

    const fresh = (Array.isArray(card.acts) ? card.acts : []).filter((act) => Array.isArray(act) && act[0] > one.done);
    for (const [n, act] of fresh) {
      one.done = n;
      if (act && act.do === 'wire') connect(one, act);
      else if (act && people.includes(one)) onAct(one, act);
    }
    if (changed || rekeyed || fresh.length || card.got !== last) send(!changed && !rekeyed && fresh.length && fresh.every(([, act]) => act && act.light) ? LATER : SOON);
  }

  // Кто давно молчит — не на связи. Если связи нет у самого телевизора, никого не виним.
  const watch = setInterval(() => {
    if (!linked) return;
    const now = Date.now();
    let changed = false;
    for (const one of people) {
      if (one.on && now - one.seen > GONE) {
        one.on = false;
        changed = true;
      }
    }
    const stay = open ? people.filter((one) => now - one.seen < FORGET) : people;
    if (stay.length !== people.length) {
      people = stay;
      changed = true;
    }
    Object.keys(refused).forEach((id) => now - refused[id].seen > GONE && delete refused[id]);
    if (changed) {
      onPeople();
      send();
    }
  }, 2000);
  const beat = setInterval(() => send(), BEAT);

  return {
    code,
    send,

    /** Шепнуть одному телефону по прямому проводу; нет провода — не страшно, главное есть в состоянии. */
    tell: (id, note) => wires.send(id, note),

    get people() {
      return people;
    },
    get host() {
      return host();
    },

    /** Впускать ли новых (во время партии — нет) и сколько всего мест. */
    seat(free, places) {
      open = free;
      limit = places;
      if (!free) {
        if (!crew.length) crew = people.map((one) => one.id);
        return;
      }
      crew = [];
      invite();
      people.forEach((one) => (one.name = naming(one.raw || one.name, one.id)));
    },

    /** За столом будут ровно эти люди { id, name }: кого сейчас нет, тех ждём, а остальным места нет. */
    gather(list) {
      people = list.map(({ id, name }) => people.find((one) => one.id === id) || newcomer(id, name));
      crew = list.map(({ id }) => id);
    },

    /** Человек ушёл сам или его убрал ведущий: тогда обратно с этим кодом нельзя. */
    remove(id, forever) {
      people = people.filter((one) => one.id !== id);
      if (forever) removed.push(id);
      invite();
      refused[id] = { why: forever ? 'removed' : 'left', seen: Date.now() };
      onPeople();
      send();
    },

    save: () => ({ code, removed, crew, people: people.map(({ id, name }) => ({ id, name })) }),

    /** forget — комнаты больше не будет: телефоны вернутся к вводу кода. */
    close(forget) {
      clearInterval(watch);
      clearInterval(beat);
      clearTimeout(queued);
      wires.close();
      if (forget) link.send({ s: Math.max(last + 1, Date.now()), tv: me, closed: true });
      setTimeout(() => link.close(), forget ? 400 : 0);
    },
  };
}
