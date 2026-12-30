// Комната на телевизоре: кто за столом и что нажато на телефонах.
//
// Во что играют и чем кончился ход, решает только телевизор. Телефон присылает карточку «как меня зовут и что
// нажато», телевизор в ответ рассылает всем за столом полное состояние комнаты и игры. Потерялась записка — следующая
// принесёт то же самое, поэтому ни пропуски, ни порядок не страшны.
//
// Кто из телефонов кто, на связи ли он и кто из них владелец, говорит связь, см. link.js. Самим запискам здесь не верим.

import { listOf, text } from '../memory.js';
import { EDITION, createLink, fitsKey, strict } from './link.js';
import { createSeal, isKey } from './seal.js';
import { createSwitchboard } from './wire.js';
import { t } from '../lang.js';

const BEAT = 4000; // как часто напоминаем телефонам, что мы здесь
const BLINK = 3000; // соединение закрылось: телефоны часто теряют сеть на мгновение, столько молчим об этом
const GONE = 10500; // столько телефон молчит — он не на связи…
const FORGET = 40000; // …а столько — и до начала игры его место свободно
const NAME = 12; // букв в имени
const SOON = 20; // мс: несколько перемен подряд уходят одной запиской…
const LATER = 250; // …а ради реакций и салюта телефоны не торопим: их видно на телевизоре

// Телефоны бывают и чужие, а сервер отключает того, кто шлёт слишком часто, — телевизор тоже. Поэтому, сколько бы ни прислали
// нам, сами мы не частим.
const PACE = 30; // мс на каждую свою записку: сервер принимает сорок в секунду
const SPEED = 40; // нажатий в секунду с одного телефона: быстрее пальцы не умеют, остальные подождут
const CALM = 1000; // не чаще этого меняем имя и язык одного телефона и отвечаем тому, кого не посадили
const INVITES = 3000; // и не чаще этого тянем к нему прямой провод

/** Номер телефона. */
export const isId = (id) => text(id) && /^\w{4,24}$/.test(id);

/** Похожа ли на комнату запись о ней, см. save(), и на людей — список тех, кто в ней был. */
export const isCrowd = (people) => listOf(people, ({ id, name }) => isId(id) && text(name));
export const isRoom = ({ key, removed, crew, people, banned, played }) => fitsKey(key) && listOf(removed, isId) && listOf(crew, isId) && listOf(played, isId) && isCrowd(people) && isCrowd(banned);

/**
 * saved   — комната до перезагрузки страницы, см. save(); null — откроется новая;
 * compose — что ещё положить в состояние: { stage, game, options, play }; в play.own — личное: { номер телефона:
 *           что покажут только ему }, остальные его не прочтут;
 * onPeople() — кто-то пришёл, ушёл или пропал, сменился владелец; onAct(человек, нажатие);
 * onKeys(человек, рычаги) — где сейчас палец: их телефон шлёт потоком, пока идёт игра на ловкость;
 * onNewer(версия) — у телефона страница новее, чем здесь;
 * onDoor()    — код появился, сменился, скрыт или вход закрыт, см. door;
 * onVote(голосование) — см. link.js; onWait() — новые комнаты открывали слишком часто, сервер просит подождать;
 * onEnd(почему) — этой комнаты у нас больше нет;
 * onLink(n)   — сколько серверов на связи: 0 — телевизор без интернета;
 * onScreens, onAck — другие телевизоры, см. link.js.
 */
