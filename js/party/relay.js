// Связь через свой сервер, см. relay/. Сначала просьба впустить — обычный запрос, — а потом одно соединение WebSocket на
// всё. Кто мы и что нам можно, знает сервер. Страница помнит только свой пропуск и приходит с ним, пока её не узнают.
//
// Обрывов здесь не избежать: телефон блокируют, Wi-Fi моргает, сервер обновляется. Поэтому после каждого подключения всё
// важное говорим заново: телевизор — кто за столом, владелец — команды, на которые не было ответа. Повтор команды сервер
// узнаёт по номеру и второй раз не выполнит.

import { VERSION } from './code.js';

const SOON = 300, RARE = 15000; // мс до первой новой попытки и самая долгая пауза; каждая следующая вдвое дольше
const STEADY = 10000; // столько продержалось соединение — паузы считаем заново
const HOPE = 10000; // столько ждём ответа, когда просимся или подключаемся
const SILENCE = 10000; // столько сервер молчит — спрашиваем, на месте ли он…
const PATIENCE = 5000; // …и столько ждём ответа…
const WAKING = 2000; // …а если телефон только что разблокировали — столько
const AGAIN = 15000; // не впустили — просимся снова через столько…
const CALM = 60000; // …а если просились слишком часто — через столько
const HEAVY = 256 * 1024; // байт в очереди: сеть не справляется, следующее состояние скажет то же самое
// Сервер принимает от телевизора сорок записок в секунду, и куски картинки для других экранов — тоже записки. Поэтому они
// подождут, если понадобится: ход и ответ телефону важнее.
const RATE = 36, BURST = 60, SPARE = 12; // записок в секунду, сколько можно разом и сколько из них бережём для игры
const ROOM = 64 * 1024; // байт в очереди: столько картинки не задержит чужой ход

// Почему сервер закрыл соединение. Одни причины навсегда, после других приходим снова, остальное — просто обрыв.
const ENDS = { 4401: 'pass', 4403: 'kick', 4409: 'taken', 4410: 'gone', 4412: 'main', 4423: 'ban', 4426: 'old' };
const LATER = { 4400: AGAIN, 4413: AGAIN, 4429: 30000 };

const nothing = () => {};

