// Рисует город на обычном холсте: доску кольцом, районы, клетки, картинки мест и цены. Холст лежит на столе,
// а дома и фигурки стоят на нём отдельно, см. board.js.

import { CELLS, SETS, setOf } from './city.js';
import { artOf } from './signs.js';
import { PLACE_NAMES, DISTRICT_NAMES } from './words.js';
import { format } from '../lang.js';

export const EDGE = 0.26; // на столько клеток доска выступает за крайние клетки…
const LIP = 0.15; // …а внутрь кольца — меньше
export const RIM = 0.62; // холст шире доски: на нём ещё и тень
const GAP = 0.05, ROUND = 0.13; // зазор вокруг плитки и скругление её углов
const THICK = 0.17, CHIP = 0.065; // толщина доски и плитки
const BIG = 100; // буквы пишем крупнее и уменьшаем: мельче пикселя старые телевизоры их расставляют криво

const css = getComputedStyle(document.documentElement);
export const color = (name) => css.getPropertyValue(`--${name}`).trim();
const fontOf = () => getComputedStyle(document.body).fontFamily;

/** Чем писать на плитке такого цвета. */
export const inkOn = (hue) => ({ yellow: 'on-yellow', orange: 'on-orange', snow: 'pip', olive: 'on-olive' }[hue] || 'flash');

// ---------- Картинки ----------

const pictures = {};
let loading = null;

/** На холст картинку можно положить только готовой, поэтому сначала её надо загрузить. */
export function loadPictures() {
  if (loading) return loading;
  const ids = CELLS.map(({ id }) => id).filter((id, i, list) => id !== 'what' && list.indexOf(id) === i);
  loading = Promise.all(ids.map((id) => new Promise((done) => {
    const img = new Image(), art = artOf(id).replace(/var\(--([\w-]+)\)/g, (whole, name) => color(name));
    img.onload = img.onerror = done;
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 100 100">${art}</svg>`)}`;
    pictures[id] = img;
  })));
  return loading;
}

// ---------- Кисть ----------

/** Прямоугольник со скруглёнными углами добавить к контуру. */
function round(pen, x0, z0, x1, z1, r) {
  pen.moveTo(x0 + r, z0);
  pen.arcTo(x1, z0, x1, z1, r);
  pen.arcTo(x1, z1, x0, z1, r);
  pen.arcTo(x0, z1, x0, z0, r);
  pen.arcTo(x0, z0, x1, z0, r);
  pen.closePath();
}

function plate(pen, x0, z0, x1, z1, r, paint) {
  pen.fillStyle = paint;
  pen.beginPath();
  round(pen, x0, z0, x1, z1, r);
  pen.fill();
}

/** Надпись с серединой в [x, z]; size — в клетках. Не помещается в wide — сжимаем. */
function write(pen, words, x, z, size, paint, wide = 0.84, weight = 700) {
  pen.save();
  pen.translate(x, z);
  pen.scale(1 / BIG, 1 / BIG);
  pen.fillStyle = paint;
  pen.font = `${weight} ${size * BIG}px ${fontOf()}`;
  pen.textAlign = 'center';
  pen.textBaseline = 'alphabetic';
  const long = pen.measureText(words).width / BIG;
  if (long > wide) pen.scale(wide / long, 1);
  pen.fillText(words, 0, size * BIG * 0.355);
  pen.restore();
}

/** Замок: место заложено. */
function lock(pen, x, z, size, paint) {
  pen.save();
  pen.translate(x, z);
  pen.scale(size / 100, size / 100);
  pen.fillStyle = pen.strokeStyle = paint;
  pen.lineWidth = 13;
  pen.beginPath();
  pen.arc(0, -10, 22, Math.PI, 0);
  pen.lineTo(22, 6);
  pen.moveTo(-22, -10);
  pen.lineTo(-22, 6);
  pen.stroke();
  pen.beginPath();
  round(pen, -36, 0, 36, 46, 9);
  pen.fill();
  pen.restore();
}

/** Домик шириной w: стена с дверью и крыша уголком; низ стоит на линии z. */
function house(pen, x, z, w, snow) {
  const h = w * 1.08, wall = color(snow ? 'die-side' : 'die');
  pen.fillStyle = color(snow ? 'wave' : 'die-side');
  pen.fillRect(x + w * 0.14, z - h * 0.5, w * 0.72, h * 0.6);
  pen.fillStyle = wall;
  pen.fillRect(x + w * 0.14, z - h * 0.55, w * 0.72, h * 0.55);
  pen.fillStyle = pen.strokeStyle = color('pip');
  pen.fillRect(x + w * 0.38, z - h * 0.34, w * 0.24, h * 0.34);
  // Крыша: белый треугольник под тёмным уголком.
  pen.beginPath();
  pen.moveTo(x, z - h * 0.5);
  pen.lineTo(x + w / 2, z - h);
  pen.lineTo(x + w, z - h * 0.5);
  pen.closePath();
  pen.fill();
}

