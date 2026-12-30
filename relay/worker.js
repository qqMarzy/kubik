// Сервер приставки на Cloudflare: вход. Проверяет, с нашего ли сайта пришли, не слишком ли часто и не слишком ли много
// прислали, а дальше дело за дверью и комнатой (door.js и room.js). Обе — объекты с памятью (Durable Objects): каждый
// существует в одном экземпляре и помнит своё, поэтому спора о том, кто есть кто, не бывает.
//
//   POST /v1/rooms          телевизор открывает новую комнату
//   POST /v1/join           телефон или ещё один телевизор просит впустить: код с экрана, а у камеры ещё и билет
//   wss  /v1/room/<адрес>   играть; пропуск — первым сообщением, а не в адресе: адреса попадают в журналы
//   GET  /health            жив ли сервер и его память
//
// Файлы игры на пробном сайте Cloudflare раздаёт сам, эти запросы сюда не доходят. Настройки — в wrangler.jsonc.
// Библиотек нет: код уходит на сервер как есть, и проверить его можно в Node, см. tools/check-relay.mjs. Старых
// телевизоров тут нет, поэтому новые слова языка разрешены — везде, кроме страницы, которую сервер отдаёт браузеру.

import { VERSION, isCode } from '../js/party/code.js';
import { createDoor } from './door.js';
import { createRoom } from './room.js';

const SITES = ['https://qqmarzy.github.io']; // чьи страницы слушаем кроме тех, что лежат рядом с сервером
const SMALL = 512; // просьба впустить больше не бывает

const digest = async (text) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))), (byte) => byte.toString(16).padStart(2, '0')).join('');

/** Позвать дверь или комнату. Не ответила — ошибка, а не молчание. */
async function call(stub, what, note) {
  const answer = await stub.fetch(`https://kubik/${what}`, { method: 'POST', body: JSON.stringify(note) });
  if (!answer.ok) throw new Error(`${what}: ${answer.status}`);
  return answer.json();
}

/** Записи объекта: несколько вещей разом ложатся одной записью. */
const storeOf = ({ storage }) => ({
  get: (name) => storage.kv.get(name),
  put: (things) => storage.transactionSync(() => Object.keys(things).forEach((name) => storage.kv.put(name, things[name]))),
  wipe: () => storage.deleteAll(),
});

/** Дверь: одна на каждый код. */
export class Door {
  constructor(ctx, { ROOM }) {
    this.door = createDoor({ store: storeOf(ctx), now: Date.now, digest, admit: (room, ask) => call(ROOM.get(ROOM.idFromString(room)), 'admit', ask) });
  }

  async fetch(request) {
    const what = new URL(request.url).pathname.slice(1);
    return Response.json(await this.door[what](await request.json()));
  }
}

/** Комната: одна на каждый телевизор. Соединения держит платформа, поэтому в тишине комната спит, а они остаются. */
export class Room {
  constructor(ctx, { DOOR, SCREENS }) {
    this.ctx = ctx;
    this.known = new WeakMap();
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong')); // отвечает сама платформа, комнату не будит
    const ask = (what) => (code, note) => call(DOOR.get(DOOR.idFromName(code)), what, note);
    this.room = createRoom({
      address: ctx.id.toString(),
      store: storeOf(ctx),
      now: Date.now,
      wake: (at) => (at ? ctx.storage.setAlarm(at) : ctx.storage.deleteAlarm()),
      lines: () => ctx.getWebSockets().map((socket) => this.line(socket)),
      doors: { claim: ask('claim'), tell: ask('tell'), drop: ask('drop') },
      digest,
      tvs: SCREENS,
    });
  }

  /** Соединение глазами комнаты, см. room.js. */
  line(socket) {
    if (!this.known.has(socket)) {
      const { ctx } = this;
      let who = socket.deserializeAttachment() || {};
      this.known.set(socket, {
        get who() {
          return who;
        },
        set who(next) {
          socket.serializeAttachment((who = next));
        },
        heard: () => Number(ctx.getWebSocketAutoResponseTimestamp(socket)),
        send(text) {
          try {
            socket.send(text);
          } catch (error) {
            // Уже закрыто: платформа скажет об этом сама.
          }
        },
        close(code) {
          try {
            socket.close(code);
          } catch (error) {
            // Закрылось раньше нас.
          }
        },
      });
    }
    return this.known.get(socket);
  }

