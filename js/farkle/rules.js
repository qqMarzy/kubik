// Очки в Фаркле. Экран и кубики сюда не заглядывают: только числа.

export const ONE = { 1: 100, 5: 50 }; // по одному кубику
export const THREE = { 1: 1000, 2: 200, 3: 300, 4: 400, 5: 500, 6: 600 };
export const SAME = { 4: 1000, 5: 2000, 6: 3000 }; // четыре, пять и шесть одинаковых
export const STRAIGHT = 1500; // 1-2-3-4-5-6
export const PAIRS = 1500; // три пары, в том числе четыре и два
export const TRIPLETS = 2500; // три и три

/** Сколько бросков из всех 6ⁿ — фарклы, если кубиков n. */
export const BUSTS = [0, 4, 16, 60, 204, 600, 1080];

/** Вероятность фаркла, если бросить n кубиков: от 0 до 1. */
export const risk = (n) => BUSTS[n] / 6 ** n;

const NAMES = {
  1: ['единица', 'единицы', 'единиц'],
  2: ['двойка', 'двойки', 'двоек'],
  3: ['тройка', 'тройки', 'троек'],
  4: ['четвёрка', 'четвёрки', 'четвёрок'],
  5: ['пятёрка', 'пятёрки', 'пятёрок'],
  6: ['шестёрка', 'шестёрки', 'шестёрок'],
};
const COUNT = { 2: 'две', 3: 'три', 4: 'четыре', 5: 'пять', 6: 'шесть' };

const naming = (value, n) => (n === 1 ? NAMES[value][0] : `${COUNT[n]} ${NAMES[value][n < 5 ? 1 : 2]}`);

const count = (values) => {
  const c = [0, 0, 0, 0, 0, 0, 0];
  for (const v of values) c[v]++;
  return c;
};

/** Одинаковые кубики одного числа: лучший способ посчитать все n, или null. */
function group(value, n) {
  const loose = ONE[value] || 0;
  let best = loose ? { points: loose * n, parts: [{ name: naming(value, n), points: loose * n }] } : null;
  for (let k = 3; k <= n; k++) {
    const rest = n - k;
    if (rest && !loose) continue;
    const set = k === 3 ? THREE[value] : SAME[k];
    const points = set + loose * rest;
    if (best && points <= best.points) continue;
    best = { points, parts: [{ name: naming(value, k), points: set }] };
    if (rest) best.parts.push({ name: naming(value, rest), points: loose * rest });
  }
  return best;
}

/**
 * Очки за кубики, если каждый из них входит в какую-нибудь комбинацию:
 * { points, parts: [{ name, points }] }. Если хоть один лишний — null.
 */
export function score(values) {
  if (!values.length) return null;
  const c = count(values);
  let best = { points: 0, parts: [] };
  for (let v = 1; v <= 6 && best; v++) {
    if (!c[v]) continue;
    const part = group(v, c[v]);
    best = part && { points: best.points + part.points, parts: [...best.parts, ...part.parts] };
  }
  if (values.length === 6) {
    const special = (points, name) => {
      if (!best || points > best.points) best = { points, parts: [{ name, points }] };
    };
    const have = c.filter((n) => n > 0);
    if (have.length === 6) special(STRAIGHT, 'стрит');
    if (have.every((n) => n % 2 === 0)) special(PAIRS, 'три пары');
    if (have.length === 2 && have.every((n) => n === 3)) special(TRIPLETS, 'три и три');
  }
  return best;
}

/**
 * Какие кубики отложить, чтобы очков было больше всего; при равных очках — где кубиков
 * меньше. Все false — это фаркл.
 */
export function bestPick(values) {
  let best = 0, points = 0, size = 0;
  // Каждое число от 1 до 2ⁿ − 1 — один из способов выбрать кубики: бит i — это кубик i.
  for (let mask = 1; mask < 2 ** values.length; mask++) {
    const some = values.filter((_, i) => mask & (1 << i));
    const found = score(some);
    if (!found || found.points < points || (found.points === points && some.length >= size)) continue;
    best = mask;
    points = found.points;
    size = some.length;
  }
  return values.map((_, i) => Boolean(best & (1 << i)));
}
