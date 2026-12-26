// Запуск и переключение экранов:
//   #        главный: один кубик и вход в игры
//   #farkle  Фаркл на одном телефоне
//   #ludo    Лудо на одном телефоне
//   #tycoon  «Магнат» на одном телефоне
//   #tv      приставка, большой экран
//   #pad     телефон-джойстик: ввести код; #123456 — сразу войти в комнату

import { createRenderer } from './dice/render.js';
import { createHome } from './home.js';
import { createFarkle } from './farkle/screen.js';
import { createLudo } from './ludo/screen.js';
import { HUES } from './marathon/hues.js';
import { createTv } from './party/tv.js';
import { createPad } from './party/pad.js';
import { renew } from './games.js';
import { settings } from './settings.js';
import { shade } from './awake.js';
import { lang, t } from './lang.js';
import { mixPaints } from './repaint.js';
import './undo.js';

const root = document.documentElement;
const css = getComputedStyle(root);
const color = (name) => css.getPropertyValue(`--${name}`).trim();
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

const TV = /SMART-TV|SmartTV|Web0S|webOS\.TV|NetCast|HbbTV|BRAVIA|Android TV|Google ?TV|\bAFT[A-Z]|VIDAA|Viera|PhilipsTV|Roku/i;

function start() {
  mixPaints();
  const palette = { table: color('table'), shade: color('shade'), wave: color('wave'), body: color('die'), pip: color('pip'), one: color('one') };
  HUES.concat('olive', 'citron').forEach((name) => (palette[name] = color(name))); // фишки и другие фигуры
  const view = createRenderer(document.getElementById('dice'), palette, { tv: TV.test(navigator.userAgent), onMove: shade });
  const home = createHome({ view, calm });
  const farkle = createFarkle({ view, calm });
  const ludo = createLudo({ view, calm });
  const tv = createTv({ view, calm });
  const pad = createPad({ view, calm });
  let current = null;
  let tycoon = null; // «Магнат» большой и нужен не всем: он загрузится, когда его откроют

  // Телевизор сразу открывает приставку: набирать адрес подлиннее на пульте — мука.
  if (TV.test(navigator.userAgent)) {
    root.classList.add('tv-set');
    if (!location.hash) history.replaceState(null, '', '#tv');
  }

  function pick() {
    const { hash } = location;
    if (hash === '#farkle') return farkle;
    if (hash === '#ludo') return ludo;
    if (hash === '#tycoon') return tycoon || openTycoon;
    if (hash === '#tv') return tv;
    if (hash === '#pad' || /^#\d{6}$/.test(hash)) return pad;
    return home;
  }

  /** Загрузить «Магнат». Не вышло — остаёмся на главном экране. */
  async function openTycoon() {
    try {
      const { createTycoon } = await import('./tycoon/screen.js');
      tycoon = createTycoon({ view, calm });
    } catch (e) {
      if (!renew()) location.hash = '';
    }
  }

  function resize() {
    const width = root.clientWidth, height = root.clientHeight;
    // Сотая доля высоты телевизора: от неё считаются все размеры приставки.
    root.style.setProperty('--u', `${Math.min(height / 100, width / 177.8)}px`);
    view.resize({ width, height, bleed: parseFloat(color('bleed')) });
  }

  function layout() {
    resize();
    if (current) current.layout();
  }

  // Экраны передают друг другу кубик: большой уезжает к столу и становится одним
  // из шести, а на обратном пути снова вырастает. Переходы идут строго по очереди.
  let queue = Promise.resolve();
  function route() {
    queue = queue.then(async () => {
      let next = pick();
      if (next === openTycoon) {
        await openTycoon();
        next = pick();
        if (next === openTycoon) return;
      }
      if (next === current) {
        if (next.follow) next.follow();
        return;
      }
      settings.close();
      const from = current ? await current.leave(home.aim()) : null;
      current = next;
      root.classList.toggle('on-tv', next === tv);
      resize();
      next.enter(from);
    });
  }

  layout();
  view.onRestore(() => current && current.layout());
  if (window.ResizeObserver) new ResizeObserver(layout).observe(root);
  else addEventListener('resize', layout);
  addEventListener('hashchange', route);
  document.querySelectorAll('[data-settings]').forEach((button) => button.addEventListener('click', () => settings.open()));
  route();
  root.classList.add('ready');
  document.getElementById('trouble').hidden = true;
}

lang.start().then(start).catch((error) => {
  console.error(error);
  const home = document.getElementById('home');
  home.hidden = false;
  home.classList.remove('first');
  home.querySelector('nav').hidden = true; // играть всё равно не получится
  document.getElementById('note').textContent = t('Не получилось запустить игру в этом браузере');
  window.onerror(error.message, 'main.js', 0);
});

// Свежая версия при каждом открытии и игра без сети — см. sw.js.
if (location.protocol === 'https:' && navigator.serviceWorker) {
  try {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  } catch (e) {
    // Страница открыта во встроенном окне, где это запрещено: играть можно и так.
  }
}
