// Понарошечный Cloudflare для проверок: ровно столько, сколько нужно серверу приставки из relay/. Часы здесь свои, и двигает
// их сама проверка: трое суток тишины проходят мгновенно. Объекты с памятью засыпают, падают и просыпаются, как настоящие,
// а записки приходят в том порядке, в каком их послали.
//
// Здесь видны ошибки в наших правилах. Ошибки в том, что мы знаем о Cloudflare, видны только на пробном сайте.

import { createHash } from 'node:crypto';

const IDLE = 10000; // мс тишины, после которых Cloudflare усыпляет объект
const AGAIN = 2000; // объект упал на будильнике: Cloudflare позвонит снова через столько

class Dead extends Error {} // объект упал или уснул, а его прежний код ещё пытается что-то дописать

process.on('unhandledRejection', (error) => {
  if (!(error instanceof Dead)) throw error;
});

/** Часы стоят, пока их не подвинут. Пока они здесь, их слушаются и таймеры страниц. */
export function createClock() {
  const real = { setTimeout, clearTimeout, setInterval, clearInterval }, { now } = Date;
  const dues = new Map(), queue = [];
  let time = now(), last = 0, busy = 0;

  const clock = {
    get time() {
      return time;
    },

    /** Сделать через ms, а если есть every — то и дальше так же часто. Вернёт номер, чтобы передумать. */
    after(ms, what, every = 0) {
      dues.set(++last, { at: time + Math.max(0, ms || 0), what, every });
      return last;
    },
    cancel: (id) => void dues.delete(id),

    /** Сделать, как только дойдёт очередь. */
    soon: (what) => void queue.push(what),

    /** Дело, которого надо дождаться: пока оно не кончится, часы стоят. */
    async during(job) {
      busy++;
      try {
        return await job();
      } finally {
        busy--;
      }
    },

    /** Дождаться всего, что уже началось. */
    async settle() {
      for (let calm = 0; calm < 2; calm++) {
        if (queue.length || busy) calm = -1;
        while (queue.length) queue.shift()();
        await new Promise((done) => setImmediate(done));
      }
    },

    /** Прошло столько миссекунд: по порядку случилось всё, чему пора. */
    async pass(ms) {
      const till = time + ms;
      await clock.settle();
      for (let jobs = 0; ; jobs++) {
        if (jobs > 1e5) throw new Error('Время не идёт: кто-то без конца заводит таймер или будильник');
        let next = 0;
        dues.forEach(({ at }, id) => at <= till && (!next || at < dues.get(next).at) && (next = id));
        if (!next) break;
        const due = dues.get(next);
        time = Math.max(time, due.at);
        if (due.every) due.at += due.every;
        else dues.delete(next);
        due.what();
        await clock.settle();
      }
      time = till;
    },

    /** Вернуть настоящие часы. */
    stop() {
      Object.assign(globalThis, real);
      Date.now = now;
      delete performance.now;
    },
  };

  Object.assign(globalThis, {
    setTimeout: (what, ms, ...more) => clock.after(ms, () => what(...more)),
    setInterval: (what, ms, ...more) => clock.after(ms, () => what(...more), Math.max(1, ms)),
    clearTimeout: clock.cancel,
    clearInterval: clock.cancel,
  });
  Date.now = performance.now = () => time;
  return clock;
}