/** Отель: широкий, в два ряда окон, с золотой крышей. */
function hotel(pen, x, z, w, snow) {
  const h = w * 0.5;
  pen.fillStyle = color(snow ? 'wave' : 'die-side');
  pen.fillRect(x + w * 0.05, z - h * 0.5, w * 0.9, h * 0.56);
  pen.fillStyle = color(snow ? 'die-side' : 'die');
  pen.fillRect(x + w * 0.05, z - h * 0.72, w * 0.9, h * 0.72);
  pen.fillStyle = color('pip');
  for (let row = 0; row < 2; row++) for (let k = 0; k < 5; k++) if (row || k !== 2) pen.fillRect(x + w * (0.12 + k * 0.165), z - h * (0.27 + row * 0.33), w * 0.1, h * 0.19);
  pen.fillRect(x + w * 0.43, z - h * 0.3, w * 0.14, h * 0.3);
  plate(pen, x, z - h, x + w, z - h * 0.68, h * 0.1, color('yellow-side'));
  plate(pen, x, z - h, x + w, z - h * 0.76, h * 0.1, color('yellow'));
}

/**
 * Одна клетка с углом в [x, z]. look: hue — цвет хозяина, '' — ничья; text — цена или плата; pawned — заложена;
 * level — сколько на ней домов: от одного до четырёх, пятый — отель.
 */
export function paintCell(pen, cell, x, z, { hue = '', text = '', pawned = false, level = 0 }) {
  const { kind, id, price } = CELLS[cell], x0 = x + GAP, z0 = z + GAP, x1 = x + 1 - GAP, z1 = z + 1 - GAP, mid = x + 0.5;
  if (!price) {
    // На особых клетках хозяина не бывает, поэтому они не плитки, а углубления в доске.
    if (kind === 'start') {
      plate(pen, x0, z0 + CHIP, x1, z1 + CHIP * 0.4, ROUND, color('olive-side'));
      plate(pen, x0, z0, x1, z1 - CHIP * 0.6, ROUND, color('olive'));
    } else plate(pen, x0, z0, x1, z1, ROUND, color('board-side'));
    if (kind === 'what') write(pen, '?', mid, z + 0.5, 0.66, color('citron'));
    else pen.drawImage(pictures[id], mid - (text ? 0.27 : 0.33), z + (text ? 0.12 : 0.17), text ? 0.54 : 0.66, text ? 0.54 : 0.66);
    if (text) write(pen, text, mid, z + 0.8, 0.22, color(kind === 'start' ? 'on-olive' : kind === 'fountain' ? 'flash' : 'ink'));
    return;
  }
  const face = hue || 'plum';
  plate(pen, x0, z0 + CHIP, x1, z1 + CHIP * 0.4, ROUND, color(`${face}-side`));
  plate(pen, x0, z0, x1, z1 - CHIP * 0.6, ROUND, color(face));
  const size = level ? 0.29 : 0.5, top = z + (level ? 0.365 : 0.13);
  if (hue) plate(pen, mid - size * 0.62, top - size * 0.1, mid + size * 0.62, top + size * 1.1, 0.1, color(pawned ? `${face}-side` : 'board'));
  pen.globalAlpha = pawned ? 0.35 : 1;
  pen.drawImage(pictures[id], mid - size / 2, top, size, size);
  pen.globalAlpha = 1;
  if (level > 4) hotel(pen, mid - 0.29, z + 0.33, 0.58, hue === 'snow');
  else for (let k = 0; k < level; k++) house(pen, mid - 0.1 + (k - (level - 1) / 2) * 0.212, z + 0.32, 0.2, hue === 'snow');
  const ink = color(hue ? inkOn(hue) : 'flash');
  if (pawned) lock(pen, mid, z + 0.79, 0.24, ink);
  else write(pen, text, mid, z + 0.8, 0.235, ink);
}

/**
 * Весь город. pen — кисть, где единица — клетка, а начало координат — угол дальней левой; W и D — клеток в ширину
 * и в глубину; at(cell) — где клетка; look(cell) — что на ней; scale — точек холста в клетке; names — подписать
 * районы; only — перерисовать только эти клетки.
 */
