// Поле Лудо на экране: доска, клетки и фишки, которые по ним ходят. Правил здесь нет — только
// вид, поэтому поле одно и то же на телевизоре, на общем телефоне и на джойстике.
//
// Доска лежит под холстом обычной картинкой (SVG), а нарисована так, как её видит камера.
// Поэтому объёмные фишки стоят ровно на клетках, и тени от них ложатся куда нужно.

import { createCrew, HEIGHT } from './crew.js';
import { HOUSES, LAST, TRACK, TRAIL, YARD, YARDS, spotOf } from './field.js';

export const COLORS = ['green', 'blue', 'yellow', 'red']; // цвета углов по часовой стрелке, как в css/style.css

const EDGE = 0.95; // на сколько клеток доска выступает за дорожку
const PLATE = [-0.62, 1.87]; // от края до края площадки, где ждут фишки
const DISC = 0.4; // радиус кружка-клетки
const THICK = 0.2, CHIP = 0.055; // толщина доски и кружков
const FINGER = 34; // пикселей: палец толстый, фишку ищем с запасом

const round = (v) => v.toFixed(1);

/** Дуга из точек: четверть круга вокруг [x, y], начиная с четверти quarter. */
const bend = (x, y, r, quarter) => Array.from({ length: 9 }, (_, i) => {
  const a = ((quarter + i / 8) * Math.PI) / 2;
  return [x + r * Math.cos(a), y + r * Math.sin(a)];
});

/** Квадрат от a до b со скруглёнными углами. */
const square = (a, b, r) => [].concat(bend(b - r, b - r, r, 0), bend(a + r, b - r, r, 1), bend(a + r, a + r, r, 2), bend(b - r, a + r, r, 3));

const circle = ([x, y], r) => Array.from({ length: 36 }, (_, i) => {
  const a = (i / 36) * 2 * Math.PI;
  return [x + r * Math.cos(a), y + r * Math.sin(a)];
});

const quarterTurn = (points, times) => points.map(([x, y]) => {
  for (let i = 0; i < times; i++) [x, y] = [10 - y, x];
  return [x, y];
});

