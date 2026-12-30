// Сервер «Кубика» на Cloudflare. Пока умеет одно — сказать, жив ли он: GET /health.
//
// Запрос приходит в центр данных рядом с человеком, а там же живут объекты с памятью (Durable
// Objects): на втором шаге такой объект будет у каждой комнаты. /health проверяет всё, на чём
// комнаты будут стоять, разом: ответил сам сервер, ответил объект, и запись легла на диск.
//
// Файлы игры на пробном сайте Cloudflare раздаёт сам, эти запросы сюда не доходят. Настройки — в
// wrangler.jsonc. Библиотек нет: код уходит на сервер как есть, и проверить его можно в Node,
// см. tools/check.mjs. Старых телевизоров тут нет, поэтому новые слова языка разрешены — везде,
// кроме страницы, которую сервер отдаёт браузеру.

const PATIENCE = 3000; // столько ждём объект, мс
const FRESH = 10000; // столько верим прошлой проверке: иначе частыми вопросами съели бы бесплатный лимит

/** Крошечный объект с памятью: считает проверки. */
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

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname !== '/health') return new Response('Такого адреса здесь нет', { status: 404, headers: { 'Cache-Control': 'no-store' } });
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Здесь только GET', { status: 405, headers: { Allow: 'GET, HEAD' } });
    return health(request, env);
  },
};
