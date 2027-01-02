// Город на экране: доска кольцом и фигурки, которые по ней ходят. Правил здесь нет — только вид,
// поэтому доска одна и та же на телевизоре и на телефоне. Кольцо подстраивается под экран: на телевизоре оно
// широкое, на телефоне — высокое, а клеток в нём всегда сорок.

import { CELLS } from './city.js';
import { RIM, loadPictures, paintCity } from './paint.js';
import { createFigure, warp } from '../marathon/plane.js';
import { pawnOf } from '../dice/shapes.js';
import { power } from '../power.js';

const HALF_WAY = CELLS.length / 2;
const PIXELS = 5e6; // больше точек на холсте не нужно
const MAN = 0.44; // ширина подставки фигурки в клетках
const HOP = 0.42; // высота прыжка
const READABLE = 64; // пикселей в клетке: мельче названия районов не прочесть
const PALE = 0.5; // насколько видны фигурки тех, кто сейчас не ходит
const NAME = 13; // пикселей в имени над фигуркой: мельче не прочесть

const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const ease = (k) => (k < 0.5 ? 4 * k * k * k : 1 - (2 - 2 * k) ** 3 / 2);

/** Где стоят фигурки, когда их на клетке n: сдвиги от её угла. */
function crowd(n) {
  if (n < 2) return [[0.5, 0.7]];
  if (n === 2) return [[0.27, 0.7], [0.73, 0.7]];
  const back = Math.floor(n / 2), front = n - back, row = (k, z) => Array.from({ length: k }, (_, i) => [k < 2 ? 0.5 : 0.16 + (0.68 * i) / (k - 1), z]);
  return row(back, 0.42).concat(row(front, 0.8));
}

