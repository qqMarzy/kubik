// GitHub Pages разрешает браузеру 10 минут показывать старые файлы. Здесь мы
// каждый раз спрашиваем у сервера свежие, поэтому обновление видно сразу.
// Нет сети или она еле дышит — берём последнюю сохранённую версию.

const CACHE = 'kubik';
const PATIENCE = 4000;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  if (request.headers.has('range')) return; // видео браузер качает сам, кусками
  event.respondWith(answer(request));
});

async function answer(request) {
  const cache = await caches.open(CACHE);
  const fresh = fetch(request, { cache: 'no-cache' }).then((response) => {
    if (!response.ok) return response;
    cache.put(request, response.clone());
    return unstored(response);
  });
  const saved = await cache.match(request);
  if (!saved) return fresh;
  const late = new Promise((done) => setTimeout(done, PATIENCE));
  return Promise.race([fresh, late]).then(
    (response) => response || unstored(saved),
    () => unstored(saved),
  );
}

// Просим браузер не запоминать ответ самому: иначе в следующий раз он возьмёт
// файл из своей памяти и сюда даже не заглянет.
function unstored(response) {
  const headers = new Headers(response.headers);
  headers.set('Cache-Control', 'no-store');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
