// Запуск и переключение экранов: главный (#) и мини-игры (#farkle).

import { createRenderer } from './dice/render.js';
import { createHome } from './home.js';
import { createFarkle } from './farkle/screen.js';

const root = document.documentElement;
const css = getComputedStyle(root);
const color = (name) => css.getPropertyValue(`--${name}`).trim();
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

function start() {
  const view = createRenderer(document.getElementById('dice'), {
    table: color('table'),
    shade: color('shade'),
    wave: color('wave'),
    body: color('die'),
    pip: color('pip'),
    one: color('one'),
  });
  const home = createHome({ view, calm });
  const farkle = createFarkle({ view, calm });
  let current = null;

  function layout() {
    view.resize({ width: root.clientWidth, height: root.clientHeight, bleed: parseFloat(color('bleed')) });
    current?.layout();
  }

  // Экраны передают друг другу кубик: большой уезжает к столу и становится одним
  // из шести, а на обратном пути снова вырастает. Переходы идут строго по очереди.
  let queue = Promise.resolve();
  function route() {
    queue = queue.then(async () => {
      const next = location.hash === '#farkle' ? farkle : home;
      if (next === current) return;
      const from = await current?.leave(home.aim());
      current = next;
      next.enter(from);
    });
  }

  layout();
  view.onRestore(() => current?.layout());
  new ResizeObserver(layout).observe(root);
  addEventListener('hashchange', route);
  route();
}

try {
  start();
} catch (error) {
  console.error(error);
  const home = document.getElementById('home');
  home.hidden = false;
  home.classList.remove('first');
  home.querySelector('nav').hidden = true; // играть всё равно не получится
  document.getElementById('note').textContent = 'Кубику нужен браузер поновее: с поддержкой WebGL 2';
}

// Свежая версия при каждом открытии и игра без сети — см. sw.js.
if (location.protocol === 'https:') {
  try {
    navigator.serviceWorker?.register('sw.js').catch(() => {});
  } catch {
    // Страница открыта во встроенном окне, где это запрещено: играть можно и так.
  }
}