export function createRoom({ saved, compose, onPeople, onAct, onKeys, onNewer, onDoor, onVote, onWait, onEnd, onLink, onScreens, onAck }) {
  const me = Math.random().toString(36).slice(2, 10); // чтобы телефон заметил перезагрузку
  // После перезагрузки все заходят заново, это секунда, но порядок за столом остаётся прежним.
  const order = saved ? saved.people.map(({ id }) => id) : [];
  const removed = saved ? saved.removed : []; // кого убрали на прежней связи: с этим кодом они не вернутся
  const played = new Set(saved ? saved.played : []); // кто доиграл здесь хотя бы одну партию
  let banned = saved ? saved.banned : []; // { id, name }: сервер имён не знает
  let key = saved ? saved.key : {}; // чем вернуться в эту комнату, см. onRoom в link.js
  let door = null; // { code, ticket, hidden, shut }; null — сервер ещё не ответил
  let owner = { id: '', wait: 0 }; // кто владелец и ждём ли мы его
  let back = null; // { id, name }: вернулся тот, кого исключали; имя — прежнее
  let said = ''; // что об этом знает владелец
  let people = [];
  let refused = {}; // кого не посадили и почему
  let open = true; // во время игры новых не сажаем…
  let crew = saved ? saved.crew : []; // …но кто её начинал, может вернуться
  let limit = 6;
  let last = 0; // номер состояния: только растёт, даже после перезагрузки
  let queued = 0; // записка, которая вот-вот уйдёт, и во сколько
  let due = 0;
  let rest = 0; // раньше этого следующую не пошлём
  let linked = 0;
  let answers = {}; // ответы на приглашения к прямому проводу, см. wire.js
  const names = {}; // как звали тех, кого владелец убрал…
  const outs = new Set(); // …и их номера
  const comers = {}; // номер телефона → под каким номером его исключали
  const handled = {}; // …и последнее нажатие, которое мы сделали: помним, даже если места у него уже нет
  const sealing = createSeal(); // чем запечатываем личное

  const find = (id) => people.find((one) => one.id === id);

  const wires = createSwitchboard({
    onNote(id, note) {
      if (note.t) wires.send(id, { t: note.t, r: Date.now() }); // телефон сверяет часы
      const one = note.k && find(id);
      if (one) turn(one, note.k);
    },
  });

  const link = createLink({
    key,
    side: 'tv',
    onNote: receive,
    onRoom(next) {
      key = next;
    },
    onDoor(next) {
      door = next;
      onDoor();
      send();
    },
    onPeer,
    onOwner(next) {
      if (next.id !== owner.id) back = null; // эта новость была для прежнего
      owner = next;
      onPeople();
      tellTable();
      tellOwner();
      send();
    },
    onVote,
    onWait,
    onEnd,
    onScreens,
    onAck,
    onChange(n) {
      linked = n;
      // Связи не было у нас самих: телефоны ни при чём, отсчёт молчания для всех заново.
      if (n) people.forEach((one) => one.on && (one.seen = Date.now()));
      onLink(n);
      if (n) send();
    },
  });

  /** Рассылаем состояние через wait миллисекунд. */
  function send(wait = SOON) {
    const at = Math.max(Date.now() + wait, rest);
    if (queued && at >= due) return;
    clearTimeout(queued);
    due = at;
    queued = setTimeout(async () => {
      queued = 0;
      const seal = await sealing;
      last = Math.max(last + 1, Date.now());
      const acks = {}, pong = {}, extras = {}; // extras — что добавить кому-то одному
      people.forEach(({ id }) => (acks[id] = handled[id] || 0));
      people.forEach((one) => one.ping && (pong[one.id] = one.ping));
      people.forEach((one) => (one.ping = null));
      const add = (id, what) => (extras[id] = Object.assign({}, extras[id], what));
      if (!strict) Object.keys(refused).forEach((id) => add(id, { out: { [id]: refused[id].why } })); // на своём сервере — см. turnAway()
      Object.keys(answers).forEach((id) => add(id, { wires: { [id]: answers[id] } }));
      const note = Object.assign({
        s: last,
        v: EDITION,
        tv: me,
        key: seal ? seal.key : '',
        code: door && !door.hidden ? door.code : '',
        people: people.map(({ id, name, on }) => ({ id, name, on })),
        acks,
        pong,
      }, compose());
      if (note.play && note.play.own) {
        const { sealed, plain } = await hide(note.play.own, seal);
        note.play = Object.assign({}, note.play, { own: sealed });
        Object.keys(plain).forEach((id) => add(id, { play: Object.assign({}, note.play, { own: { [id]: plain[id] } }) }));
      }
      rest = Date.now() + PACE * (1 + Object.keys(extras).length);
      link.send(note, people.filter(({ on }) => on).map(({ id }) => id), extras);
    }, at - Date.now());
  }

  /**
   * Личное — каждому за столом под его ключом: записка одна на всех, но прочтёт свою часть только хозяин. Чей браузер
   * таких ключей не умеет, тому — открытым и отдельно, иначе не сыграть.
   */
  async function hide(own, seal) {
    const sealed = {}, plain = {}, ids = Object.keys(own);
    await Promise.all(people.filter(({ id }) => ids.includes(id)).map(async ({ id, key: theirs }) => {
      sealed[id] = ''; // ключа ещё не слышали: телефон увидит, что личное есть, и пришлёт его
      if (theirs === null) return;
      try {
        if (seal && theirs) sealed[id] = await seal.close(theirs, own[id]);
        else plain[id] = own[id];
      } catch (e) {
        plain[id] = own[id];
      }
    }));
    return { sealed, plain };
  }

  /** Серверу — кто за столом и впускать ли новых; кто на связи, он знает и сам. */
  function tellTable() {
    const ids = (list) => list.map(({ id }) => id);
    link.table({ state: !open ? 'busy' : people.length >= limit ? 'full' : 'open', seats: ids(people), here: ids(people.filter(({ on }) => on)), played: Array.from(played) });
  }

  /**
   * Владельцу — имена тех, кого он забанил и кто вернулся после исключения. Остальным это знать незачем. Одно и то же не
   * повторяем, разве что телефон владельца только что подключился: fresh.
   */
  function tellOwner(fresh = false) {
    const news = Object.assign({ banned }, back && { back }), text = JSON.stringify([owner.id, news]);
    if (!owner.id || (text === said && !fresh)) return;
    said = text;
    link.send(news, [owner.id]);
  }

  /**
   * stayed — страница у него так и была открыта: он не вошёл, а вернулся; key — открытый ключ, '' — у телефона его нет;
   * named, invited — когда меняли имя и тянули провод; spare — сколько нажатий сделаем сразу, acted — когда это считали.
   */
  const newcomer = (id, name = '') => ({ id, name, raw: null, lang: '', on: false, stayed: false, seen: Date.now(), lost: 0, keyed: 0, ping: null, key: null, named: 0, invited: 0, spare: 2 * SPEED, acted: Date.now() });

  /** За стол не посадили. Свой сервер передаст это ему одному, а прежняя связь — всем, вместе с состоянием. */
  function turnAway(id, why) {
    const now = Date.now(), { told = 0 } = refused[id] || {};
    refused[id] = { why, seen: now, told };
    if (!strict) send();
    else if (now - told >= CALM) {
      refused[id].told = now;
      link.send({ s: now, v: EDITION, tv: me, people: [], out: { [id]: why } }, [id]);
    }
  }

  /** Имя без лишних пробелов; двум Аням разные номера. */
  function naming(raw, id) {
    const name = String(raw || '').replace(/\s+/g, ' ').trim().slice(0, NAME) || t('Игрок');
    const taken = people.filter((one) => one.id !== id).map((one) => one.name.toLowerCase());
    for (let i = 1; ; i++) {
      const next = i === 1 ? name : `${name.slice(0, NAME - 2)} ${i}`;
      if (!taken.includes(next.toLowerCase())) return next;
    }
  }

  /** Место освободилось или партия кончилась: кого не посадили, пусть пробуют снова. */
  function invite() {
    Object.keys(refused).forEach((id) => refused[id].why !== 'removed' && delete refused[id]);
  }

  /** За столом что-то поменялось. */
  function changed() {
    tellTable();
    onPeople();
    send();
  }

  /** Человека за столом больше нет. why — что ему сказать, если он нас ещё слышит. */
  function dismiss(id, why) {
    people = people.filter((one) => one.id !== id);
    wires.drop(id);
    delete answers[id];
    invite();
    if (why) refused[id] = { why, seen: Date.now() };
    changed();
  }

  /** Сервер: телефон на связи, пропал или больше не наш. */
  function onPeer(id, on, out, was) {
    const one = find(id);
    if (one) one.lost = on ? 0 : one.lost || Date.now();
    if (was) comers[id] = was;
    if (!out) return;
    if (out !== 'left') {
      outs.add(id);
      if (one) names[id] = one.name;
    }
    const had = banned.find((other) => other.id === id);
    if (had) names[id] = had.name; // телевизор могли открыть заново
    if (out === 'ban' && !had) banned = banned.concat({ id, name: names[id] || '' });
    if (out !== 'ban' && had) banned = banned.filter((other) => other.id !== id);
    tellOwner();
    if (one) dismiss(id);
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
    if (Date.now() - one.invited < INVITES) return;
    one.invited = Date.now();
    const answer = await wires.answer(one.id, String(sdp));
    if (!answer) return;
    answers[one.id] = { n, sdp: answer };
    send();
    setTimeout(() => (answers[one.id] || {}).n === n && delete answers[one.id], 6000);
  }

  /** Карточка телефона id. Кто её прислал, сказала связь, поэтому назваться другим не выйдет. */
  function receive(card, id) {
    if (!card || !isId(id)) return;
    const now = Date.now();
    if (card.v > EDITION) onNewer(card.v);
    let one = find(id);
    let news = false;
    if (card.k) {
      if (one && one.on) turn(one, card.k);
      return;
    }

    if (!one) {
      if (card.bye) return;
      const why = removed.includes(id) ? 'removed' : !open && !crew.includes(id) ? 'busy' : people.length >= limit ? 'full' : '';
      if (why) {
        turnAway(id, why);
        return;
      }
      one = newcomer(id);
      people.push(one);
      const place = ({ id: who }) => (order.includes(who) ? order.indexOf(who) : order.length);
      people = people.map((who, i) => [who, i]).sort((a, b) => place(a[0]) - place(b[0]) || a[1] - b[1]).map(([who]) => who);
      news = true;
      if (names[comers[id]] !== undefined) {
        back = { id, name: names[comers[id]] };
        setTimeout(() => (back = null), 60000); // новость на минуту: дальше его плитку видят и так
      }
    }
    delete refused[id];

    if (card.bye) {
      if (!one.on) return;
      one.on = false;
      one.seen = now - GONE;
      changed();
      return;
    }
    one.seen = now;
    one.lost = 0;
    if (card.c) one.ping = [card.c, now];
    if (!one.on) {
      one.on = true;
      one.stayed = card.got > 0;
      news = true;
    }
    if ((one.raw !== card.name || one.lang !== card.lang) && now - one.named >= CALM) {
      one.named = now;
      news = news || one.lang !== card.lang;
      one.lang = card.lang;
      one.raw = card.name;
      const name = naming(card.name, id);
      news = news || name !== one.name;
      // Посреди партии имя на плитке не меняем: по нему все помнят, кто где.
      if (open || !one.name) one.name = name;
    }
    if (news) {
      tellTable();
      onPeople();
      tellOwner(id === owner.id);
    }
    const theirs = isKey(card.key) ? card.key : '', rekeyed = theirs !== one.key;
    one.key = theirs;

    one.spare = Math.min(2 * SPEED, one.spare + ((now - one.acted) / 1000) * SPEED);
    one.acted = now;
    const fresh = (Array.isArray(card.acts) ? card.acts : []).filter((act) => Array.isArray(act) && act[0] > (handled[id] || 0)).slice(0, Math.floor(one.spare)); // остальные телефон пришлёт снова
    one.spare -= fresh.length;
    for (const [n, act] of fresh) {
      handled[id] = n;
      if (act && act.do === 'wire') connect(one, act);
      else if (act && people.includes(one)) onAct(one, act);
    }
    if (news || rekeyed || fresh.length || card.got !== last) send(!news && !rekeyed && fresh.length && fresh.every(([, act]) => act && act.light) ? LATER : SOON);
  }

  // Кто давно молчит — не на связи. Если связи нет у самого телевизора, никого не виним.
  const watch = setInterval(() => {
    if (!linked) return;
    const now = Date.now();
    let news = false;
    for (const one of people) {
      if (!one.on || (now - one.seen <= GONE && !(one.lost && now - one.lost >= BLINK))) continue;
      one.on = false;
      news = true;
      if (!one.lost) link.drop(one.id); // замолчал, а соединение открыто: сервер об этом ещё не знает
    }
    const stay = open ? people.filter((one) => now - one.seen < FORGET || (one.id === owner.id && owner.wait)) : people;
    if (stay.length !== people.length) {
      people = stay;
      news = true;
    }
    Object.keys(refused).forEach((id) => now - refused[id].seen > GONE && delete refused[id]);
    if (news) changed();
  }, 500);
  const beat = setInterval(() => send(), BEAT);

  return {
    send,

    /** Шепнуть одному телефону по прямому проводу; нет провода — не страшно, главное есть в состоянии. */
    tell: (id, note) => wires.send(id, note),

    /** Кусок картинки другим телевизорам, см. relay.js; вернёт, ушёл ли. */
    picture: (...note) => link.picture(...note),
    /** Экран молчит: закрыть его соединение. Он вернётся сам. */
    drop: (id) => link.drop(id),

    /** Код на экране: { code, ticket, hidden, shut }; null — сервер ещё не ответил. */
    get door() {
      return door;
    },
    get people() {
      return people;
    },
    /** Владелец комнаты: он выбирает игру, начинает и заканчивает. */
    get host() {
      return owner.id;
    },
    /** Кого из владельцев сейчас ждём, пока он не вернётся. */
    get awaited() {
      return owner.wait ? find(owner.id) : null;
    },

    /** Впускать ли новых (во время партии — нет) и сколько всего мест. */
    seat(free, places) {
      open = free;
      limit = places;
      if (free) {
        crew = [];
        invite();
        people.forEach((one) => (one.name = naming(one.raw || one.name, one.id)));
      } else if (!crew.length) crew = people.map((one) => one.id);
      tellTable();
    },

    /** За столом будут ровно эти люди { id, name }: кого сейчас нет, тех ждём, а остальным места нет. Кого владелец убрал, не ждём. */
    gather(list) {
      people = list.filter(({ id }) => !outs.has(id)).map(({ id, name }) => find(id) || newcomer(id, name));
      crew = list.map(({ id }) => id);
      tellTable();
    },

    /** Партию доиграли до итога: теперь все, кто за столом, могут голосовать за владельца. Вернёт, есть ли среди них новые. */
    finish() {
      const fresh = people.filter(({ id }) => !played.has(id));
      if (!fresh.length) return false;
      fresh.forEach(({ id }) => played.add(id));
      tellTable();
      return true;
    },

    /** Человек ушёл сам. removes — его убрал ведущий: на прежней связи обратно с этим кодом нельзя. */
    remove(id, removes) {
      if (removes) removed.push(id);
      dismiss(id, removes ? 'removed' : 'left');
    },

    save: () => ({ key, removed, crew, banned, played: Array.from(played), people: people.map(({ id, name }) => ({ id, name })) }),

    /** Забрать комнату обратно, если её открыли в другой вкладке. */
    back: () => link.back(),

    /** Уходим нарочно: ждать нас незачем, и владелец может сразу продолжить на другом экране. */
    leave: () => strict && link.leave(),

    /** forget — комнаты больше не будет: телефоны вернутся к вводу кода. */
    close(forget) {
      clearInterval(watch);
      clearInterval(beat);
      clearTimeout(queued);
      wires.close();
      if (forget) link.end();
      else link.close();
    },
  };
}
