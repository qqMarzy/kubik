// GitHub Pages разрешает браузеру 10 минут показывать старые файлы. Здесь мы
// каждый раз спрашиваем у сервера свежие, поэтому обновление видно сразу.
// Нет сети или она еле дышит — берём последнюю сохранённую версию.
//
// Старые и новые файлы вместе не работают, поэтому решаем один раз, на самой странице: пришла
// свежая — дожидаемся свежими и остальных, а не пришла — всё остальное тоже из сохранённого.

const CACHE = 'kubik';
const PATIENCE = 4000; // столько ждём страницу…
const LONG = 25000; // …а столько — остальные файлы, раз она пришла

const behind = new Set(); // вкладки, которым досталась сохранённая страница

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  if (request.headers.has('range')) return; // видео браузер качает сам, кусками
  const opening = request.mode === 'navigate';
  event.respondWith(answer(request, opening, opening ? event.resultingClientId : event.clientId));
});

async function answer(request, opening, client) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(request);
  if (saved && !opening && behind.has(client)) return unstored(saved);

  const fresh = fetch(request, { cache: 'no-cache' }).then((response) => {
    if (!response.ok) return response;
    cache.put(request, response.clone());
    return unstored(response);
  });
  if (!saved) return fresh;
  const late = new Promise((done) => setTimeout(done, opening ? PATIENCE : LONG));
  const response = await Promise.race([fresh.catch(() => null), late]);
  if (response) return response;
  if (opening) behind.add(client);
  return unstored(saved);
}

// Просим браузер не запоминать ответ самому: иначе в следующий раз он возьмёт
// файл из своей памяти и сюда даже не заглянет.
function unstored(response) {
  const headers = new Headers(response.headers);
  headers.set('Cache-Control', 'no-store');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