/** root — весь экран игры: доска ляжет под остальное. */
export function createBoard({ view, calm, root }) {
  const box = document.createElement('div'), canvas = document.createElement('canvas'), streets = document.createElement('div');
  box.className = 'city';
  streets.className = 'streets'; // фигурки: по порядку, от дальних к ближним
  box.append(canvas, streets);
  root.prepend(box);
  const pen = canvas.getContext('2d');

  let W = 14, D = 8; // клеток в ширину и в глубину
  let cell = 10; // пикселей в клетке посередине доски
  let scale = 1; // клетка в ширинах кубика
  let aim = null; // камера, см. render.js
  let state = CELLS.map(() => ({ hue: '', text: '', pawned: false, whole: false, level: 0 }));
  let men = []; // фигурки: { man, at, x, z, up, squash, turn }
  let marks = [];
  let moves = [];
  let beat = 0;

  // ---------- Где что ----------

  /** Угол клетки на доске. Старт — ближний левый угол, дальше против часовой стрелки. */
  function at(i) {
    const a = W - 1, b = D - 1;
    if (i <= a) return [i, b];
    if (i <= a + b) return [a, b - (i - a)];
    if (i <= 2 * a + b) return [a - (i - a - b), 0];
    return [0, i - 2 * a - b];
  }

  /** Место на доске, поднятое на up клеток → точка экрана и ширина клетки там. */
  function spot(x, z, up = 0) {
    const p = view.toScreen((x - W / 2) * scale, up * scale, (z - D / 2) * scale);
    return { x: p.x, y: p.y, size: p.size * scale };
  }

  const middle = (i, up = 0) => spot(at(i)[0] + 0.5, at(i)[1] + 0.5, up);

  /**
   * Уместить доску в прямоугольник экрана rect. unit — ширина кубика в пикселях, tilt — наклон камеры, far —
   * расстояние до неё в клетках. Возвращает камеру.
   */
  function fit(rect, { unit, tilt = 64, far = 36 }) {
    // Из всех колец на сорок клеток берём то, где клетка крупнее.
    const flat = Math.sin((tilt * Math.PI) / 180);
    let best = 0;
    for (let w = 8; w <= 14; w++) {
      const d = HALF_WAY + 2 - w, size = Math.min(rect.width / (w + 0.6), rect.height / ((d + 0.9) * flat));
      if (size > best) [best, W, D] = [size, w, d];
    }
    cell = best;
    let x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
    for (let i = 0; i < 6; i++) {
      scale = cell / unit;
      aim = { x, y, unit, far: far * scale, tilt };
      view.aim(aim);
      const [a, b, c, d] = [[-0.3, -0.3], [W + 0.3, -0.3], [W + 0.3, D + 0.45], [-0.3, D + 0.45]].map((p) => spot(...p));
      const top = Math.min(a.y, spot(W / 2, 0.42, 0.7).y), [x0, x1, y1] = [Math.min(a.x, d.x), Math.max(b.x, c.x), d.y];
      if (i < 5) cell *= Math.min(rect.width / (x1 - x0), rect.height / (y1 - top));
      x += rect.left + rect.width / 2 - (x0 + x1) / 2;
      y += rect.top + rect.height / 2 - (top + y1) / 2;
    }
    box.style.setProperty('--cell', `${cell.toFixed(1)}px`);
    box.style.setProperty('--tag', `${Math.max(NAME, cell * 0.27).toFixed(1)}px`);
    paint();
    men.forEach(({ man }) => man.dress());
    settle(true);
    marks.forEach(({ redraw }) => redraw());
    return aim;
  }

  // ---------- Доска ----------

  let fine = 1;

  function paint() {
    const ratio = Math.min(window.devicePixelRatio || 1, 3);
    // Клетка — целое число точек: иначе после перерисовки одной клетки по её краям останутся тонкие швы.
    fine = Math.max(8, Math.floor(Math.min(cell * ratio * 1.06, Math.sqrt(PIXELS / ((W + 2 * RIM) * (D + 2 * RIM))))));
    const edge = Math.round(RIM * fine), rim = edge / fine;
    canvas.width = W * fine + 2 * edge;
    canvas.height = D * fine + 2 * edge;
    canvas.style.transform = warp(canvas.width, canvas.height, [[-rim, -rim], [W + rim, -rim], [W + rim, D + rim], [-rim, D + rim]].map((p) => spot(...p)));
    pen.setTransform(fine, 0, 0, fine, edge, edge);
    paintCity(pen, { W, D, at, look, scale: fine, names: cell > READABLE });
  }

  const look = (i) => state[i];

  /** Что на клетках: list — на каждую { hue, text, pawned, whole, level }. Рисуем только то, что поменялось. */
  function show(list) {
    const fresh = list.map((one, i) => i).filter((i) => JSON.stringify(list[i]) !== JSON.stringify(state[i]));
    if (!fresh.length) return;
    state = list;
    if (!aim) return;
    paintCity(pen, { W, D, at, look, scale: fine, only: fresh });
  }

  // ---------- Фигурки ----------

  const plane = {
    spot,
    get cell() {
      return cell;
    },
  };

  /** Расставить фигурки по клеткам; now — сразу, а не плавно. */
  function settle(now, skip = -1) {
    men.forEach((one, i) => {
      if (one.gone || i === skip) return;
      const same = men.map((other, k) => k).filter((k) => !men[k].gone && men[k].at === one.at), [dx, dz] = crowd(same.length)[same.indexOf(i)], [x, z] = at(one.at);
      if (now) {
        Object.assign(one, { x: x + dx, z: z + dz, up: 0, squash: 1, turn: 0 });
        set(one);
      } else if (Math.hypot(one.x - x - dx, one.z - z - dz) > 0.02) slide(one, [x + dx, z + dz], 0.24, 0.12);
    });
  }

  function set({ man, x, z, up, squash, turn, fade }) {
    man.put(x, z, up, { squash, turn, fade });
    man.el.classList.toggle('low', z > D - 1 || z < 1);
  }

  function tick(now) {
    power.tick(now);
    moves = moves.filter((one) => {
      if (one.start === null) one.start = now;
      const k = calm ? 1 : Math.min(1, (now - one.start) / 1000 / one.time);
      one.draw(k);
      if (k >= 1) one.done();
      return k < 1;
    });
    beat = moves.length ? requestAnimationFrame(tick) : 0;
  }

  const animate = (time, draw) => new Promise((done) => {
    moves.push({ start: null, time, draw, done });
    if (!beat) beat = requestAnimationFrame(tick);
  });

  /** Прыжок фигурки в точку [x, z]. */
  function slide(one, [x, z], time, high, spin = 0) {
    const from = [one.x, one.z], GROUND = 0.14;
    return animate(time, (k) => {
      const u = clamp((k - GROUND) / (1 - 2 * GROUND), 0, 1), press = k < GROUND ? 1 - k / GROUND : k > 1 - GROUND ? (k - 1 + GROUND) / GROUND : 0;
      Object.assign(one, {
        x: from[0] + (x - from[0]) * u, z: from[1] + (z - from[1]) * u, up: 4 * u * (1 - u) * high,
        squash: k >= 1 ? 1 : (1 - 0.16 * press * press) * (1 + 0.08 * Math.sin(Math.PI * u)), turn: spin * 2 * Math.PI * ease(u),
      });
      set(one);
    });
  }

  const board = {
    box, spot, middle, fit, show, at,
    get cell() {
      return cell;
    },
    get aim() {
      return aim;
    },
    ready: loadPictures,

    /** Свободное место внутри кольца: прямоугольник на экране. */
    get inner() {
      // Под названиями районов тоже ничего не должно лежать.
      const [side, far, near] = cell > READABLE ? [1.5, 1.66, 1.5] : [1.35, 1.5, 1.35];
      const [a, b, c, d] = [[side, far], [W - side, far], [W - side, D - near], [side, D - near]].map((p) => spot(...p));
      const left = Math.max(a.x, d.x), right = Math.min(b.x, c.x);
      return { left, top: a.y, width: right - left, height: d.y - a.y };
    },

    /** Какая клетка под точкой экрана; −1 — никакая. */
    pick(x, y) {
      const p = view.spotAt(x, y), a = Math.floor(p.x / scale + W / 2), b = Math.floor(p.z / scale + D / 2);
      return CELLS.findIndex((one, i) => at(i)[0] === a && at(i)[1] === b);
    },

    /** Фигурки игроков: list — [{ shape, hue, name, at, gone }]. */
    cast(list) {
      men.forEach(({ man }) => man.el.remove());
      men = list.map(({ shape, hue, name = '', at: place, gone }) => {
        const man = createFigure({ view, plane, parts: pawnOf(shape, hue, MAN), tag: name, aim: () => ({ unit: cell, tilt: aim.tilt, far: aim.far / scale }) });
        if (gone) man.el.hidden = true;
        streets.append(man.el);
        return { man, at: place, gone, x: 0, z: 0, up: 0, squash: 1, turn: 0, fade: 1 };
      });
      settle(true);
    },
    men: () => men,

    /** Чей сейчас ход: над его фигуркой имя, а остальные бледнее. −1 — ничей. */
    spotlight(i) {
      men.forEach((one, k) => {
        const mine = k === i, fade = i < 0 || mine ? 1 : PALE;
        one.man.el.classList.toggle('named', mine);
        if (one.fade === fade) return;
        one.fade = fade;
        set(one);
      });
    },

    /** Фигурка i идёт на n клеток (меньше нуля — назад); step(k, клетка) — после каждого шага. */
    async walk(i, n, step = () => {}) {
      const one = men[i], size = CELLS.length, all = Math.abs(n), time = clamp(2.3 / all, 0.1, 0.21);
      for (let k = 1; k <= all; k++) {
        one.at = (one.at + Math.sign(n) + size) % size;
        if (k === 1) settle(false, i); // остальные на старой клетке встают посвободнее
        const last = k === all, same = last ? men.map((other, j) => j).filter((j) => !men[j].gone && men[j].at === one.at) : [i];
        if (last) settle(false, i);
        const [dx, dz] = crowd(same.length)[same.indexOf(i)], [x, z] = at(one.at);
        await slide(one, [x + dx, z + dz], time, HOP);
        step(k, one.at);
      }
    },

    /** Фигурка перелетает на клетку. */
    async fly(i, to) {
      const one = men[i];
      one.at = to;
      settle(false, i);
      const same = men.map((other, k) => k).filter((k) => !men[k].gone && men[k].at === to), [dx, dz] = crowd(same.length)[same.indexOf(i)], [x, z] = at(to);
      await slide(one, [x + dx, z + dz], 0.8, 2.2, 1);
    },

    /** Подпрыгнуть на месте. */
    jump: (i, high = 0.6) => slide(men[i], [men[i].x, men[i].z], 0.36, high),

    /** Игрок выбыл: фигурка исчезает. */
    leave(i) {
      const one = men[i];
      if (one.gone) return;
      one.gone = true;
      const el = one.man.el;
      animate(0.4, (k) => {
        el.style.opacity = String(1 - k);
        if (k >= 1) el.hidden = true;
      });
      settle(false);
    },

    /** Обвести клетки: name — класс рамки. Вернёт, как её убрать. */
    ring(cells, name = '') {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('class', `halo ${name}`);
      svg.setAttribute('aria-hidden', 'true');
      const one = {
        redraw() {
          svg.innerHTML = cells.map((i) => {
            const [x, z] = at(i), r = 0.16, points = [];
            [[0.99, 0.99, 0], [0.01, 0.99, 1], [0.01, 0.01, 2], [0.99, 0.01, 3]].forEach(([a, b, quarter]) => {
              for (let k = 0; k <= 5; k++) {
                const angle = ((quarter + k / 5) * Math.PI) / 2, p = spot(x + a + (a > 0.5 ? -r : r) + r * Math.cos(angle), z + b + (b > 0.5 ? -r : r) + r * Math.sin(angle));
                points.push(`${p.x.toFixed(1)} ${p.y.toFixed(1)}`);
              }
            });
            return `<path d="M${points.join('L')}Z" stroke-width="${(cell * 0.075).toFixed(1)}"/>`;
          }).join('');
        },
      };
      one.redraw();
      box.insertBefore(svg, streets);
      marks.push(one);
      return () => {
        marks = marks.filter((other) => other !== one);
        svg.remove();
      };
    },

    stop() {
      cancelAnimationFrame(beat);
      beat = 0;
      moves.forEach(({ done }) => done());
      moves = [];
    },
  };
  return board;
}
