// Порядок игр в марафоне, места и очки. Экрана здесь нет, поэтому всё это проверяет tools/check.mjs.

import { listOf, number, text } from '../memory.js';
import { HUES } from './hues.js';

/** Как выглядит запись о марафоне, см. restore() в memory.js. Поменялось то, что в ней лежит, — прибавь к version единицу. */
export const SAVE = {
  version: 1,
  fits({ party }) {
    const { ids, names, hues, count, plan, passed = [], round, totals, wins } = party, n = ids.length;
    return listOf(ids, text, 2, HUES.length) && listOf(names, text, n, n) && listOf(hues, (hue) => HUES.includes(hue), n, n)
      && number(count, 1) && listOf(plan, text, 1) && listOf(passed, text) && number(round, 0, plan.length)
      && [totals, wins].every((list) => listOf(list, (one) => number(one), n, n));
  },
};

const PRIZES = [5, 3, 2]; // за первое, второе и третье место в перебивке…
const REST = 1; // …а остальным

/** Очки за место: 0 — не участвовал. Мини-игра вдвое дороже перебивки, последняя — ещё вдвое. */
export const points = (place, short, last) => (place ? (PRIZES[place - 1] || REST) * (short ? 1 : 2) * (last ? 2 : 1) : 0);

/**
 * Места по числам: чем больше, тем выше; у равных место одно на всех. null — не участвовал.
 * won — хоть у кого-то что-то вышло: если нет, то и первого места не будет ни у кого.
 */
export const ranking = (scores, won = true) => scores.map((mine) => (mine === null || !won ? 0 : 1 + scores.filter((other) => other !== null && other > mine).length));

/**
 * Сколько чего дать, когда играют n человек: вдвоём, втроём-вчетвером и от пятерых. Мало игроков — и поле, и выбор меньше: пусть
 * соперники всё время мешают друг другу.
 */
export const fit = (n, two, few, many) => (n < 3 ? two : n < 5 ? few : many);

/** Перетасовать копию списка. */
export function shuffle(list, random = Math.random) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const k = Math.floor(random() * (i + 1));
    [out[i], out[k]] = [out[k], out[i]];
  }
  return out;
}

/** Мешок: достаём по одной, пока не кончатся, потом складываем всё обратно. Одну и ту же дважды подряд не даём. */
function bag(list, random) {
  let left = [], last = null;
  return () => {
    if (!left.length) {
      left = shuffle(list, random);
      if (left.length > 1 && left[left.length - 1] === last) left.unshift(left.pop());
    }
    last = left.pop();
    return last;
  };
}

/**
 * Порядок на вечер: count мини-игр, а между ними перебивки. Обычно по одной, но иногда две подряд
 * или ни одной, чтобы нельзя было угадать. Начинается с перебивки, кончается мини-игрой.
 */
export function makePlan(count, minis, shorts, random = Math.random) {
  const mini = bag(minis, random), short = bag(shorts, random), plan = [];
  let owed = 1;
  for (let i = 0; i < count; i++) {
    const now = i === 0 ? 1 : owed <= 0 ? 0 : owed > 1 || random() < 0.7 ? Math.min(owed, 2) : 0;
    for (let k = 0; k < now; k++) plan.push(short());
    owed += 1 - now;
    plan.push(mini());
  }
  return plan;
}

/**
 * Ведущему игра на месте at не по душе: ставим вместо неё другую из kind — это все игры того же вида.
 * Отвергнутая за вечер больше не вернётся (passed — список таких), пока ведущий не перебрал все.
 */
export function another(plan, at, kind, passed, random = Math.random) {
  const id = plan[at];
  let left = kind.filter((one) => one !== id && !passed.includes(one));
  if (!left.length) {
    for (let i = passed.length - 1; i >= 0; i--) if (kind.includes(passed[i])) passed.splice(i, 1);
    left = kind.filter((one) => one !== id);
  }
  if (!left.length) return;
  passed.push(id);
  const ours = (one) => kind.includes(one);
  const times = (one) => plan.filter((other) => other === one).length;
  for (let k = at; k < plan.length; k++) {
    if (plan[k] !== id) continue;
    // Лучше всего та, что сегодня реже остальных, и не та же, что прямо перед ней или сразу после.
    const near = [plan.slice(0, k).reverse().find(ours), plan.slice(k + 1).find(ours)];
    const free = left.filter((one) => !near.includes(one)), from = free.length ? free : left;
    const least = Math.min(...from.map(times)), rare = from.filter((one) => times(one) === least);
    plan[k] = rare[Math.floor(random() * rare.length)];
  }
}

/** Игроки по порядку: у кого больше очков, тот раньше; при равных — кто раньше вошёл. */
export const standing = (totals) => totals.map((total, i) => i).sort((a, b) => totals[b] - totals[a] || a - b);
