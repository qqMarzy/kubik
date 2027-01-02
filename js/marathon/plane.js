// Поле мини-игры на телевизоре: лежит на столе и видно чуть сбоку, как доска Лудо. По нему ходят
// фигуры — готовые картинки, см. dice/portrait.js: телевизору легко двигать их хоть десяток разом.
//
// Места на поле — в клетках: x слева направо от 0 до w, z от дальнего края к ближнему от 0 до d.

import { power, steady } from '../power.js';

const THICK = 0.2; // толщина доски в клетках
const SHIFT = [0.333, 0.357]; // куда и насколько уходит тень, когда фигура поднялась на клетку: лампа слева сзади

const round = (v) => v.toFixed(1);
const portraits = new Map(); // картинки фигур, которые уже рисовали

/** Дуга из точек: четверть круга вокруг [x, z], начиная с четверти quarter. */
const bend = (x, z, r, quarter) => Array.from({ length: 7 }, (_, i) => {
  const a = ((quarter + i / 6) * Math.PI) / 2;
  return [x + r * Math.cos(a), z + r * Math.sin(a)];
});

/** Прямоугольник со скруглёнными углами. */
export const block = (x0, z0, x1, z1, r = 0.12) => [].concat(bend(x1 - r, z1 - r, r, 0), bend(x0 + r, z1 - r, r, 1), bend(x0 + r, z0 + r, r, 2), bend(x1 - r, z0 + r, r, 3));

export const ring = (x, z, r, steps = 36) => Array.from({ length: steps }, (_, i) => {
  const a = (i / steps) * 2 * Math.PI;
  return [x + r * Math.cos(a), z + r * Math.sin(a)];
});

/** Как растянуть прямоугольник w × h, чтобы его углы (по кругу, с левого верхнего) встали в точки p. */
export function warp(w, h, p) {
  const [a, b, c, d] = p;
  const dx1 = b.x - c.x, dx2 = d.x - c.x, dx3 = a.x - b.x + c.x - d.x;
  const dy1 = b.y - c.y, dy2 = d.y - c.y, dy3 = a.y - b.y + c.y - d.y;
  const det = dx1 * dy2 - dx2 * dy1;
  const g = (dx3 * dy2 - dx2 * dy3) / det, k = (dx1 * dy3 - dx3 * dy1) / det;
  const m = [b.x - a.x + g * b.x, b.y - a.y + g * b.y, g, d.x - a.x + k * d.x, d.y - a.y + k * d.y, k];
  return `matrix3d(${[m[0] / w, m[1] / w, 0, m[2] / w, m[3] / h, m[4] / h, 0, m[5] / h, 0, 0, 1, 0, a.x, a.y, 0, 1].join(',')})`;
}

/**
 * w и d — размеры поля в клетках; rect() — куда на экране его вписать; tilt — наклон камеры, edge —
 * на сколько клеток доска выступает за поле, high — какой высоты фигуры стоят у дальнего края.
 */