  async fetch(request) {
    const what = new URL(request.url).pathname.slice(1);
    if (request.headers.get('Upgrade') !== 'websocket') return Response.json(await this.room[what === 'open' ? 'open' : 'admit'](await request.json()));
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    this.room.enter(this.line(server));
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(socket, data) {
    return this.room.hear(this.line(socket), data);
  }

  webSocketClose(socket) {
    this.room.left(this.line(socket));
    try {
      socket.close(); // ответить на прощание, если мы ещё не прощались
    } catch (error) {
      // Прощались.
    }
  }

  webSocketError(socket) {
    this.room.left(this.line(socket));
  }

  alarm() {
    return this.room.alarm();
  }
}

// ---------- Вход ----------

/** С нашего ли сайта: страница с чужого сюда не попросится. Чужую программу это не остановит, от неё — пропуска и лимиты. */
function ours(request) {
  const from = request.headers.get('Origin');
  return Boolean(from) && (SITES.includes(from) || from === new URL(request.url).origin);
}

/** Сеть, из которой пришли: адрес IPv4 или первые 64 бита IPv6 — столько обычно у одной квартиры. */
function netOf(request) {
  const from = request.headers.get('CF-Connecting-IP') || '';
  if (!from.includes(':')) return from;
  const [head, tail] = from.split('::'), left = head ? head.split(':') : [], right = tail ? tail.split(':') : [];
  const all = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return all.slice(0, 4).map((part) => parseInt(part, 16).toString(16)).join(':');
}

/** Не кончился ли лимит. Счёт у Cloudflare приблизительный и свой в каждом городе: он тормозит, а не запрещает. */
async function allows(limiter, key) {
  try {
    return (await limiter.limit({ key })).success;
  } catch (error) {
    return true; // счётчик сломался — играть можно и без него: деньги бережёт предел расходов, а комнату — её собственные лимиты
  }
}

const reply = (request, body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': request.headers.get('Origin') || '', Vary: 'Origin' } });

/** Прочитать просьбу; null — это не она. */
async function read(request) {
  if (Number(request.headers.get('Content-Length')) > SMALL || !request.body) return null;
  const decoder = new TextDecoder();
  let text = '';
  for await (const part of request.body) { // размер могли и не назвать: лишнего не читаем
    text += decoder.decode(part, { stream: true });
    if (text.length > SMALL) return null;
  }
  try {
    const note = JSON.parse(text);
    return note && typeof note === 'object' ? note : null;
  } catch (error) {
    return null;
  }
}

async function openRoom(request, env, { v }) {
  if (v !== VERSION) return { why: 'old' };
  if (!(await allows(env.OPENINGS, netOf(request)))) return { why: 'slow' };
  return call(env.ROOM.get(env.ROOM.newUniqueId()), 'open', {});
}

async function join(request, env, { v, as, code, mark, ticket, room }) {
  if (v !== VERSION) return { why: 'old' };
  if (!['phone', 'screen'].includes(as) || !isCode(code) || !/^[\w-]{16,64}$/.test(mark)) return { why: 'none' };
  const net = netOf(request);
  // Билет не угадать, поэтому камере частый перебор кодов рядом не мешает. А набранных руками кодов в минуту — немного,
  // и ещё меньше, когда в этом городе их вдруг набирает слишком много сетей разом.
  if (ticket) {
    if (!(await allows(env.TICKETS, net))) return { why: 'slow' };
  } else if (!(await allows(env.CODES, net)) || (!(await allows(env.TOWN, 'all')) && !(await allows(env.STRICT, net)))) return { why: 'slow' };
  return call(env.DOOR.get(env.DOOR.idFromName(code)), 'knock', { as, code, mark, ticket: String(ticket || ''), room: String(room || '') });
}

/** Соединение: адрес комнаты знают только впущенные, а выдуманный не подойдёт ни к одной. */
async function connect(request, env, address) {
  if (request.headers.get('Upgrade') !== 'websocket') return new Response('Здесь только WebSocket', { status: 426 });
  if (!(await allows(env.TICKETS, netOf(request)))) return new Response('Слишком часто', { status: 429 });
  let id;
  try {
    id = env.ROOM.idFromString(address);
  } catch (error) {
    return new Response('Такой комнаты нет', { status: 404 });
  }
  return env.ROOM.get(id).fetch(request);
}

// ---------- Жив ли сервер ----------

const PATIENCE = 3000; // столько ждём объект, мс
const FRESH = 10000; // столько верим прошлой проверке: иначе частыми вопросами съели бы бесплатный лимит

/** Крошечный объект с памятью: считает проверки. На таких же объектах стоят двери и комнаты. */
export class Pulse {
  constructor({ storage }) {
    this.storage = storage;
  }

  async fetch() {
    const n = ((await this.storage.get('n')) || 0) + 1;
    await this.storage.put('n', n); // пока запись не ляжет на диск, Cloudflare придержит и ответ
    return Response.json({ n });
  }
}

let last = null; // прошлая проверка памяти

/** Живы ли объекты. У каждого центра данных свой: он создаётся рядом с тем, кто спросил первым. */
async function beat(env, place) {
  const time = Date.now();
  if (last && time - last.time < FRESH) return last;
  let n = 0, why = '', timer;
  try {
    const late = new Promise((_, no) => (timer = setTimeout(no, PATIENCE, new Error('объект молчит'))));
    const answer = await Promise.race([env.PULSE.get(env.PULSE.idFromName(place)).fetch('https://pulse/'), late]);
    n = (await answer.json()).n;
  } catch (error) {
    why = String((error && error.message) || error);
  }
  clearTimeout(timer);
  return (last = { time, n, why, ms: Date.now() - time });
}

// Только свои стили и ни одного скрипта: страница должна открыться на любом телевизоре.
const HEADERS = {
  'Cache-Control': 'no-store',
  Vary: '*', // такой ответ не возьмёт в запас и sw.js: мёртвый сервер не должен выглядеть живым
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
};

async function health(request, env) {
  const { colo: place = '—', timezone: zone = 'UTC' } = request.cf || {}, { id = '', timestamp: born = '' } = env.BUILD || {};
  const { n, ms, why } = await beat(env, place), ok = !why, now = new Date();
  const init = { status: ok ? 200 : 503, headers: HEADERS };
  if (!(request.headers.get('Accept') || '').includes('text/html')) return Response.json({ ok, n, ms, why, place, build: id, born, now }, init);
  return new Response(page({ ok, n, ms, why, place, born, now, zone }), Object.assign({}, init, { headers: Object.assign({ 'Content-Type': 'text/html; charset=utf-8' }, HEADERS) }));
}

const safe = (text) => text.replace(/[&<>"]/g, (sign) => `&#${sign.charCodeAt(0)};`);
const DAY = { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' };

/** Время по часам того, кто спросил: пояс подсказал Cloudflare. Незнакомый пояс — не повод ломать страницу. */
function clock(date, zone, how) {
  try {
    return new Date(date).toLocaleString('ru-RU', Object.assign({ timeZone: zone }, how));
  } catch (error) {
    return clock(date, 'UTC', how);
  }
}

/** Ответ для человека: читается с трёх метров. Стили — для телевизоров 2020 года, как и вся игра. */
function page({ ok, n, ms, why, place, born, now, zone }) {
  const about = [`Центр данных ${place}`, Date.parse(born) > 0 ? `Код от ${clock(born, zone, DAY)}` : '', `Сейчас ${clock(now, zone, { timeStyle: 'medium' })}`].filter(Boolean);
  return `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <title>Кубик: ${ok ? 'сервер работает' : 'сервер работает не весь'}</title>
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <style>
    html, body { height: 100%; margin: 0; }
    body { display: flex; background: #5c4d6d; color: #d9cfe3; font: 18px/1.45 system-ui, sans-serif; font-size: calc(10px + 2vmin); text-align: center; }
    main { margin: auto; padding: 5vmin; }
    h1 { margin: 0 0 0.4em; color: #f4f2f6; font-size: 2.2em; line-height: 1.15; }
    h1::before { content: ''; display: block; width: 0.8em; height: 0.8em; margin: 0 auto 0.5em; border-radius: 50%; background: ${ok ? '#b8b42d' : '#d2553d'}; }
    p { margin: 0 0 0.6em; }
    .about { font-size: 0.8em; opacity: 0.8; }
    a { display: inline-block; margin: 1em 0.4em 0; padding: 0.6em 1.1em; border-radius: 0.6em; background: #66781f; color: #fff; text-decoration: none; }
    a:focus { outline: 4px solid #fff; }
  </style>
</head>
<body>
  <main>
    <h1>${ok ? 'Сервер работает' : 'Сервер отвечает, а память нет'}</h1>
    <p>${ok ? `Память тоже: запись № ${n} за ${ms} мс` : `Причина: ${safe(why)}`}</p>
    <p class="about">${about.map(safe).join('<br>')}</p>
    <a href="/health">Проверить ещё раз</a><a href="/">Открыть игру</a>
  </main>
</body>
</html>`;
}

const ASKS = { '/v1/rooms': openRoom, '/v1/join': join };
const ROOM = /^\/v1\/room\/(\w{1,80})$/;

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url), { method } = request, only = (allowed) => new Response(`Здесь только ${allowed}`, { status: 405, headers: { Allow: allowed } });
    if (pathname === '/health') return method === 'GET' || method === 'HEAD' ? health(request, env) : only('GET, HEAD');
    const ask = ASKS[pathname], [, room] = pathname.match(ROOM) || [];
    if (!ask && !room) return new Response('Такого адреса здесь нет', { status: 404, headers: { 'Cache-Control': 'no-store' } });
    if (method !== (ask ? 'POST' : 'GET')) return only(ask ? 'POST' : 'GET');
    if (!ours(request)) return new Response('Только для «Кубика»', { status: 403 });
    try {
      if (room) return await connect(request, env, room);
      const note = await read(request);
      return note ? reply(request, await ask(request, env, note)) : reply(request, { why: 'none' }, 400);
    } catch (error) {
      return reply(request, { why: 'down' }, 503); // дверь или комната не ответила: страница попросит снова сама
    }
  },
};
