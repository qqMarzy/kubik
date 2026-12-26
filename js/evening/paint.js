// Рисует карту вечера на обычном холсте: доску в форме дорог, клетки, значки и названия улиц. На
// телевизоре этот холст лежит на столе, а в телефоне из него получается маленькая карта.

import { smooth } from './map.js';
import { THEME_NAMES } from './words.js';
import { t } from '../lang.js';

export const DISC = 0.39; // радиус клетки в шагах
const PLATES = { start: 1.12, finish: 0.8 }; // и двух больших площадок
const ROAD = 1.04; // ширина дороги
const THICK = 0.17, CHIP = 0.065; // толщина доски и клеток

/** Какого цвета клетка и надпись на ней. */
const LOOKS = {
  plain: ['die', 'die-side'], fork: ['die', 'die-side'], plus: ['green', 'flash'], minus: ['red', 'flash'], game: ['citron', 'on-citron'],
  duel: ['blue', 'flash'], what: ['pink', 'flash'], again: ['teal', 'flash'], ahead: ['teal', 'flash'], behind: ['orange', 'on-orange'],
  toll: ['yellow', 'on-yellow'], start: ['olive', 'on-olive'], finish: ['yellow', 'on-yellow'],
};

/** Значки: контуры в квадрате от −50 до 50. */
const ICONS = {
  // Джойстик
  game: 'M-34 18q0-9 9-9h50q9 0 9 9v13q0 6-6 6h-56q-6 0-6-6zM-6-12h12V12H-6zM0-41a16 16 0 1 0 .01 0z',
  // Скрещённые мечи
  duel: 'M-37-38l15 3L17 11l8-8 6 6-9 9 14 14-7 7-14-14-9 9-6-6 8-8L-34-23zM37-38l-15 3L10-21l12 14 12-16zM-3-5l-14 16-8-8-6 6 9 9-14 14 7 7 14-14 9 9 6-6-8-8L9 9z',
  // Корона
  crown: 'M-36 27h72v9h-72zM-37-17l19 14L0-31 18-3l19-14-6 38h-62z',
};

const TAU = 2 * Math.PI;
const fontOf = () => getComputedStyle(document.body).fontFamily;
const BIG = 100; // буквы пишем во столько раз крупнее и уменьшаем: мельче пикселя старые телевизоры их расставляют криво
let palette = null; // цвета из css: одни на все карты

function colors() {
  if (!palette) {
    const css = getComputedStyle(document.documentElement);
    palette = (name) => css.getPropertyValue(`--${name}`).trim();
  }
  return palette;
}

/** Точки дороги: главной (−1) или ответвления, вместе с клетками, от которых и к которым она ведёт. */
export function wayOf({ length, spots, lanes }, lane) {
  if (lane < 0) return spots.slice(0, length + 1);
  const { from, to, first, count } = lanes[lane];
  return [spots[from]].concat(spots.slice(first, first + count), [spots[to]]);
}

/** Куда смотрит дорога на клетке: угол в радианах. */
export function headingOf(map, cell) {
  const { length, lanes } = map, lane = cell > length ? lanes.findIndex(({ first, count }) => cell >= first && cell < first + count) : -1;
  const way = wayOf(map, lane), at = lane < 0 ? cell : cell - lanes[lane].first + 1;
  const [a, b] = [way[Math.max(0, at - 1)], way[Math.min(way.length - 1, at + 1)]];
  return Math.atan2(b[1] - a[1], b[0] - a[0]);
}

function disc(pen, x, y, r, paint) {
  pen.fillStyle = paint;
  pen.beginPath();
  pen.arc(x, y, r, 0, TAU);
  pen.fill();
}

function trace(pen, points) {
  pen.beginPath();
  points.forEach(([x, y], i) => (i ? pen.lineTo(x, y) : pen.moveTo(x, y)));
}

/** Надпись с серединой в начале координат; size — в шагах. */
function write(pen, words, size, weight) {
  pen.save();
  pen.scale(1 / BIG, 1 / BIG);
  pen.font = `${weight} ${size * BIG}px ${fontOf()}`;
  pen.textAlign = 'center';
  pen.textBaseline = 'alphabetic';
  pen.fillText(words, 0, size * BIG * 0.355);
  pen.restore();
}

/** Что нарисовано на клетке i: вид, число и куда смотрит дорога. */
export function cellOf(map, i) {
  const gate = map.lanes.find(({ first, toll }) => toll && first === i);
  return { kind: gate ? 'toll' : map.kinds[i], n: gate ? gate.toll : map.worth[i], angle: headingOf(map, i) };
}