export function paintCity(pen, { W, D, at, look, scale, names = false, only = null }) {
  const slab = (dz) => {
    pen.beginPath();
    round(pen, -EDGE, -EDGE + dz, W + EDGE, D + EDGE + dz, 0.5);
    round(pen, 1 + LIP, 1 + LIP + dz, W - 1 - LIP, D - 1 - LIP + dz, 0.22);
  };
  if (!only) {
    pen.save();
    pen.shadowColor = 'rgba(23, 15, 48, 0.5)';
    // Тень холст меряет в своих точках, а не в клетках.
    pen.shadowBlur = 0.3 * scale;
    pen.shadowOffsetX = 0.08 * scale;
    pen.shadowOffsetY = 0.12 * scale;
    pen.fillStyle = color('board-side');
    slab(THICK);
    pen.fill('evenodd');
    pen.restore();
    pen.fillStyle = color('board');
    slab(0);
    pen.fill('evenodd');
  }
  const list = only || CELLS.map((one, i) => i);
  if (only) {
    pen.save();
    pen.beginPath();
    list.forEach((cell) => pen.rect(at(cell)[0], at(cell)[1], 1, 1));
    pen.clip();
    list.forEach((cell) => {
      pen.fillStyle = color('board');
      pen.fillRect(at(cell)[0], at(cell)[1], 1, 1);
    });
  }
  // Районы: места одного района лежат в общей рамке. Весь район у одного хозяина — рамка его цвета.
  SETS.slice(0, 8).forEach((set) => {
    if (only && !set.some((cell) => only.includes(cell))) return;
    const { whole, hue } = look(set[0]);
    pen.fillStyle = color(whole ? (hue === 'snow' ? 'die-side' : hue) : 'plum-side');
    set.forEach((cell, k) => {
      const [x, z] = at(cell);
      pen.beginPath();
      round(pen, x + 0.008, z + 0.008, x + 0.992, z + 0.992, ROUND + 0.03);
      pen.fill();
      if (!k) return;
      const [a, b] = at(set[k - 1]); // перемычка к соседу
      pen.fillRect(Math.min(a, x) + (a === x ? 0.008 : 0.5), Math.min(b, z) + (b === z ? 0.008 : 0.5), a === x ? 0.984 : 1, b === z ? 0.984 : 1);
    });
  });
  list.forEach((cell) => paintCell(pen, cell, at(cell)[0], at(cell)[1], look(cell)));
  if (only) pen.restore();
  else if (names) signs(pen, W, D, at);
}

/** Названия районов: внутри кольца, вдоль своих клеток. */
function signs(pen, W, D, at) {
  SETS.slice(0, 8).forEach((set, d) => {
    const spots = set.map(at), x = spots.reduce((sum, one) => sum + one[0], 0) / set.length + 0.5, z = spots.reduce((sum, one) => sum + one[1], 0) / set.length + 0.5;
    const name = DISTRICT_NAMES[d](), wide = set.length - 0.1, size = 0.21, ink = color('ink');
    const side = spots.every((one) => one[1] === D - 1) ? 'near' : spots.every((one) => one[1] === 0) ? 'far' : spots.every((one) => one[0] === 0) ? 'left' : spots.every((one) => one[0] === W - 1) ? 'right' : '';
    if (side === 'near') write(pen, name, x, D - 1 - LIP - 0.17, size, ink, wide, 600);
    else if (side === 'far') write(pen, name, x, 1 + LIP + THICK + 0.17, size, ink, wide, 600);
    else if (side) {
      pen.save();
      pen.translate(side === 'left' ? 1 + LIP + 0.19 : W - 1 - LIP - 0.19, z);
      pen.rotate(side === 'left' ? Math.PI / 2 : -Math.PI / 2);
      write(pen, name, 0, 0, size, ink, wide, 600);
      pen.restore();
    }
  });
}

/** Что написать на клетке: цена, плата гостя или сколько лежит в фонтане. */
export function priceOf(cell, { rent = 0, pool = 0, owned = false }) {
  const { kind, price, sum } = CELLS[cell];
  if (kind === 'fountain') return format(pool);
  if (kind === 'start') return '+200';
  if (kind === 'tax') return `−${sum}`;
  if (!price) return '';
  if (!owned) return format(price);
  return kind === 'works' ? `×${rent}` : `−${format(rent)}`;
}

export { PLACE_NAMES, setOf };
