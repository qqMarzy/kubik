// Память браузера: незаконченные партии, имена, комната приставки. Бывает закрыта,
// например в частном окне, — тогда просто ничего не запоминаем.
//
// Партию мог записать прошлый выпуск игры или следующий, а запись — испортиться. Поэтому у каждой есть
// номер, и прежде чем открыть, её проверяет restore(): непонятную игра не откроет, а начнёт новую.

/** Проверки для записей: целое число от from до to… */
export const number = (value, from = 0, to = Infinity) => Number.isInteger(value) && value >= from && value <= to;
/** …строка… */
export const text = (value) => typeof value === 'string';
/** …и список длиной от from до to, где подходит каждый. */
export const listOf = (value, fits, from = 0, to = Infinity) => Array.isArray(value) && value.length >= from && value.length <= to && value.every((one, i) => fits(one, i));

/** Подписать запись номером, чтобы потом узнать её вид. */
export const stamp = (data, { version }) => data && Object.assign({}, data, { v: version });

/**
 * Разобрать запись. Вернёт её в нынешнем виде или null, если это не она. form — какой она должна быть:
 *   version — номер вида: поменялось то, что лежит в записи, — прибавь единицу;
 *   fits(data) — похожа ли она на то, что мы сами пишем: всё ли на месте и бывают ли такие числа;
 *   older — как из прежнего вида сделать следующий: { 1: (data) => … }.
 * У записей, сделанных до того, как появились номера, вид первый.
 */
export function restore(data, { version, fits, older = {} }) {
  try {
    let now = data, v = data.v === undefined ? 1 : data.v;
    for (; v < version; v++) now = older[v](now);
    return v === version && fits(now) ? stamp(now, { version }) : null;
  } catch (e) {
    return null; // чего-то в ней нет: писали не мы
  }
}

/** Настройки: чего в записи нет или что не подходит, берём из usual. checks — проверка для каждой. */
export function checked(usual, saved, checks) {
  const out = Object.assign({}, usual);
  Object.keys(checks).forEach((key) => saved && checks[key](saved[key]) && (out[key] = saved[key]));
  return out;
}

const failures = {}; // сколько раз подряд игра не открылась с этой записью

export const memory = {
  read(key) {
    try {
      return JSON.parse(localStorage.getItem(key));
    } catch (e) {
      return null;
    }
  },

  write(key, data) {
    try {
      if (data !== null) localStorage.setItem(key, JSON.stringify(data));
      else localStorage.removeItem(key);
    } catch (e) {
      // Не запомнилось — играть это не мешает.
    }
  },

  /** Лежит ли там хоть что-нибудь, пусть и непонятное. */
  has(key) {
    try {
      return localStorage.getItem(key) !== null;
    } catch (e) {
      return false;
    }
  },

  /**
   * Игра открывается с записью key; opening — обещание, что открылась. Не вышло два раза подряд — дело,
   * похоже, в записи: забываем её, иначе эту игру не открыть больше никогда.
   */
  trial(key, opening) {
    return opening.then(() => {
      failures[key] = 0;
    }, (error) => {
      failures[key] = (failures[key] || 0) + 1;
      if (failures[key] > 1) memory.write(key, {}); // такую restore() не отдаст, а игра скажет, что партии больше нет
      throw error;
    });
  },
};