export function createPlane({ view, root, w, d, rect, tilt = 61, far = 2.8 * Math.max(w * 0.8, d), edge = 0.35, high = 0.9 }) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'plane');
  svg.setAttribute('aria-hidden', 'true');
  root.append(svg);
  const figures = [];
  const sheets = []; // холсты и плитки, которые лежат на поле: { el, box }
  let cell = 10; // пикселей в клетке посередине поля
  let paint = null;

  const spot = (x, z, up = 0) => view.toScreen(x - w / 2, up, z - d / 2);
  const line = (points) => points.map(([x, z]) => {
    const p = spot(x, z);
    return `${round(p.x)} ${round(p.y)}`;
  }).join('L');

  const plane = {
    root, w, d, spot,
    get cell() {
      return cell;
    },

    /** Замкнутый контур по точкам поля. */
    shape: (points) => `M${line(points)}Z`,
    line: (points) => `M${line(points)}`,

    /** Плоская вещь на поле: снизу видна её кромка. thick — толщина в клетках. */
    tile: (points, color, thick = 0.09, more = '') => {
      const path = plane.shape(points);
      return `<path d="${path}" fill="var(--${color}-side)" transform="translate(0 ${round(cell * thick)})"/><path d="${path}" fill="var(--${color})"${more}/>`;
    },

    /** Доска под всем полем. */
    slab: (r = 0.6) => plane.tile(block(-edge, -edge, w + edge, d + edge, r), 'board', THICK, ''),

    /** Что нарисовано на поле: fn() возвращает svg, её зовут снова, когда меняется экран. */
    draw(fn) {
      paint = fn;
      svg.innerHTML = fn();
    },

    fit() {
      const box = rect();
      let x = box.left + box.width / 2, y = box.top + box.height / 2;
      cell = Math.min(box.width / w, box.height / d);
      for (let i = 0; i < 5; i++) {
        view.aim({ x, y, unit: cell, far, tilt });
        const spots = [[-edge, -edge], [w + edge, -edge], [w + edge, d + edge], [-edge, d + edge]].map((p) => spot(...p));
        const xs = spots.map((p) => p.x), top = spot(w / 2, 0, high).y, ys = spots.map((p) => p.y);
        const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(top, ...ys), y1 = Math.max(...ys) + cell * THICK;
        if (i < 4) cell *= Math.min(box.width / (x1 - x0), box.height / (y1 - y0));
        x += box.left + box.width / 2 - (x0 + x1) / 2;
        y += box.top + box.height / 2 - (y0 + y1) / 2;
      }
      if (paint) svg.innerHTML = paint();
      sheets.forEach(lay);
      figures.forEach((man) => man.dress());
    },

    /**
     * Обычный холст, который лежит на поле: рисовать на нём в клетках, как на плане. usual — точек в
     * клетке, а на самом деле их столько, сколько по силам устройству. Возвращает { el, pen }.
     * keep — нарисованное копится всю игру, и заново его взять неоткуда: такой холст держим в обычной памяти, см. steady().
     */
    sheet(usual, { keep = false } = {}) {
      const el = document.createElement('canvas'), fine = Math.round(usual * power.pick([Math.min(window.devicePixelRatio || 1, 1.5), 1, 0.7]));
      el.className = 'sheet-on';
      el.width = Math.round(w * fine);
      el.height = Math.round(d * fine);
      root.append(el);
      const pen = keep ? steady(el) : el.getContext('2d'), ready = () => pen.setTransform(fine, 0, 0, fine, 0, 0);
      ready();
      el.addEventListener('contextrestored', ready); // видеокарта холст потеряла и вернула пустым, с пером как у нового
      const one = { el, pen, wide: el.width, tall: el.height, box: [0, 0, w, d] };
      sheets.push(one);
      lay(one);
      return one;
    },

    /**
     * Плитка — обычный кусок страницы, который лежит на поле от [x0, z0] до [x1, z1]. Внутри один
     * элемент: его можно двигать и переворачивать как угодно. fine — пикселей в клетке.
     */
    card(x0, z0, x1, z1, html = '', fine = 100) {
      const el = document.createElement('div');
      el.className = 'laid';
      el.innerHTML = `<div>${html}</div>`;
      const wide = (x1 - x0) * fine, tall = (z1 - z0) * fine;
      Object.assign(el.style, { width: `${wide}px`, height: `${tall}px`, fontSize: `${fine}px` });
      root.append(el);
      const one = { el, wide, tall, box: [x0, z0, x1, z1] };
      sheets.push(one);
      lay(one);
      return el;
    },

    /** Поставить на поле фигуру; parts — из чего она, см. dice/portrait.js, tag — подпись над ней. */
    figure(parts, tag = '') {
      const man = createFigure({ view, plane, parts, tag, aim: () => ({ unit: cell, tilt, far }) });
      root.append(man.el);
      figures.push(man);
      return man;
    },

    /** Убрать фигуру с поля насовсем. */
    drop(man) {
      man.el.remove();
      figures.splice(figures.indexOf(man), 1);
    },
  };

  function lay({ el, wide, tall, box: [x0, z0, x1, z1] }) {
    el.style.transform = warp(wide, tall, [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map((p) => spot(...p)));
  }

  plane.fit();
  return plane;
}

