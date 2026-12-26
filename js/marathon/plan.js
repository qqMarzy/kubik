// Порядок игр в марафоне, места и очки. Экрана здесь нет, поэтому всё это проверяет tools/check.mjs.

const PRIZES = [5, 3, 2]; // за первое, второе и третье место в перебивке…
const REST = 1; // …а остальным

/** Очки за место: 0 — не участвовал. Мини-игра вдвое дороже перебивки, последняя — ещё вдвое. */
export const points = (place, short, last) => (place ? (PRIZES[place - 1] || REST) * (short ? 1 : 2) * (last ? 2 : 1) : 0);

/** Места по числам: чем больше, тем выше; у равных место одно на всех. null — не участвовал. */
export const ranking = (scores) => scores.map((mine) => (mine === null ? 0 : 1 + scores.filter((other) => other !== null && other > mine).length));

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

/** Игроки по порядку: у кого больше очков, тот раньше; при равных — кто раньше вошёл. */
export const standing = (totals) => totals.map((total, i) => i).sort((a, b) => totals[b] - totals[a] || a - b);
