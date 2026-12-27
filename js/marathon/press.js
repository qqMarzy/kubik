// Нажатия с телефонов, какими их ждут мини-игры. Телефон может прислать что угодно, а одного «не числа» хватит, чтобы фишка
// застряла навсегда. Поэтому смотрим здесь, за все мини-игры сразу.

const MUCH = 1e9; // больше числа в нажатиях не бывают: самые большие — номера карт
const LONG = 40; // и списков длиннее не бывает

const isNumber = (v) => typeof v === 'number' && Math.abs(v) <= MUCH;
const isWhole = (v) => isNumber(v) && v === Math.round(v);
const isAnswer = (v) => typeof v === 'boolean';
const isList = (v) => Array.isArray(v) && v.length <= LONG && v.every(isWhole);

// Поля у всех мини-игр называются одинаково: x и y — дробные числа, yes и ready — да или нет, list, values и place — списки.
// Всё остальное — целые числа. Понадобилось новое поле не с числом — вписать его сюда.
const FIELDS = { x: isNumber, y: isNumber, yes: isAnswer, ready: isAnswer, list: isList, values: isList, place: isList };

/**
 * Нажатие, которое можно отдать мини-игре, или null. Время называет сам телефон, но раньше began — начала игры — и позже, чем
 * пришла записка, нажать не могли.
 */
export function tidy(what, began) {
  const { do: name, time } = what, rest = Object.keys(what).filter((key) => key !== 'do' && key !== 'time');
  if (typeof name !== 'string' || typeof time !== 'number' || !rest.every((key) => (FIELDS[key] || isWhole)(what[key]))) return null;
  return Object.assign({}, what, { time: Math.min(Math.max(time, began), Date.now()) });
}

/** Годятся ли рычаги: в них числа и ничего больше. letters — эта мини-игра шлёт ещё и строку. */
export const isKeys = (keys, letters = false) => keys.length > 0 && keys.every((v) => isNumber(v) || (letters && typeof v === 'string'));
