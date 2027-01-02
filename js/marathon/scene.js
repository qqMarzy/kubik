// Всё, чем пользуется половина мини-игры на телевизоре: место на экране, игроки и их плитки,
// часы, поле с фигурами и связь с телефонами. Закрыли сцену — и всё, что мини-игра завела,
// останавливается само.

import { createPlane } from './plane.js';
import { shuffle } from './plan.js';
import { center, pop, quake, squeeze } from '../motion.js';
import { panAt, sound } from '../sound/sound.js';
import { fx } from '../fx.js';
import { write } from '../art.js';

const SHORT = 7; // столько знаков поместится и на самой узкой плитке
const NEAR = 30; // сотых долей высоты экрана: ближе к краю всплывающее слово может не поместиться

/**
 * root — слой под сцену; players — [{ i, id, name, hue, on }]; seats — плитки игроков; fuse —
 * полоска времени; changed() — разослать телефонам новое; tell(i, записка) — шепнуть одному;
 * done(места) — мини-игра кончилась.
 */
export function createScene({ view, calm, root, players, seats, fuse, changed, tell, done }) {
  const timers = new Set();
  let closed = false;
  let burning = null; // сколько осталось времени: { end, over }
  let planes = [];

  const scene = {
    root, players, view, calm, sound, fx, changed, tell, center, pop, quake, squeeze, shuffle,
    n: players.length,

    /** Пикселей в сотой доле высоты телевизора: та же, что --u в css. */
    get u() {
      return Math.min(innerHeight / 100, innerWidth / 177.8);
    },

    random: (a, b) => a + Math.random() * (b - a),
    int: (a, b) => a + Math.floor(Math.random() * (b - a + 1)),
    pick: (list) => list[Math.floor(Math.random() * list.length)],
    clamp: (v, a, b) => Math.min(Math.max(v, a), b),
    pan: (x) => panAt(x),

    after(ms, fn) {
      const timer = setTimeout(() => {
        timers.delete(timer);
        if (!closed) fn();
      }, ms);
      timers.add(timer);
      return () => {
        clearTimeout(timer);
        timers.delete(timer);
      };
    },

    /** Подождать; если сцену закрыли, дальше не идём. */
    wait: (ms) => new Promise((go) => scene.after(ms, go)),

    /** Кусочек страницы внутри сцены. */
    add(html, into = root) {
      const box = document.createElement('div');
      box.innerHTML = html.trim();
      const el = box.firstElementChild;
      into.append(el);
      return el;
    },

    /** Полоска времени наверху: seconds секунд, потом over(). */
    timer(seconds, over = () => {}) {
      scene.calmFuse();
      const [bar] = fuse.children;
      fuse.classList.remove('away');
      const run = bar.animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], { duration: seconds * 1000, fill: 'forwards' });
      const stop = scene.after(seconds * 1000, () => {
        burning = null;
        fuse.classList.add('away');
        over();
      });
      burning = { end: Date.now() + seconds * 1000, stop, run };
    },

    /** Время больше не нужно. */
    calmFuse() {
      if (burning) {
        burning.stop();
        burning.run.cancel();
      }
      burning = null;
      fuse.classList.add('away');
    },

    /** Сколько секунд осталось. */
    get left() {
      return burning ? Math.max(0, (burning.end - Date.now()) / 1000) : 0;
    },

    /** Плитка игрока: value — что на ней написать, mood — '', 'out' (выбыл), 'lead' или 'done'. */
    seat(i, value, mood) {
      const seat = seats.children[i];
      if (!seat) return null;
      if (value !== undefined) {
        const el = seat.children[1], was = el.dataset.wrote;
        write(el, value);
        // Слово длиннее плитки мельчает. Короткое поместится и так, а мерить стоит времени: числа порой меняются каждый кадр.
        if (el.dataset.wrote !== was) {
          if (el.dataset.wrote.length > SHORT) squeeze(el);
          else if (el.style.fontSize) el.style.fontSize = '';
        }
      }
      if (mood !== undefined) seat.dataset.mood = mood;
      return seat;
    },

    /** Надпись, которая всплывает в точке экрана и тает: «+40», «−60». */
    float({ x, y }, text, good) {
      const el = scene.add(`<b class="float ${good ? 'good' : 'bad'}">${text}</b>`);
      // У самого края длинное слово ушло бы за экран. Ширину меряем только там: это стоит времени.
      const near = NEAR * scene.u, half = x < near || x > innerWidth - near ? el.offsetWidth / 2 + scene.u : 0;
      el.style.left = `${half ? Math.min(Math.max(x, half), innerWidth - half) : x}px`;
      el.style.top = `${y}px`;
      scene.after(1300, () => el.remove());
    },

    /** Ряд прямо над плитками: у каждого игрока своё место. html(игрок) — что там; возвращает места. */
    aloft(html = () => '') {
      const row = scene.add(`<div class="aloft of-${players.length}">${players.map((one) => `<div class="hue-${one.hue}">${html(one)}</div>`).join('')}</div>`);
      return Array.from(row.children);
    },

    /** Поле на столе: между верхом экрана и плитками. */
    plane(options) {
      const plane = createPlane(Object.assign({ view, root, rect: () => scene.field() }, options));
      planes.push(plane);
      return plane;
    },

    /** Свободное место экрана под поле; поля — в сотых долях высоты. */
    field({ side = 12, top = 5, bottom = 14 } = {}) {
      const { u } = scene, wide = Math.min(innerWidth, 177.8 * u) - 2 * side * u;
      return { left: (innerWidth - wide) / 2, top: top * u, width: wide, height: innerHeight - (top + bottom) * u };
    },

    /** Места игроков: 1 — первое, у равных одинаковые, 0 — не участвовал. */
    finish(places) {
      if (closed) return;
      scene.calmFuse();
      done(places);
    },

    layout: () => planes.forEach((plane) => plane.fit()),

    close() {
      closed = true;
      timers.forEach(clearTimeout);
      timers.clear();
      scene.calmFuse();
      planes = [];
      root.textContent = '';
    },
  };
  return scene;
}
