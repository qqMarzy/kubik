// Раскладки, которые мини-игры придумывают каждый раз заново: колода для «Найди пару» и гора для
// «Горок и лестниц». Экрана здесь нет, поэтому их проверяет tools/check.mjs.

// ---------- Найди пару ----------

export const SIDE = 5; // колода строится на простом числе: на карте на одну картинку больше

/** Колода: у любых двух карт общая ровно одна картинка. Это точки и прямые конечной плоскости. */
export function makeDeck() {
  const cards = [], line = Array.from({ length: SIDE }, (_, k) => k);
  line.forEach((a) => line.forEach((b) => cards.push(line.map((k) => k * SIDE + ((a * k + b) % SIDE)).concat(SIDE * SIDE + a))));
  line.forEach((k) => cards.push(line.map((b) => k * SIDE + b).concat(SIDE * SIDE + SIDE)));
  cards.push(line.concat(SIDE).map((a) => SIDE * SIDE + a));
  return cards;
}

// ---------- Горки и лестницы ----------

export const RANKS = [13, 12, 10, 8, 6, 1]; // клеток на каждом уступе горы, снизу вверх
export const RISE = 1.25; // от уступа до уступа
export const WIDE = 14.6, DEEP = RANKS.length * RISE + 0.3; // размеры всей горы
export const LAST = RANKS.reduce((sum, n) => sum + n); // вершина
export const LADDERS = 4, SLIDES = 9;
const FAIR = [0.3, 0.5]; // в какой доле мест один кубик выгоднее двух: чтобы было о чём подумать

/** Где клетка: сколько вправо от середины горы и на каком уступе. Дорога идёт змейкой снизу вверх. */
const seatOf = (k) => {
  let row = 0, left = k - 1;
  while (left >= RANKS[row]) left -= RANKS[row++];
  // Слева внизу стоят до первого хода, поэтому нижний уступ сдвинут.
  return [(row % 2 ? RANKS[row] - 1 - left : left) - (RANKS[row] - 1) / 2 + (row ? 0 : 0.5), row];
};
export const level = (row) => DEEP - 0.75 - row * RISE; // середина уступа

/** Куда попадёшь с клетки p; careful — с одним кубиком: горка не страшна. */
export const settle = (jumps, p, careful) => (p >= LAST ? LAST : jumps[p] && (jumps[p] > p || !careful) ? jumps[p] : p);

/** Середина клетки на поле; 0 — место перед стартом. */
export const middle = (k) => {
  if (k < 1) return [WIDE / 2 - RANKS[0] / 2, level(0)];
  const [x, row] = seatOf(k);
  return [WIDE / 2 + x, level(row)];
};

/** Путь с горки: плавная буква S, сверху и снизу она прямая. Точки от верха до низа. */
export function chute(from, to, parts = 24) {
  const [x0, z0] = middle(from), [x1, z1] = middle(to), drop = (z1 - z0) * 0.62;
  const bend = Math.abs(x1 - x0) < 0.5 ? (from % 2 ? 0.55 : -0.55) : 0; // прямо под собой — чуть вильнуть
  return Array.from({ length: parts + 1 }, (_, i) => {
    const u = i / parts, v = 1 - u, a = v * v * v, b = 3 * v * v * u, c = 3 * v * u * u, d = u * u * u;
    return [a * x0 + b * (x0 + bend) + c * (x1 - bend) + d * x1, a * z0 + b * (z0 + drop) + c * (z1 - drop) + d * z1];
  });
}

/** В какой доле клеток выгоднее один кубик: считаем, за сколько ходов в среднем дойдёшь до конца. */
export function caution(jumps) {
  const left = Array.from({ length: LAST + 1 }, (_, p) => (LAST - p) / 6);
  const one = (p) => 1 + [1, 2, 3, 4, 5, 6].reduce((sum, k) => sum + left[settle(jumps, Math.min(LAST, p + k), true)] / 6, 0);
  const two = (p) => {
    let sum = 1;
    for (let k = 2; k < 13; k++) sum += ((6 - Math.abs(7 - k)) / 36) * left[settle(jumps, Math.min(LAST, p + k), false)];
    return sum;
  };
  for (let pass = 0; pass < 25; pass++) for (let p = LAST - 1; p >= 0; p--) left[p] = Math.min(one(p), two(p));
  let slow = 0;
  for (let p = 0; p < LAST; p++) if (one(p) < two(p)) slow++;
  return slow / LAST;
}

/** Новая доска: { с какой клетки: на какую }. Лестницы и горки короткие и по возможности не перекрываются. */
export function makeField(random = Math.random) {
  const int = (a, b) => a + Math.floor(random() * (b - a + 1));
  let spare = null;
  for (let tries = 0; tries < 40; tries++) {
    const jumps = {}, used = new Set([1, LAST]), ways = [];
    const lay = (up) => {
      let best = null;
      for (let guess = 0; guess < 200 && !(best && !best.clash); guess++) {
        const from = up ? int(3, LAST - 11) : int(8, LAST - 1), to = up ? from + int(5, 17) : from - int(8, 19);
        if (to < 2 || to > LAST - 2 || used.has(from) || used.has(to)) continue;
        const [x0, y0] = seatOf(from), [x1, y1] = seatOf(to);
        if (y0 === y1 || Math.abs(x0 - x1) > 2) continue;
        const way = up ? [0, 1, 2, 3, 4].map((k) => [x0 + ((x1 - x0) * k) / 4, y0 + ((y1 - y0) * k) / 4]) : chute(from, to, 6).map(([x, z]) => [x - WIDE / 2, (level(0) - z) / RISE]);
        const clash = ways.reduce((sum, other) => sum + (way.some(([x, y]) => other.some(([u, v]) => Math.hypot(x - u, y - v) < 0.52)) ? 1 : 0), 0);
        if (!best || clash < best.clash) best = { from, to, way, clash };
      }
      if (!best) return false;
      used.add(best.from);
      used.add(best.to);
      ways.push(best.way);
      jumps[best.from] = best.to;
      return true;
    };
    let whole = true;
    for (let i = 0; i < SLIDES + LADDERS; i++) whole = lay(i >= SLIDES) && whole;
    if (!whole) continue;
    spare = jumps;
    const slow = caution(jumps);
    if (slow >= FAIR[0] && slow <= FAIR[1]) return jumps;
  }
  return spare;
}