/** server — relay/worker.js, settings — разобранный relay/wrangler.jsonc: лимиты и имена объектов берём из него. */
export function createCloud(server, settings, clock) {
  const objects = new Map(), plain = { Response: globalThis.Response };
  let bomb = null; // { kind, left }: какой объект упадёт и через сколько своих записей
  let deaf = () => false; // до кого не дозваться

  // ---------- Соединения ----------

  /** Один конец провода. Оборвали молча (mute) — ни одна сторона об этом не знает. */
  class End {
    readyState = 1;
    mute = false;

    send(data) {
      if (this.readyState !== 1) throw new Error('Соединение закрыто');
      this.carry(() => this.other.readyState === 1 && this.other.take(data));
    }

    close(code = 1005) {
      if (this.readyState !== 1) return;
      this.readyState = 2;
      this.carry(() => this.other.shut(code));
    }

    /** Закрыла другая сторона или ответила на наше прощание. */
    shut(code) {
      if (this.readyState === 3) return;
      if (this.readyState === 1) this.carry(() => this.other.shut(code));
      this.readyState = 3;
      this.bye(code);
    }

    carry(what) {
      clock.soon(() => !this.mute && !this.other.mute && what());
    }
  }

  /** Конец у страницы: такой же, как WebSocket в браузере. */
  class Outer extends End {
    take(data) {
      if (this.onmessage) this.onmessage({ data });
    }

    bye(code) {
      if (this.onclose) this.onclose({ code });
    }
  }

  /** Конец у объекта: его можно пометить, и пометка переживёт сон. */
  class Inner extends End {
    serializeAttachment(value) {
      this.mark = structuredClone(value);
    }

    deserializeAttachment() {
      return structuredClone(this.mark) || null;
    }

    take(data) {
      const { reply } = this.object;
      if (reply && data === reply.request) {
        this.answered = new Date(clock.time); // ответила сама платформа: объект об этом не узнает
        this.object.pings++;
        this.send(reply.response);
      } else run(this.object, (code) => code.webSocketMessage(this, data));
    }

    bye(code) {
      if (this.object.lines.delete(this)) run(this.object, (one) => one.webSocketClose(this, code, '', true));
    }
  }

  globalThis.WebSocketPair = class {
    constructor() {
      Object.assign(this, { 0: new Outer(), 1: new Inner() });
      this[0].other = this[1];
      this[1].other = this[0];
    }
  };
  globalThis.WebSocketRequestResponsePair = class {
    constructor(request, response) {
      Object.assign(this, { request, response });
    }
  };
  // Ответ 101 с соединением внутри умеет только Cloudflare.
  globalThis.Response = class extends plain.Response {
    constructor(body, init = {}) {
      super(body, init.status === 101 ? {} : init);
      if (init.webSocket) this.webSocket = init.webSocket;
    }
  };
  // Отпечаток тот же, но сразу: так порядок событий не зависит от того, чем занят процессор. Остальное настоящее, но часы ждут.
  crypto.subtle.digest = async (_, data) => createHash('sha256').update(data).digest();
  const slow = ['generateKey', 'exportKey', 'importKey', 'deriveKey', 'encrypt', 'decrypt'];
  slow.forEach((name) => {
    const real = crypto.subtle[name];
    crypto.subtle[name] = (...args) => clock.during(() => real.apply(crypto.subtle, args));
  });

  // ---------- Объекты с памятью ----------

  /** Диск и будильник переживают всё, соединения — только сон, а сам код — ничего. */
  function objectOf(kind, name) {
    const key = `${kind} ${name}`;
    if (!objects.has(key)) objects.set(key, { kind, name, disk: new Map(), alarm: null, lines: new Set(), code: null, life: null, heard: 0, reply: null, writes: 0, calls: 0, rings: 0, pings: 0 });
    return objects.get(key);
  }

  function setAlarm(object, at) {
    if (object.alarm) clock.cancel(object.alarm.id);
    object.alarm = at ? { at, id: clock.after(at - clock.time, () => ring(object)) } : null;
  }

  /** Что объект видит вокруг себя. Упавшему и уснувшему не ответит уже ничего. */
  function contextOf(object) {
    const life = (object.life = {}), { disk } = object;
    let whole = false; // несколько записей ложатся одной
    const own = (what) => (...args) => {
      if (object.life !== life) throw new Dead();
      return what(...args);
    };
    const wrote = () => {
      if (whole) return;
      object.writes++;
      if (bomb && bomb.kind === object.kind && !--bomb.left) {
        crash(object);
        throw new Dead();
      }
    };
    const get = own((name) => structuredClone(disk.get(name))), put = own((name, value) => {
      disk.set(name, structuredClone(value));
      wrote();
    });
    return {
      id: { toString: () => object.name },
      storage: {
        kv: { get, put },
        get: async (name) => get(name),
        put: async (name, value) => put(name, value),
        transactionSync: own((what) => {
          whole = true;
          what();
          whole = false;
          wrote();
        }),
        setAlarm: own(async (at) => setAlarm(object, at)),
        deleteAlarm: own(async () => setAlarm(object, 0)),
        deleteAll: own(async () => {
          disk.clear();
          setAlarm(object, 0);
          wrote();
        }),
      },
      acceptWebSocket: own((end) => object.lines.add(Object.assign(end, { object }))),
      getWebSockets: own(() => Array.from(object.lines)),
      setWebSocketAutoResponse: own((pair) => (object.reply = pair)),
      getWebSocketAutoResponseTimestamp: own((end) => end.answered || null),
    };
  }

  /** Разбудить. Молчал десять секунд — успел уснуть, и память у него пустая. */
  function wake(object) {
    if (clock.time - object.heard >= IDLE) sleep(object);
    object.heard = clock.time;
    return (object.code = object.code || new server[object.kind](contextOf(object), env));
  }

  const sleep = (object) => (object.code = object.life = null);

  function crash(object) {
    sleep(object);
    object.lines.forEach((end) => {
      end.readyState = 3;
      end.carry(() => end.other.shut(1006));
    });
    object.lines.clear();
  }

  /** Событие для объекта. Упал посреди дела — дальше для него ничего нет, и ответа не будет. */
  const run = (object, job, what = 'calls') => clock.during(async () => {
    object[what]++;
    try {
      return await job(wake(object));
    } catch (error) {
      if (!(error instanceof Dead)) throw error;
      return undefined;
    }
  });

  async function ring(object) {
    object.alarm = null;
    const done = await run(object, async (code) => (await code.alarm(), true), 'rings');
    if (!done && !object.alarm) setAlarm(object, clock.time + AGAIN);
  }

  async function visit(object, what, init) {
    const request = typeof what === 'string' ? { url: what, headers: new Map(), json: async () => JSON.parse(init.body) } : what;
    if (deaf(object.kind, new URL(request.url).pathname.slice(1))) throw new Error('Объект не отвечает');
    const answer = await run(object, (code) => code.fetch(request));
    if (!answer) throw new Error('Объект упал');
    return answer;
  }

  // ---------- Настройки ----------

  function namespace(kind) {
    const given = new Set(), id = (name) => ({ toString: () => name });
    return {
      idFromName: id,
      newUniqueId() {
        const name = createHash('sha256').update(crypto.randomUUID()).digest('hex');
        given.add(name);
        return id(name);
      },
      idFromString(name) {
        if (!given.has(name)) throw new TypeError('Такого адреса никто не выдавал');
        return id(name);
      },
      get: (one) => ({ fetch: (what, init) => visit(objectOf(kind, String(one)), what, init) }),
    };
  }

  /** У настоящего счёт приблизительный, у нас точный. */
  function limiter({ limit, period }) {
    let from = 0, seen = new Map();
    return {
      async limit({ key }) {
        if (clock.time - from >= period * 1000) (from = clock.time), (seen = new Map());
        seen.set(key, (seen.get(key) || 0) + 1);
        return { success: seen.get(key) <= limit };
      },
    };
  }

  const env = Object.assign({}, settings.vars);
  settings.durable_objects.bindings.forEach(({ name, class_name: kind }) => (env[name] = namespace(kind)));
  settings.ratelimits.forEach(({ name, simple }) => (env[name] = limiter(simple)));

  const all = (kind) => Array.from(objects.values()).filter((object) => object.kind === kind);

  return {
    /** Запрос страницы из сети net. */
    fetch(path, { net = '192.0.2.1', origin = 'https://kubik.test', method = 'GET', body, headers = {} } = {}) {
      const request = new Request(`https://kubik.test${path}`, { method, body, headers: Object.assign({ 'CF-Connecting-IP': net }, origin && { Origin: origin }, headers) });
      return clock.during(() => server.default.fetch(request, env)).catch((error) => new plain.Response(String(error), { status: 500 }));
    },

    sleep: () => all('Room').forEach(sleep),
    /** Будильник позвонил лишний раз: Cloudflare обещает «хотя бы однажды». */
    ring: () => Promise.all(all('Room').map((object) => run(object, (code) => code.alarm(), 'rings'))),
    crash: (kind = 'Room') => all(kind).forEach(crash),
    /** Объект kind упадёт сразу после своей n-й записи; 0 — передумали. */
    fuse: (n, kind = 'Room') => (bomb = n ? { kind, left: n } : null),
    /** Не дозваться: test(какой объект, что просят) — да или нет. Без test всё снова на связи. */
    deafen: (test = () => false) => (deaf = test),

    /** Что лежит на диске: пустых не считаем. */
    stored: (kind) => all(kind).filter(({ disk }) => disk.size).map(({ name, disk }) => ({ name, data: Object.fromEntries(disk) })),
    /** Сколько было запросов и записок к объектам (calls), вопросов «на месте ли ты» (pings), будильников (rings) и записей на диск (writes). */
    count: (kind, what = 'calls') => all(kind).reduce((sum, object) => sum + object[what], 0),

    close() {
      globalThis.Response = plain.Response;
      ['digest', ...slow].forEach((name) => delete crypto.subtle[name]);
    },
  };
}

