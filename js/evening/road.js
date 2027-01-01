// Дорога на телевизоре: карта лежит на столе, а камера летает над ней — то за фишкой, то вверх, чтобы
// показать всё сразу.
//
// Карта нарисована один раз на большом холсте, а дальше её только двигает видеокарта: в каждом кадре
// меняется один transform. Фишки — готовые картинки, см. marathon/plane.js. Кубик рисует общий холст
// поверх страницы, и его камера совпадает с нашей, когда та стоит над столом на обычной высоте.

import { createFigure } from '../marathon/plane.js';
import { pawnOf } from '../dice/shapes.js';
import { power } from '../power.js';
import { paintMap } from './paint.js';

const TILT = 50; // наклон камеры в градусах
const FAR = 15; // расстояние до неё в ширинах кубика
const STEP = 1.2; // шаг между клетками — тоже в них
const EDGE = 1.9; // на сколько шагов холст выступает за крайние клетки
const PIXELS = [7e6, 7e6, 3e6], SIDE = 4096; // больше на холсте карты не нужно; у слабого телевизора — ещё меньше, см. power.js
const HOP = 0.3, TIME = 0.29; // прыжок: высота в шагах и секунды
const SIZE = 0.62; // ширина подставки фигурки в шагах
const CHASE = 0.26; // за сколько секунд камера почти догоняет фишку

const ease = (k) => (k < 0.5 ? 4 * k * k * k : 1 - (2 - 2 * k) ** 3 / 2);
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);

/** Из чего сложена фигурка игрока. */
export const figure = (shape, hue) => pawnOf(shape, hue, SIZE);

/**
 * root — слой под холстом с кубиками; frame() — куда смотрит камера: { x, y, unit, rect } — середина и
 * ширина кубика в пикселях и прямоугольник, в который должна уместиться вся карта.
 */
