// Запас готовых звуков. Считать звук в ту секунду, когда он нужен, поздно, поэтому всё
// готовится заранее, по одному и пока браузеру нечем заняться: иначе на телевизоре
// дёргалась бы картинка.

const shelf = {};
const queue = [];
let busy = false;

const idle = (fn) => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 400 }) : setTimeout(fn, 16));

function cook() {
  const next = queue.shift();
  if (!next) {
    busy = false;
    return;
  }
  next();
  idle(cook);
}

/** Заказать звук: make(rate) вернёт отсчёты, rate — сколько их в секунду. */
export function order(name, rate, make) {
  queue.push(() => (shelf[name] = { data: make(rate), rate, buffer: null }));
  if (!busy) {
    busy = true;
    idle(cook);
  }
}

/** Готовый звук или undefined, если до него ещё не дошла очередь. */
export const take = (name) => shelf[name];