/**
 * Понарошечный браузер, один на все страницы: сеть, вкладка и события окна для js/party/. Чьё это соединение, узнаём по
 * пропуску. Вернёт { cut(пропуск, молча), dark — у кого сети нет совсем, alive(пропуск), wake(), close() }.
 */
export function createBrowser(cloud, clock) {
  const kept = {}, names = ['window', 'document', 'location', 'fetch', 'WebSocket', 'addEventListener', 'removeEventListener'];
  names.forEach((name) => (kept[name] = globalThis[name]));
  const listeners = [], sockets = new Set(), dark = new Set(), net = '198.51.100.7'; // все из одной квартиры
  const events = {
    addEventListener: (what, run) => void listeners.push([what, run]),
    removeEventListener: (what, run) => void listeners.splice(listeners.findIndex((one) => one[0] === what && one[1] === run), 1),
  };

  Object.assign(globalThis, events, {
    window: globalThis,
    document: Object.assign({ visibilityState: 'visible' }, events),
    location: { search: '?relay=new', hostname: 'localhost', origin: 'https://kubik.test' },
    fetch: (url, { method, body }) => cloud.fetch(url.replace('https://kubik.test', ''), { method, body, net }),

    /** Соединение страницы: пока сервер не ответил, оно только открывается. */
    WebSocket: class {
      readyState = 0;
      bufferedAmount = 0;

      constructor(url) {
        clock.during(async () => {
          const { webSocket: line } = await cloud.fetch(url.replace('wss://kubik.test', ''), { headers: { Upgrade: 'websocket' }, net });
          if (this.readyState) return line && line.close();
          if (!line) return this.shut(1006);
          sockets.add(this);
          this.line = line;
          line.onmessage = (event) => this.onmessage && this.onmessage(event);
          line.onclose = ({ code }) => this.shut(code);
          this.readyState = 1;
          if (this.onopen) this.onopen();
          return undefined;
        });
      }

      send(data) {
        if (this.readyState !== 1) return;
        const { t, pass } = data[0] === '{' ? JSON.parse(data) : {};
        if (t === 'hello') this.pass = pass;
        if (dark.has(this.pass)) this.line.mute = true;
        this.line.send(data);
      }

      close() {
        if (this.readyState === 1) this.line.close();
        if (this.readyState < 2) this.readyState = 2;
      }

      shut(code) {
        this.readyState = 3;
        sockets.delete(this);
        if (this.onclose) this.onclose({ code });
      }
    },
  });

  return {
    dark,
    /** Обрыв: соединение закрылось или, если молча, — ни одна сторона об этом не знает. */
    async cut(pass, silent) {
      sockets.forEach((socket) => {
        if (socket.pass !== pass) return;
        if (silent) socket.line.mute = true;
        else {
          socket.line.close();
          socket.shut(1006);
        }
      });
      await clock.settle();
    },
    /** Есть ли у этой страницы живое соединение: не то, что она сама о нём думает. */
    alive: (pass) => Array.from(sockets).some((socket) => socket.pass === pass && socket.readyState === 1 && !socket.line.mute),
    /** Все телефоны разблокировали, и сеть вернулась. */
    async wake() {
      listeners.slice().forEach(([what, run]) => what === 'online' && run());
      await clock.settle();
    },
    close: () => names.forEach((name) => (globalThis[name] = kept[name])),
  };
}