export function createRoad({ view, calm, root, frame }) {
  const [box, field, crowd, signs] = Array.from({ length: 4 }, () => document.createElement('div')), canvas = document.createElement('canvas');
  box.className = 'road';
  field.className = 'terrain';
  crowd.className = 'crowd';
  signs.className = 'terrain'; // тоже лежит на столе, но поверх фишек: стрелки на развилках
  field.append(canvas);
  box.append(field, crowd, signs);
  root.prepend(box);

  let map = null;
  let men = []; // фишки: { man, x, y, up, grow, squash, turn }
  let aim = { x: 0, y: 0, unit: 100 };
  let eye = { x: 0, y: 0, zoom: 1 }; // над какой точкой карты камера и во сколько раз она ближе обычного
  let far = { x: 0, y: 0, zoom: 0.4 }; // вид на всю карту
  let flight = null; // перелёт камеры: { from, to, start, time, done }
  let chase = null; // за кем камера следит: { i } или { x, y }
  let moves = []; // что движется: { step(секунд с начала) → закончилось ли, start }
  let beat = 0;
  let before = 0;

  const sin = Math.sin((TILT * Math.PI) / 180), cos = Math.cos((TILT * Math.PI) / 180);

  // ---------- Камера ----------

  /** Точка карты, поднятая на up шагов → место на экране и ширина шага там, в пикселях страницы. */
  function spot(x, y, up = 0) {
    const X = (x - eye.x) * STEP, Z = (y - eye.y) * STEP, H = up * STEP - 0.5;
    const k = (aim.unit * FAR) / (FAR / eye.zoom - H * sin - Z * cos);
    return { x: aim.x + X * k, y: aim.y + (Z * sin - H * cos) * k, size: STEP * k };
  }

  /** Пикселей в шаге, когда камера на обычной высоте. */
  const pixels = () => aim.unit * STEP;

  function look() {
    if (!map) return;
    // Тот же расчёт, что и в spot(), но сразу для всей плоскости: x и y — пиксели холста.
    const F = aim.unit * FAR, q = STEP / pixels(), left = (-map.width / 2 - EDGE - eye.x) * STEP, top = (-map.height / 2 - EDGE - eye.y) * STEP;
    const w0 = FAR / eye.zoom + 0.5 * sin - top * cos, wy = -q * cos;
    const m = [
      F * q, 0, 0, 0,
      aim.x * wy, aim.y * wy + F * q * sin, 0, wy,
      0, 0, w0, 0,
      aim.x * w0 + F * left, aim.y * w0 + F * (top * sin + 0.5 * cos), 0, w0,
    ].map((v) => (v / w0).toPrecision(9));
    field.style.transform = signs.style.transform = `matrix3d(${m.join(',')})`;
    men.forEach(set);
    if (road.onLook) road.onLook();
  }

  /** Камера, с которой видна вся карта. */
  function overall() {
    const { rect } = frame(), keep = eye;
    let zoom = 0.4, x = 0, y = 0;
    for (let i = 0; i < 8; i++) {
      eye = { x, y, zoom };
      const spots = [];
      map.spots.forEach(([a, b], k) => {
        const r = k ? 1.12 : 1.4; // вместе с названиями улиц
        spots.push(spot(a - r, b), spot(a + r, b), spot(a, b - r), spot(a, b + r + 0.2), spot(a, b, 1.1));
      });
      const xs = spots.map((p) => p.x), ys = spots.map((p) => p.y);
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], here = spot(x, y).size;
      x += ((x0 + x1) / 2 - (rect.left + rect.width / 2)) / here;
      y += ((y0 + y1) / 2 - (rect.top + rect.height / 2)) / here / sin;
      if (i < 7) zoom = Math.min(1, zoom * Math.min(rect.width / (x1 - x0), rect.height / (y1 - y0)));
    }
    far = { x, y, zoom };
    eye = keep;
  }

  /** Перелететь туда, где видно to: { x, y, zoom }. Если далеко, камера по пути поднимается повыше. */
  function fly(to, time) {
    if (flight) flight.done();
    chase = null;
    const from = Object.assign({}, eye), way = Math.hypot(to.x - from.x, to.y - from.y), goal = Object.assign({ zoom: 1 }, to);
    const rise = Math.min(1, Math.max(0, way - 5) / 14) * 0.45; // на столько камера поднимается по дороге
    const seconds = calm ? 0.01 : time || clamp(0.5 + way * 0.045 + Math.abs(Math.log(goal.zoom / from.zoom)) * 0.5, 0.6, 1.5);
    return new Promise((done) => {
      flight = { from, to: goal, rise, time: seconds, start: null, done };
      wake();
    });
  }

  function steer(now, passed) {
    if (flight) {
      const { from, to, rise, time } = flight;
      if (flight.start === null) flight.start = now;
      const t = Math.min(1, (now - flight.start) / 1000 / time), k = ease(t);
      const zoom = Math.exp(Math.log(from.zoom) + (Math.log(to.zoom) - Math.log(from.zoom)) * k - rise * Math.sin(Math.PI * k));
      eye = { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k, zoom };
      if (t >= 1) {
        const { done } = flight;
        flight = null;
        done();
      }
      return true;
    }
    if (!chase) return false;
    const goal = chase.i === undefined ? chase : men[chase.i], part = 1 - Math.exp(-passed / CHASE);
    const [dx, dy, dz] = [goal.x - eye.x, goal.y - eye.y, (chase.zoom || 1) - eye.zoom];
    eye = { x: eye.x + dx * part, y: eye.y + dy * part, zoom: eye.zoom + dz * part };
    return Math.abs(dx) + Math.abs(dy) + Math.abs(dz) > 0.002;
  }

  // ---------- Кадры ----------

  function wake() {
    if (beat || !map) return;
    before = performance.now();
    beat = requestAnimationFrame(tick);
  }

  function tick(now) {
    power.tick(now);
    const passed = Math.min(0.05, Math.max(0, now - before) / 1000);
    before = now;
    beat = requestAnimationFrame(tick);
    moves = moves.filter((one) => {
      if (one.start === null) one.start = now;
      return !one.step((now - one.start) / 1000);
    });
    const going = steer(now, passed);
    look();
    if (!going && !moves.length && !flight) {
      cancelAnimationFrame(beat);
      beat = 0;
    }
  }

  /** Движение на time секунд: draw(k) — каждый кадр, k от 0 до 1. */
  const animate = (time, draw) => new Promise((done) => {
    moves.push({
      start: null,
      step(t) {
        const k = calm ? 1 : Math.min(1, t / time);
        draw(k);
        if (k >= 1) done();
        return k >= 1;
      },
    });
    wake();
  });

  // ---------- Фишки ----------

  const set = (one) => one.man.put(one.x, one.y, one.up, { turn: one.turn, squash: one.squash, grow: one.grow * (1 + 0.45 * (1 - Math.min(1, eye.zoom))), fade: one.fade });

  /** Прыжок фишки i в точку [x, y]: high — высота в шагах. */
  function leap(i, [x, y], { time = TIME, high = HOP, spin = 0 } = {}) {
    const one = men[i], from = [one.x, one.y], GROUND = 0.14;
    return animate(time, (k) => {
      const u = clamp((k - GROUND) / (1 - 2 * GROUND), 0, 1), press = k < GROUND ? 1 - k / GROUND : k > 1 - GROUND ? (k - 1 + GROUND) / GROUND : 0;
      Object.assign(one, {
        x: from[0] + (x - from[0]) * u, y: from[1] + (y - from[1]) * u, up: 4 * u * (1 - u) * high,
        squash: k >= 1 ? 1 : (1 - 0.16 * press * press) * (1 + 0.08 * Math.sin(Math.PI * u)), turn: spin * 2 * Math.PI * ease(u),
      });
    });
  }

  const road = {
    box, field, signs, spot, fly, leap, animate, wake,

    /** Кубик падает на тот же стол: вернуть общей камере своё место, если её занимала мини-игра. */
    aim() {
      view.aim({ x: aim.x, y: aim.y, unit: aim.unit, far: FAR, tilt: TILT });
    },

    get eye() {
      return eye;
    },
    get far() {
      return far;
    },
    /** Середина карты на поле: в пикселях холста. Нужна тем, кто кладёт на поле свои метки. */
    place: (x, y) => [(x + map.width / 2 + EDGE) * pixels(), (y + map.height / 2 + EDGE) * pixels()],
    get step() {
      return pixels();
    },

    /** Положить на стол карту. */
    lay(next) {
      map = next;
      road.fit();
    },

    /** Нарисовать карту заново: первый раз, на другом языке или когда изменился экран. */
    fit() {
      if (!map) return;
      const next = frame();
      aim = { x: next.x, y: next.y, unit: next.unit };
      road.aim();
      const wide = (map.width + 2 * EDGE) * pixels(), tall = (map.height + 2 * EDGE) * pixels();
      const ratio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(power.pick(PIXELS) / (wide * tall)), SIDE / wide, SIDE / tall);
      canvas.width = Math.round(wide * ratio);
      canvas.height = Math.round(tall * ratio);
      canvas.style.width = `${wide}px`;
      canvas.style.height = `${tall}px`;
      const pen = canvas.getContext('2d'), k = pixels() * ratio;
      pen.setTransform(k, 0, 0, k, canvas.width / 2, canvas.height / 2);
      paintMap(pen, map, { scale: k });
      overall();
      men.forEach(({ man }) => man.dress());
      look();
    },

    /** Фигурки игроков: list — [{ shape, hue, name }]. */
    cast(list) {
      men.forEach(({ man }) => man.el.remove());
      const plane = { spot, get cell() { return pixels(); } };
      men = list.map(({ shape, hue, name }) => {
        const man = createFigure({ view, plane, parts: figure(shape, hue), tag: name, aim: () => ({ unit: pixels(), tilt: TILT, far: FAR / STEP }) });
        crowd.append(man.el);
        return { man, x: 0, y: 0, up: 0, squash: 1, turn: 0, grow: 1, fade: 1 };
      });
      look();
    },
    men: () => men,

    /** Поставить фишку сразу. */
    put(i, [x, y]) {
      Object.assign(men[i], { x, y, up: 0, squash: 1, turn: 0 });
      wake();
    },

    /** Камера следит за фишкой i или за точкой { x, y }; null — стоит на месте. */
    follow(next) {
      chase = next;
      wake();
    },

    /** Поставить камеру сразу. */
    stand(next) {
      flight = chase = null;
      eye = Object.assign({ zoom: 1 }, next);
      look();
    },

    /** Сейчас что-нибудь движется? */
    get busy() {
      return Boolean(flight || moves.length);
    },

    stop() {
      cancelAnimationFrame(beat);
      beat = 0;
      if (flight) flight.done();
      flight = chase = null;
      moves = [];
    },
  };
  return road;
}