/** root — слой во весь экран игры, в нём появится доска. */
export function createBoard({ view, calm, root }) {
  const box = document.createElement('div');
  box.className = 'board';
  box.innerHTML = '<svg aria-hidden="true"></svg><div class="rings" aria-hidden="true"></div>';
  root.prepend(box);
  const [svg, rings] = box.children;
  const crew = createCrew({ calm });
  let scale = 1; // ширина клетки в ширинах кубика
  let cell = 40; // и в пикселях
  let home = { left: 0, top: 0 }; // где на экране начинается слой с доской
  let men = []; // чья фишка: [игрок, фишка]
  let corners = []; // углы игроков
  let offered = []; // чем можно пойти: [{ piece, to }]
  let asked = null; // кому это предложено

  /** Место на поле (в клетках) → точка экрана; up — на сколько клеток над полем. */
  const toScreen = ([x, y], up = 0) => view.toScreen((x - 5) * scale, up * scale, (y - 5) * scale);
  const inside = (spot, up) => {
    const { x, y } = toScreen(spot, up);
    return [x - home.left, y - home.top];
  };
  const line = (points) => points.map((spot) => inside(spot).map(round).join(' ')).join('L');
  const shape = (points) => `M${line(points)}Z`;

  // ---------- Доска ----------

  /** Сколько места на экране занимает доска вместе с фишками, что стоят в дальнем углу. */
  function extent() {
    const spots = square(-EDGE, 10 + EDGE, 1).map((spot) => toScreen(spot));
    const xs = spots.map(({ x }) => x), ys = spots.map(({ y }) => y);
    const heads = YARDS[0].map((spot) => toScreen(spot, HEIGHT).y);
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys, ...heads), y1: Math.max(...ys) + cell * (THICK + 0.1) };
  }

  /**
   * Уместить доску в прямоугольник экрана { left, top, width, height }. unit — ширина кубика в
   * пикселях; tilt — наклон камеры, far — расстояние до неё в клетках: чем ближе, тем сильнее
   * дальний край сужается. Возвращает камеру, см. aim в render.js.
   */
  function fit(rect, { unit, tilt = 62, far = 34 }) {
    let aim = null;
    let x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
    cell = Math.min(rect.width, rect.height) / 12;
    for (let i = 0; i < 5; i++) {
      scale = cell / unit;
      aim = { x, y, unit, far: far * scale, tilt };
      view.aim(aim);
      const { x0, x1, y0, y1 } = extent();
      if (i < 4) cell *= Math.min(rect.width / (x1 - x0), rect.height / (y1 - y0));
      x += rect.left + rect.width / 2 - (x0 + x1) / 2;
      y += rect.top + rect.height / 2 - (y0 + y1) / 2;
    }
    home = box.getBoundingClientRect();
    draw();
    crew.fit(scale);
    return aim;
  }

  /** Слой одного цвета: лицо, а под ним нижняя грань. */
  function chips(color, spots) {
    const d = spots.map((spot) => shape(circle(spot, DISC))).join('');
    return `<path d="${d}" fill="var(--${color}-side)" transform="translate(0 ${round(cell * CHIP)})"/><path d="${d}" fill="var(--${color})"/>`;
  }

  function draw() {
    const slab = shape(square(-EDGE, 10 + EDGE, 1));
    const free = (corner) => corners.length > 0 && !corners.includes(corner); // этим цветом никто не играет
    const ways = HOUSES.map((house, corner) => (free(corner) ? '' : `M${line([TRAIL[(corner * 10 + LAST) % TRACK], house[3]])}`)).join('') + shape(TRAIL);
    const parts = [
      `<path class="under" d="${slab}" fill="var(--board-side)" transform="translate(0 ${round(cell * THICK)})"/><path d="${slab}" fill="var(--board)"/>`,
      `<path class="ways" d="${ways}" fill="none" stroke="var(--die-side)" stroke-width="${round(cell * 0.13)}" stroke-linejoin="round"/>`,
      chips('die', TRAIL.filter((_, i) => i % 10)),
    ];
    COLORS.forEach((own, corner) => {
      const color = free(corner) ? 'plum' : own;
      const plate = shape(quarterTurn(square(PLATE[0], PLATE[1], 0.55), corner));
      // Стрелка на старте: в какую сторону идти.
      const tip = shape(quarterTurn([[-0.14, 2.72], [0.18, 3], [-0.14, 3.28], [-0.2, 3.2], [0.03, 3], [-0.2, 2.8]], corner));
      parts.push(`<path d="${plate}" fill="var(--${color}-side)" transform="translate(0 ${round(cell * 0.09)})"/><path d="${plate}" fill="var(--${color})"/>
        <path d="${YARDS[corner].map((spot) => shape(circle(spot, DISC))).join('')}" fill="var(--${color}-side)"/>
        ${free(corner) ? chips('die', [TRAIL[corner * 10]]) + chips(color, HOUSES[corner]) : chips(color, [TRAIL[corner * 10]].concat(HOUSES[corner]))}
        ${free(corner) ? '' : `<path d="${tip}" fill="var(--${color}-side)"/>`}`);
    });
    svg.innerHTML = parts.join('');
    showOffer();
  }

  // ---------- Фишки ----------

  const indexOf = (player, piece) => men.findIndex(([a, b]) => a === player && b === piece);

  /** Клетки, через которые пройдёт фишка по дороге с from на to. */
  function route(corner, from, to, number) {
    if (from === YARD) return [spotOf(corner, to, number)];
    return Array.from({ length: to - from }, (_, i) => spotOf(corner, from + i + 1, number));
  }

  /** Расставить всё как в партии: сразу, без движения. */
  function place(players) {
    const fresh = players.length !== corners.length || players.some(({ corner }, i) => corners[i] !== corner);
    const list = [];
    players.forEach(({ corner, pieces }, i) => pieces.forEach((at, k) => list.push({ who: [i, k], corner, spot: spotOf(corner, at, k) })));
    if (fresh || list.length !== men.length) {
      corners = players.map(({ corner }) => corner);
      men = list.map(({ who }) => who);
      crew.cast(list.map(({ corner, spot: [x, y] }) => ({ color: COLORS[corner], x, y })));
      draw();
    } else list.forEach(({ spot: [x, y] }, i) => crew.put(i, x, y));
  }

  /** Кольца под фишками, которыми можно пойти, и мишени там, куда они встанут. */
  function showOffer() {
    rings.textContent = '';
    rings.style.fontSize = `${round(cell)}px`; // толщина линий — от ширины клетки
    if (!asked) return;
    const { who, corner, pieces } = asked;
    const put = (spot, name, size) => {
      const [x, y] = inside(spot), wide = toScreen(spot).size * scale * size;
      const tall = (inside([spot[0], spot[1] + 0.5])[1] - inside([spot[0], spot[1] - 0.5])[1]) * size;
      const el = document.createElement('i');
      el.className = name;
      el.style.cssText = `left:${round(x)}px;top:${round(y)}px;width:${round(wide)}px;height:${round(tall)}px;margin:${round(-tall / 2)}px 0 0 ${round(-wide / 2)}px`;
      rings.append(el);
    };
    offered.forEach(({ piece, to }) => {
      const goal = spotOf(corner, to, piece), color = COLORS[corner];
      put(goal, `disc ${color}`, 0.86);
      put(goal, 'disc', 0.68);
      put(goal, `disc ${color}`, 0.42);
      put(spotOf(corner, pieces[piece], piece), 'ring', 1);
    });
    crew.call(offered.map(({ piece }) => indexOf(who, piece)));
  }

  return {
    crew,
    fit,
    place,
    toScreen,

    get cell() {
      return cell;
    },

    /** Показать ход done, см. move() в game.js. on: step(n) — прыжок, hit() — съели, home() — пришли. */
    async walk(players, { who, piece, from, to, eaten }, on = {}) {
      const { corner } = players[who], i = indexOf(who, piece), way = route(corner, from, to, piece);
      const high = eaten ? 2.2 : 1;
      let fall = null;
      const step = (n) => {
        if (on.step) on.step(n, way.length);
        if (n < way.length || !eaten) return;
        const [other, number] = eaten;
        if (on.hit) on.hit(toScreen(way[way.length - 1], HEIGHT / 2));
        fall = crew.leap(indexOf(other, number), YARDS[players[other].corner][number], { time: 0.75, high: 3.2, spin: 1 });
      };
      if (from === YARD) {
        await crew.leap(i, way[0], { time: 0.5, high: eaten ? 2.2 : 1.7 });
        step(1);
      } else await crew.walk(i, way, { step, high });
      if (from <= LAST && to > LAST && on.home) on.home(toScreen(way[way.length - 1], HEIGHT / 2));
      await fall;
    },

    /** Фишки победителя прыгают волной. */
    dance: (who) => Promise.all(men.map((man, i) => [man, i]).filter(([[player]]) => player === who).map(([[, piece], i]) => crew.leap(i, crew.where(i), { delay: piece * 0.11, time: 0.5, high: 1.5 }))),

    /** Предложить игроку who пойти одной из фишек: list из moves(); null — больше не предлагать. */
    offer(players, who, list) {
      asked = list && list.length ? { who, corner: players[who].corner, pieces: players[who].pieces } : null;
      offered = asked ? list : [];
      if (!asked) crew.call([]);
      showOffer();
    },

    /** На какую из предложенных фишек (или на какое место для неё) показал палец; −1 — мимо. */
    pick(x, y) {
      if (!asked) return -1;
      const { corner, pieces } = asked;
      let best = -1, close = 1;
      const reach = Math.max(FINGER, cell * 0.95);
      const near = (piece, spot, up, extra = 0) => {
        const at = toScreen(spot, up), away = Math.hypot(at.x - x, at.y - y) / reach + extra;
        if (away >= close) return;
        best = piece;
        close = away;
      };
      offered.forEach(({ piece, to }) => {
        // Все, кто ещё не вышел, одинаковые: годится любая из них.
        const alike = pieces.map((_, i) => i).filter((i) => i === piece || (pieces[piece] === YARD && pieces[i] === YARD));
        alike.forEach((i) => [0.2, 0.75].forEach((up) => near(piece, spotOf(corner, pieces[i], i), HEIGHT * up)));
        near(piece, spotOf(corner, to, piece), 0, 0.15); // сама фишка важнее места для неё
      });
      return best;
    },
  };
}
