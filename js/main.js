// Запуск и переключение экранов:
//   #        главный: один кубик и вход в игры
//   #farkle  Фаркл на одном телефоне
//   #ludo    Лудо на одном телефоне
//   #tycoon  «Магнат» на одном телефоне
//   #tv      приставка, большой экран
//   #pad     телефон-джойстик: ввести код; #K7MP2X — сразу войти в комнату, #K7MP2X.билет — так ведёт QR-код

import { createRenderer } from './dice/render.js';
import { createHome } from './home.js';
import { createFarkle } from './farkle/screen.js';
import { createLudo } from './ludo/screen.js';
import { HUES } from './marathon/hues.js';
import { createTv } from './party/tv.js';
import { createPad } from './party/pad.js';
import { atHome, roomIn } from './party/link.js';
import { watched } from './party/mirror.js';
import { renew } from './games.js';
import { settings } from './settings.js';
import { safely, sweep, within } from './safe.js';
import { shade, stayAwake } from './awake.js';
import { power } from './power.js';
import { lang, t } from './lang.js';
import { mixPaints } from './repaint.js';
import './undo.js';

const root = document.documentElement;
const css = getComputedStyle(root);
const color = (name) => css.getPropertyValue(`--${name}`).trim();
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

const STUCK = 3; // секунд: дольше экран не закрывается — значит, застрял
const GAME = /\/js\/(farkle|ludo|tycoon|marathon|evening)\//; // ошибка пришла из самой игры, а не из звука или сети

const TV = /SMART-TV|SmartTV|Web0S|webOS\.TV|NetCast|HbbTV|BRAVIA|Android TV|Google ?TV|\bAFT[A-Z]|VIDAA|Viera|PhilipsTV|Roku/i;

function start() {
  mixPaints();
  power.start(TV.test(navigator.userAgent));
  const palette = { table: color('table'), shade: color('shade'), wave: color('wave'), body: color('die'), pip: color('pip'), one: color('one') };
  HUES.concat('olive', 'citron').forEach((name) => (palette[name] = color(name))); // фишки и другие фигуры
  const view = watched(createRenderer(document.getElementById('dice'), palette, { tv: TV.test(navigator.userAgent), onMove: shade }));
  const home = createHome({ view, calm });
  const farkle = build(createFarkle);
  const ludo = build(createLudo);
  const tv = build(createTv);
  const pad = build(createPad);
  let current = null;
  let tycoon = null; // «Магнат» большой и нужен не всем: он загрузится, когда его откроют
  let excuse = ''; // почему мы снова на главном экране, хотя открывали другой

  /** Собрать экран. Не собрался — остальным это не мешает, а сам он сломается, когда его откроют. */
  function build(create) {
    return safely(() => create({ view, calm })) || {
      enter: () => Promise.reject(new Error('Экран не собрался')),
      leave: () => null,
      layout() {},
    };
  }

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
    if (hash === '#pad' || roomIn(hash)) return pad;
    return home;
  }

  /** Загрузить «Магнат». Не вышло — остаёмся на главном экране. */
  async function openTycoon() {
    try {
      const { createTycoon } = await import('./tycoon/screen.js');
      tycoon = build(createTycoon);
    } catch (e) {
      if (renew()) return;
      excuse = t('Не получилось загрузить игру. Проверь интернет');
      location.hash = '';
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

  /** Уйти с экрана. Сломался или застрял — убираем его сами: следующий должен открыться в любом случае. */
  async function leave(screen) {
    let going = null;
    try {
      going = Promise.resolve(screen.leave(home.aim()));
      return await within(excuse ? 1 : STUCK, going); // сломанного долго не ждём
    } catch (error) {
      console.error(error);
      const open = Array.from(document.querySelectorAll('main.screen')).filter((el) => !el.hidden), show = (on) => open.forEach((el) => (el.hidden = !on));
      show(false);
      // Застрявший может закончить уходить, когда его уже открыли снова, и спрятать сам себя.
      if (going) going.then(() => current === screen && show(true), () => {});
      stayAwake(false);
      sweep();
      safely(() => view.draw({ dice: [] }));
      return null;
    }
  }

  /** Экран не открылся или сломался: уходим на главный и там говорим почему. Если это он сам, идти больше некуда. */
  function retreat(error) {
    if (!current || current === home) {
      crash(error);
      return;
    }
    console.error(error);
    excuse = t('Игра сломалась. Открой её ещё раз');
    location.replace('#');
  }

  function explain() {
    if (!excuse || current !== home) return;
    document.getElementById('note').textContent = excuse; // сменится с первым же броском
    excuse = '';
  }

  // Экраны передают друг другу кубик: большой уезжает к столу и становится одним
  // из шести, а на обратном пути снова вырастает. Переходы идут строго по очереди, и
  // сломанный экран её не обрывает.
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
      const from = current ? await leave(current) : null;
      current = next;
      if (next !== home) excuse = ''; // открываем другое: о прошлой неудаче говорить уже незачем
      root.classList.toggle('on-tv', next === tv);
      resize();
      // Кубики ещё летят, а нажимать уже можно: конца не ждём, но если экран не откроется, узнаем.
      const opening = next.enter(from);
      if (opening) opening.catch((error) => (current === next ? retreat(error) : console.error(error)));
    }).then(explain).catch(retreat);
  }

  // Бросок, полёт и ход идут цепочкой, и ждать её конца бывает некому. Оборвётся она посреди партии —
  // стол так и останется запертым. Приставка чинит себя сама, а с остальных экранов уходим на главный:
  // партия записана, и её можно продолжить.
  addEventListener('unhandledrejection', ({ reason }) => {
    if (!current || current === home || !GAME.test(reason && reason.stack)) return;
    if (current.mend) current.mend();
    else retreat(reason);
  });

  layout();
  view.onRestore(() => current && current.layout());
  if (window.ResizeObserver) new ResizeObserver(layout).observe(root);
  else addEventListener('resize', layout);
  // Видеокарта потеряла плоский холст — доску или карту — и вернула пустым: экран рисует всё заново.
  let healing = 0;
  document.addEventListener('contextrestored', () => {
    clearTimeout(healing);
    healing = setTimeout(layout, 50);
  }, true);
  addEventListener('hashchange', route);
  document.querySelectorAll('[data-settings]').forEach((button) => button.addEventListener('click', () => settings.open()));
  route();
  root.classList.add('ready');
  document.getElementById('trouble').hidden = true;
}

/** Дальше идти некуда: пусть хотя бы будет видно почему. */
function crash(error) {
  console.error(error);
  const home = document.getElementById('home');
  home.hidden = false;
  home.classList.remove('first');
  home.querySelector('nav').hidden = true; // играть всё равно не получится
  document.getElementById('note').textContent = t('Не получилось запустить игру в этом браузере');
  root.classList.remove('ready');
  window.onerror(String((error && error.message) || error), 'main.js', 0);
}

// Набрали адрес на пульте, и телевизор открыл его без https: таких страниц сервер приставки не слушает.
if (location.protocol === 'http:' && atHome(location.hostname)) location.replace(location.href.replace('http:', 'https:'));
else lang.start().then(start).catch(crash);

// Свежая версия при каждом открытии и игра без сети — см. sw.js.
if (location.protocol === 'https:' && navigator.serviceWorker) {
  try {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  } catch (e) {
    // Страница открыта во встроенном окне, где это запрещено: играть можно и так.
  }
}