/** Одна клетка вокруг начала координат; единица — шаг. fine — со значком. */
export function paintCell(pen, { kind, n, angle = 0 }, fine = true) {
  const color = colors(), [face, ink] = LOOKS[kind], r = PLATES[kind] || DISC;
  disc(pen, 0, CHIP, r, color(`${face}-side`));
  disc(pen, 0, 0, r, color(face));
  if (!fine) return;
  pen.save();
  pen.fillStyle = pen.strokeStyle = color(ink);
  pen.lineCap = pen.lineJoin = 'round';
  const text = (words, size) => write(pen, words, size, 700);
  const icon = (name, size) => {
    pen.scale(size / 100, size / 100);
    pen.fill(new Path2D(ICONS[name]));
  };
  if (kind === 'plus') text(`+${n}`, 0.4);
  else if (kind === 'minus' || kind === 'toll') text(`−${n}`, 0.4);
  else if (kind === 'what') text('?', 0.56);
  else if (kind === 'game' || kind === 'duel') icon(kind, 0.56);
  else if (kind === 'finish') icon('crown', 1.05);
  else if (kind === 'start') {
    pen.lineWidth = 0.05;
    pen.globalAlpha = 0.5;
    pen.beginPath();
    pen.arc(0, 0, r - 0.17, 0, TAU);
    pen.stroke();
    pen.globalAlpha = 1;
    text(t('Старт'), 0.44);
  } else if (kind === 'again') {
    // Кубик с пятёркой
    const a = 0.19, b = 0.05;
    pen.beginPath();
    pen.moveTo(-a + b, -a);
    [[a, -a, a, a], [a, a, -a, a], [-a, a, -a, -a], [-a, -a, a, -a]].forEach(([x1, y1, x2, y2]) => pen.arcTo(x1, y1, x2, y2, b));
    pen.closePath();
    pen.fill();
    [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]].forEach(([px, py]) => disc(pen, px * 0.105, py * 0.105, 0.036, color('teal')));
  } else if (kind === 'ahead' || kind === 'behind') {
    // Сколько уголков, на столько клеток и перенесёт.
    pen.rotate(angle + (kind === 'behind' ? Math.PI : 0));
    pen.lineWidth = 0.085;
    for (let k = 0; k < n; k++) {
      const dx = (k - (n - 1) / 2) * 0.15;
      trace(pen, [[dx - 0.05, -0.14], [dx + 0.05, 0], [dx - 0.05, 0.14]]);
      pen.stroke();
    }
  } else if (kind === 'fork') disc(pen, 0, 0, r * 0.42, color(ink));
  pen.restore();
}

/** Клетка отдельной картинкой: size — её ширина в пикселях страницы. */
export function cellPicture(cell, size) {
  const canvas = document.createElement('canvas'), ratio = Math.min(window.devicePixelRatio || 1, 3), r = PLATES[cell.kind] || DISC, k = (size * ratio) / (2 * r);
  canvas.className = 'chip';
  canvas.width = Math.ceil(size * ratio);
  canvas.height = Math.ceil((size * (2 * r + CHIP) * ratio) / (2 * r));
  canvas.style.width = `${size}px`;
  canvas.style.height = `${canvas.height / ratio}px`;
  const pen = canvas.getContext('2d');
  pen.setTransform(k, 0, 0, k, canvas.width / 2, k * r);
  paintCell(pen, Object.assign({}, cell, { angle: 0 }));
  return canvas;
}

/**
 * Нарисовать карту: pen — кисть холста, где единица — один шаг, а начало координат — середина карты.
 * words — подписать улицы; fine — рисовать ли значки: на маленькой карте их не разглядеть; scale — сколько
 * точек холста в шаге, если нужна тень под доской.
 */