/** Фигура на поле plane: ей нужны только plane.spot() и plane.cell. aim() — камера для её портрета. */
export function createFigure({ view, plane, parts, tag, aim }) {
  const el = document.createElement('div');
  el.className = 'man';
  const shade = document.createElement('canvas'), body = document.createElement('canvas');
  const flesh = document.createElement('div'); // всё, что подпрыгивает вместе с фигурой
  shade.className = 'shade';
  flesh.className = 'flesh';
  flesh.append(body);
  el.append(shade, flesh);
  if (tag) {
    const label = document.createElement('b');
    label.className = 'tag';
    label.textContent = tag;
    el.append(label);
  }
  let last = null; // куда поставили
  const wrote = {}; // что уже записано в стили: одинаковое не пишем
  const write = (node, name, value) => {
    const key = node.className + name;
    if (wrote[key] === value) return;
    wrote[key] = value;
    node.style[name] = value;
  };

  const man = {
    el,

    /** Нарисовать заново: первый раз или когда поменялся размер экрана. */
    dress() {
      const camera = aim(), unit = Math.max(4, Math.round(camera.unit));
      const key = JSON.stringify([parts, unit, camera.tilt, Math.round(camera.far), power.level]);
      if (!portraits.has(key)) {
        if (portraits.size > 60) portraits.clear();
        portraits.set(key, view.portrait(parts, Object.assign({}, camera, { unit })));
      }
      const shots = portraits.get(key), k = camera.unit / unit;
      if (shots.bare) portraits.delete(key); // не вышла: в следующий раз попробуем заново
      [[shade, shots.shade], [body, shots.body]].forEach(([node, { canvas, left, top, width, height }]) => {
        node.width = canvas.width;
        node.height = canvas.height;
        steady(node).drawImage(canvas, 0, 0);
        Object.assign(node.style, { left: `${left * k}px`, top: `${top * k}px`, width: `${width * k}px`, height: `${height * k}px` });
      });
      el.style.fontSize = `${camera.unit}px`; // значки на фигуре меряются в клетках
      if (last) man.put(...last);
    },

    /** Значок на верхней грани, поднятой над полем на up клеток. */
    badge(html, up) {
      const box = document.createElement('i');
      box.className = 'badge';
      box.innerHTML = html;
      box.style.top = `${-up * Math.cos((aim().tilt * Math.PI) / 180)}em`;
      flesh.append(box);
      return box;
    },

    /** Во что превратить фигуру: другой цвет или форма. */
    become(next) {
      if (JSON.stringify(next) === JSON.stringify(parts)) return;
      parts = next;
      man.dress();
    },

    /**
     * Поставить в [x, z], подняв на up клеток. turn — наклон в радианах, grow — во сколько раз
     * крупнее, squash — сжатие (1 — нет), fade — насколько видна.
     */
    put(x, z, up = 0, { turn = 0, grow = 1, squash = 1, fade = 1 } = {}) {
      last = [x, z, up, { turn, grow, squash, fade }];
      const foot = plane.spot(x, z), k = foot.size / plane.cell;
      write(el, 'transform', `translate(${foot.x.toFixed(1)}px,${foot.y.toFixed(1)}px) scale(${(k * grow).toFixed(3)})`);
      write(el, 'zIndex', String(Math.round(foot.y)));
      write(el, 'opacity', fade.toFixed(2));
      const lift = up ? (plane.spot(x, z, up).y - foot.y) / (k * grow) : 0;
      const wide = 1 / Math.sqrt(squash);
      write(flesh, 'transform', `translate(0,${lift.toFixed(1)}px)${turn ? ` rotate(${turn.toFixed(3)}rad)` : ''}${squash === 1 ? '' : ` scale(${wide.toFixed(3)},${squash.toFixed(3)})`}`);
      if (up) {
        const far = plane.spot(x + SHIFT[0] * up, z + SHIFT[1] * up);
        write(shade, 'transform', `translate(${((far.x - foot.x) / (k * grow)).toFixed(1)}px,${((far.y - foot.y) / (k * grow)).toFixed(1)}px)`);
        write(shade, 'opacity', (1 / (1 + Math.abs(up) * 0.6)).toFixed(2));
      } else {
        write(shade, 'transform', 'none');
        write(shade, 'opacity', '1');
      }
    },
  };
  man.dress();
  return man;
}
