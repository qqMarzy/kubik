// Очки в Фаркле. Экран и кубики сюда не заглядывают: только числа.

export const ONE = { 1: 100, 5: 50 }; // по одному кубику
export const THREE = { 1: 1000, 2: 200, 3: 300, 4: 400, 5: 500, 6: 600 };
export const SAME = { 4: 1000, 5: 2000, 6: 3000 }; // четыре, пять и шесть одинаковых
export const STRAIGHT = 1500; // 1-2-3-4-5-6
export const PAIRS = 1500; // три пары, в том числе четыре и два
export const TRIPLETS = 2500; // три и три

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

/** Все способы выбрать кубики из броска: битовые маски от одного кубика до всех. */
const masks = (n) => Array.from({ length: 2 ** n - 1 }, (_, i) => i + 1);
const take = (values, mask) => values.filter((_, i) => mask & (1 << i));
const toMask = (picked) => picked.reduce((m, on, i) => (on ? m | (1 << i) : m), 0);
const toPicked = (mask, n) => Array.from({ length: n }, (_, i) => Boolean(mask & (1 << i)));
const size = (mask) => mask.toString(2).replace(/0/g, '').length;

/** Самый дорогой выбор среди масок, подходящих под условие; при равенстве — где меньше кубиков. */
function richest(values, fits) {
  let best = 0, points = 0;
  for (const mask of masks(values.length)) {
    if (!fits(mask)) continue;
    const found = score(take(values, mask));
    const s = found ? found.points : 0;
    if (s > points || (s === points && s > 0 && size(mask) < size(best))) {
      best = mask;
      points = s;
    }
  }
  return best;
}

/** Какие кубики отложить, чтобы очков было больше всего. Все false — это фаркл. */
export const bestPick = (values) => toPicked(richest(values, () => true), values.length);

/** Какие кубики вообще могут принести очки в этом броске. */
export function useful(values) {
  let all = 0;
  for (const mask of masks(values.length)) if (score(take(values, mask))) all |= mask;
  return toPicked(all, values.length);
}

/**
 * Игрок коснулся кубика i. Снимаем его или добавляем — вместе с теми, без кого
 * комбинация не считается: три двойки отмечаются и снимаются разом.
 */
export function touch(values, picked, i) {
  const now = toMask(picked), bit = 1 << i;
  if (now & bit) {
    const left = now & ~bit;
    return toPicked(richest(values, (mask) => (mask & left) === mask), values.length);
  }
  const want = now | bit;
  let best = 0;
  for (const mask of masks(values.length)) {
    if ((mask & want) !== want || !score(take(values, mask))) continue;
    if (!best || size(mask) < size(best)) best = mask;
  }
  return best ? toPicked(best, values.length) : picked;
}