export function paintMap(pen, map, { words = true, fine = true, scale = 0 } = {}) {
  const { length, spots, kinds, lanes } = map, color = colors();
  const roads = [-1].concat(lanes.map((lane, i) => i)).map((lane) => smooth(wayOf(map, lane), 6));
  const slab = (paint, dy) => {
    pen.strokeStyle = paint;
    pen.lineWidth = ROAD;
    pen.lineCap = pen.lineJoin = 'round';
    pen.save();
    pen.translate(0, dy);
    roads.forEach((road) => {
      trace(pen, road);
      pen.stroke();
    });
    disc(pen, spots[0][0], spots[0][1], PLATES.start + 0.2, paint);
    disc(pen, spots[length][0], spots[length][1], PLATES.finish + 0.18, paint);
    pen.restore();
  };

  // Доска: тень, нижняя грань, лицо.
  if (scale) {
    pen.save();
    pen.shadowColor = 'rgba(23, 15, 48, 0.5)';
    // Тень холст меряет в своих точках, а не в шагах.
    pen.shadowBlur = 0.32 * scale;
    pen.shadowOffsetX = 0.1 * scale;
    pen.shadowOffsetY = 0.12 * scale;
    slab(color('board-side'), THICK);
    pen.restore();
  }
  slab(color('board-side'), THICK);
  slab(color('board'), 0);
  pen.strokeStyle = color('die-side');
  pen.lineWidth = 0.12;
  roads.forEach((road) => {
    trace(pen, road);
    pen.stroke();
  });
  spots.forEach(([x, y], i) => {
    pen.save();
    pen.translate(x, y);
    paintCell(pen, cellOf(map, i), fine);
    pen.restore();
  });

  if (words) lanes.forEach((lane, i) => label(map, i));

  /** Название улицы вдоль неё, буква за буквой, с той стороны, где просторнее. */
  function label(all, lane) {
    const name = THEME_NAMES[lanes[lane].theme](), size = 0.44, away = ROAD / 2 + 0.3;
    pen.fillStyle = color('ink');
    pen.font = `600 ${size * BIG}px ${fontOf()}`;
    const letters = name.split(''), wide = letters.map((one) => pen.measureText(one).width / BIG + size * 0.05), total = wide.reduce((sum, one) => sum + one, 0);
    const { first, count } = lanes[lane], mine = (cell) => cell >= first && cell < first + count;
    const line = smooth(wayOf(all, lane), 10);
    let best = null;
    [1, -1].forEach((side) => {
      // Сдвинутая вбок линия и расстояния вдоль неё.
      const track = line.map((spot, i) => {
        const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], k = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        return [spot[0] - ((b[1] - a[1]) / k) * away * side, spot[1] + ((b[0] - a[0]) / k) * away * side];
      });
      const sums = [0];
      for (let i = 1; i < track.length; i++) sums.push(sums[i - 1] + Math.hypot(track[i][0] - track[i - 1][0], track[i][1] - track[i - 1][1]));
      const all = sums[sums.length - 1], at = (far) => {
        let i = 1;
        while (i < track.length - 1 && sums[i] < far) i++;
        const t = (far - sums[i - 1]) / (sums[i] - sums[i - 1] || 1), [a, b] = [track[i - 1], track[i]];
        return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, Math.atan2(b[1] - a[1], b[0] - a[0])];
      };
      for (let start = 0.3; start + total < all - 0.3; start += 0.25) {
        // Слева направо или наоборот: как не вверх ногами.
        const middle = at(start + total / 2)[2], back = Math.cos(middle) < 0;
        const places = [];
        let far = back ? start + total : start;
        letters.forEach((one, i) => {
          far += ((back ? -1 : 1) * wide[i]) / 2;
          const [x, y, turn] = at(far);
          places.push([x, y, turn + (back ? Math.PI : 0)]);
          far += ((back ? -1 : 1) * wide[i]) / 2;
        });
        // Просторно ли тут: до чужих клеток далеко, и сама строка не слишком изогнута.
        let room = 9;
        places.forEach(([x, y]) => spots.forEach(([a, b], cell) => {
          const need = PLATES[kinds[cell]] ? PLATES[kinds[cell]] - 0.35 : 0;
          if (!mine(cell)) room = Math.min(room, Math.hypot(a - x, b - y) - need);
        }));
        const bent = places.reduce((sum, place, i) => (i ? sum + Math.abs(Math.sin((place[2] - places[i - 1][2]) / 2)) : 0), 0);
        const steep = Math.abs(Math.sin(middle));
        const mark = Math.min(room, 1.5) * 2 - bent * 0.5 - steep * 0.4 - Math.abs(start + total / 2 - all / 2) * 0.05;
        if (room > 0.8 && (!best || mark > best.mark)) best = { mark, places };
      }
    });
    if (!best) return;
    best.places.forEach(([x, y, turn], i) => {
      pen.save();
      pen.translate(x, y);
      pen.rotate(turn);
      write(pen, letters[i], size, 600);
      pen.restore();
    });
  }
}