/** Что значат части, написано в link.js. */
export function createRelay({ server, side, key, onRoom, onNote, onEnd, onChange, onDoor = nothing, onPeer = nothing, onOwner = nothing, onMain = nothing, onVote = nothing, onReply = nothing, onWait = nothing, onScreens = nothing, onAck = nothing, onPicture = nothing }) {
  const tv = side === 'tv', screen = side === 'screen';
  let { room, pass, id } = key; // наше место в комнате
  let outside = !pass || Boolean(key.code); // ещё не впустили. Пропуск есть, но набран код — вдруг он от другой комнаты
  let known = false; // сказали ли странице, что впустили
  let socket = null;
  let ready = false; // сервер нас узнал
  let over = false; // дальше пробовать незачем, см. onEnd
  let closed = false;
  let ending = false; // телевизор закрывает комнату насовсем
  let timer = 0; // новая попытка
  let pulse = 0; // проверка, на месте ли сервер
  let pause = SOON;
  let tries = 0; // какая попытка по счёту: ответ на прежнюю уже не нужен
  let since = 0; // когда подключились
  let heard = 0; // когда сервер последний раз подавал голос…
  let asked = 0; // …когда мы спросили, на месте ли он…
  let patience = PATIENCE; // …и сколько ждём
  let table = ''; // что телевизор в последний раз сказал о столе
  let term = 0; // номер смены владельца
  let n = 0; // номер последней команды
  let orders = []; // команды владельца, на которые ещё нет ответа
  let screens = []; // другие телевизоры: { id, no, on }; знают о них основной и владелец
  let tvs = 1; // сколько телевизоров может быть в комнате
  let purse = { left: BURST, at: 0 }; // сколько записок ещё можно

  const say = (note) => {
    if (!ready || socket.readyState !== 1) return false;
    purse = { left: spare() - 1, at: Date.now() };
    socket.send(typeof note === 'string' ? note : JSON.stringify(note));
    return true;
  };
  const spare = () => Math.min(BURST, purse.left + ((Date.now() - purse.at) / 1000) * RATE);

  // ---------- Войти и подключиться ----------

  async function request(path, note) {
    const stop = new AbortController(), late = setTimeout(() => stop.abort(), HOPE);
    try {
      return await (await fetch(server + path, { method: 'POST', body: JSON.stringify(note), signal: stop.signal })).json();
    } finally {
      clearTimeout(late);
    }
  }

  /** Попроситься: телевизор — в новую комнату, телефон и ещё один телевизор — туда, куда ведёт код. */
  async function ask() {
    const mine = ++tries;
    let answer;
    try {
      answer = tv
        ? await request('/v1/rooms', { v: VERSION })
        : await request('/v1/join', { v: VERSION, as: screen ? 'screen' : 'phone', code: key.code, ticket: key.ticket, mark: key.mark, room });
    } catch (e) {
      answer = { why: 'down' };
    }
    if (closed || mine !== tries) return;
    const { why } = answer;
    if (answer.pass) ({ room, pass, id } = answer);
    if (answer.pass || why === 'back') {
      outside = false;
      connect();
    } else if (why === 'none' || why === 'banned' || why === 'old') finish(why === 'banned' ? 'ban' : why);
    else if (why === 'closed' || why === 'busy' || why === 'full' || why === 'slow') {
      onWait(why);
      later(why === 'slow' ? CALM : AGAIN);
    } else retry(); // сервер не ответил
  }

  function connect() {
    const mine = ++tries;
    hang();
    try {
      socket = new WebSocket(`${server.replace(/^http/, 'ws')}/v1/room/${room}`);
    } catch (e) {
      retry();
      return;
    }
    const line = socket;
    line.onopen = () => line.send(JSON.stringify({ t: 'hello', v: VERSION, pass }));
    line.onmessage = ({ data }) => line === socket && hear(data);
    line.onclose = ({ code }) => line === socket && lose(code);
    timer = setTimeout(() => mine === tries && !ready && lose(0), HOPE);
  }

  /** Бросить соединение: что бы оно ещё ни сказало, это уже не к нам. */
  function hang() {
    clearTimeout(timer);
    clearTimeout(pulse);
    const line = socket;
    socket = null;
    if (!line) return;
    line.onopen = line.onmessage = line.onclose = null;
    try {
      line.close();
    } catch (e) {
      // Уже закрыто.
    }
  }

  /** Связи больше нет. code — что сказал сервер, 0 — просто оборвалось. */
  function lose(code) {
    if (ready && Date.now() - since > STEADY) pause = SOON;
    hang();
    if (ready) {
      ready = false;
      if (tv) gather([]); // картинку сейчас слать некому, а вернёмся — сервер назовёт всех заново
      onChange(0);
    }
    if (closed || over) return;
    if (ending && code === 4410) close();
    else if (ENDS[code]) finish(ENDS[code]);
    else if (LATER[code]) {
      if (code === 4400) console.warn('Сервер не понял записку');
      else onWait(code === 4413 ? 'full' : 'slow');
      later(LATER[code]);
    } else retry();
  }

  function finish(why) {
    tries++;
    over = true;
    hang();
    onEnd(why);
  }

  const start = () => (outside ? ask() : connect());

  function later(wait) {
    clearTimeout(timer);
    timer = setTimeout(start, wait);
  }

  /** Попробовать снова, каждый раз реже. Сдвиг случайный: после сбоя сервера все телефоны не придут в один миг. */
  function retry() {
    later(pause * (0.7 + Math.random() * 0.6));
    pause = Math.min(pause * 2, RARE);
  }

  // ---------- Что говорит сервер ----------

  const HEAR = {
    welcome(note) {
      const { role = 'phone' } = note;
      if (role !== { tv: 'main', screen: 'screen', pad: 'phone' }[side]) {
        finish(role); // пока нас не было, основным стал другой телевизор — или, наоборот, мы
        return;
      }
      clearTimeout(timer);
      ready = true;
      since = Date.now();
      ({ id } = note);
      if (!known) {
        known = true;
        onRoom({ room, pass, id });
      }
      if (ending) {
        say({ t: 'end' });
        return;
      }
      if (tv) {
        tvs = note.tvs || 1;
        HEAR.door(note);
        note.pads.forEach((pad) => onPeer(pad.id, pad.on, pad.out, ''));
        if (table) say(table);
      }
      gather(note.screens || []);
      own(note);
      n = Math.max(n, note.n || 0);
      HEAR.main({ id: note.main, on: note.on, swap: note.swap });
      orders.forEach(say);
      onChange(1);
      watch();
    },
    door: ({ code, ticket, hidden, shut }) => onDoor({ code, ticket, hidden, shut, tvs }),
    owner: ({ id: owner, term: next, why, wait }) => own({ owner, term: next, why, wait }),
    main: ({ id: who, on, swap = 0 }) => onMain(on, who, swap),
    pad: ({ id: pad, on, out = '', was = '' }) => onPeer(pad, on, out, was),
    msg: ({ d, from }) => onNote(d, from),
    vote: onVote,
    screen({ id: who, no, on, out, ack }) {
      if (ack !== undefined) onAck(who, ack);
      else gather(screens.filter((one) => one.id !== who).concat(out ? [] : { id: who, no, on }), { id: who, no, on });
    },
    re({ n: number, of, why = '', wait = 0 }) {
      const order = of ? { t: of } : orders.find((one) => one.n === number);
      if (!order) return; // о ней всё уже известно, см. own()
      orders = orders.filter((one) => one !== order);
      onReply(order, why, wait);
    },
    bye: ({ code }) => lose(code),
  };

  /** Какие ещё телевизоры есть в комнате. news — о каком из них новость. */
  function gather(list, news = null) {
    screens = list.sort((a, b) => a.no - b.no);
    onScreens(screens, news);
  }

  /** Сменился владелец — команды прежнего уже ни к чему, а у нового счёт свой. Если права он передал сам, это и есть ответ. */
  function own({ owner, term: next, why = '', wait = 0 }) {
    if (next !== term) {
      const stale = orders;
      orders = [];
      n = 0;
      term = next;
      stale.forEach((order) => onReply(order, order.t === 'give' && order.id === owner ? '' : 'owner', 0));
      if (!tv && screens.length) gather([]); // о других телевизорах сервер рассказывает только владельцу
    }
    onOwner({ id: owner, term, why, wait });
  }

  function hear(data) {
    heard = Date.now();
    asked = 0;
    if (data === 'pong') return;
    if (data[0] !== '{') {
      onPicture(data);
      return;
    }
    let note = null;
    try {
      note = JSON.parse(data);
    } catch (e) {
      return;
    }
    if (note && Object.prototype.hasOwnProperty.call(HEAR, note.t)) HEAR[note.t](note);
  }

  // ---------- На месте ли сервер ----------

  /** Молчит десять секунд — спрашиваем. Отвечает на это сама Cloudflare, комнату она не будит. */
  function watch() {
    clearTimeout(pulse);
    if (!ready) return;
    const now = Date.now();
    if (asked && now - asked >= patience) {
      lose(0);
      return;
    }
    if (!asked && now - heard >= SILENCE) check(PATIENCE);
    pulse = setTimeout(watch, (asked ? asked + patience : heard + SILENCE) - now);
  }

  function check(wait) {
    asked = Date.now();
    patience = wait;
    say('ping');
  }

  /** Телефон разблокировали или вернулась сеть: проверяем сразу, не дожидаясь таймеров. */
  function wake() {
    if (closed || over || document.visibilityState === 'hidden') return;
    if (ready) {
      check(WAKING);
      watch();
      return;
    }
    if (pause > SOON) {
      pause = SOON;
      later(0);
    }
  }

  document.addEventListener('visibilitychange', wake);
  window.addEventListener('online', wake);
  window.addEventListener('pageshow', wake);

  function close() {
    closed = true;
    ready = false;
    hang();
    document.removeEventListener('visibilitychange', wake);
    window.removeEventListener('online', wake);
    window.removeEventListener('pageshow', wake);
  }

  start();

  // ---------- Что можно сказать ----------

  /** Записка с содержимым d: от телефона — телевизору, от телевизора — тем, кого он назвал. */
  const post = (d, to) => socket && socket.bufferedAmount < HEAVY && say(to ? { t: 'msg', to, d } : { t: 'msg', d });

  return {
    /** Телевизор говорит только с теми, кого назвал. Кому есть что сказать отдельно, получает свою записку. */
    send(note, to, extras = {}) {
      if (!tv) {
        post(note);
        return;
      }
      const all = to.filter((one) => !extras[one]), brief = { s: note.s, v: note.v, tv: note.tv, people: [] };
      if (all.length) post(note, all);
      Object.keys(extras).forEach((one) => post(Object.assign({}, to.includes(one) ? note : brief, extras[one]), [one])); // кого нет за столом, тому остальное знать незачем
    },

    /** Кто за столом, идёт ли партия и кто уже доиграл здесь хотя бы одну: после обрыва скажем ещё раз, а просто так — нет. */
    table({ state, seats, played }) {
      const next = JSON.stringify({ t: 'table', state, seats, played });
      if (next === table) return;
      table = next;
      say(table);
    },

    /**
     * Кусок картинки для экранов to. heavy — может и подождать: такой уходит, только когда в очереди пусто. Вернёт, ушёл ли:
     * нет — пусть попробуют чуть позже.
     */
    picture(text, to, heavy = false) {
      if (!ready || socket.bufferedAmount > (heavy ? 0 : ROOM) || spare() < SPARE) return false;
      return say(`pic ${to.join()}\n${text}`);
    },
    /** Экран показал всё до куска k; 0 — картинка сбилась, нужна целиком. */
    ack: (k) => say({ t: 'ack', k }),

    /** Телефон замолчал: пусть сервер закроет его соединение. Пропуск действует, и он вернётся сам. */
    drop: (pad) => say({ t: 'drop', id: pad }),

    /** Телевизор молчит: сервер проверит это по своим часам. */
    quiet: () => say({ t: 'quiet' }),

    propose: (who) => say({ t: 'vote', term, id: who }),
    ballot: (vote, yes) => say({ t: 'ballot', vote, yes }),

    /** Команда владельца: give, kick, ban, unban, main, off — кому; code; hide и shut — да или нет. Повторим, пока не ответят. */
    order(t, more) {
      const note = Object.assign({ t, term, n: ++n }, more);
      orders.push(note);
      say(note);
    },

    /** Выйти самому: место свободно, а пропуск ещё пригодится. */
    leave() {
      say({ t: 'leave' });
      over = true;
    },

    /** Страницу закрывают. Она может и вернуться: тогда разбудит pageshow. */
    bye() {
      if (ready) lose(0);
    },

    /** «Играть здесь»: место открыли в другой вкладке, а мы забираем его обратно. */
    back() {
      over = false;
      pause = SOON;
      start();
    },

    /** Комнаты больше не будет. Нет связи — закроем, когда появится, но ждать этого вечно не станем. */
    end() {
      ending = true;
      if (ready) say({ t: 'end' });
      setTimeout(close, 60000);
    },

    close,
  };
}
