// Общее у страниц и сервера: код комнаты — шесть знаков с экрана телевизора — и версия связи.

export const VERSION = 1; // записки страницы и сервера; меняется, только если прежние стали непонятны

// Здесь нет знаков, которые издалека не отличить: 8 и B, 5 и S, 2 и Z, 0 и O, 1 и I. Нет и гласных: код не сложится в слово.
export const SIGNS = '23456789CDFGHJKLMNPRTVWX';
export const LENGTH = 6;

// Русские буквы, которые выглядят как латинские, и буквы, которых в кодах нет: их приняли за похожую цифру.
const TWINS = { А: 'A', В: '8', Е: 'E', К: 'K', М: 'M', Н: 'H', О: 'O', Р: 'P', С: 'C', Т: 'T', У: 'Y', Х: 'X', B: '8', S: '5', Z: '2' };
const SHAPE = new RegExp(`^[${SIGNS}]{${LENGTH}}$`);

export const isCode = (code) => SHAPE.test(code);

/** Двумя тройками: так его легче прочитать и продиктовать. */
export const spaced = (code) => `${code.slice(0, 3)} ${code.slice(3)}`;

/**
 * Что набрали, вставили или прочитала камера → { code, ticket, odd }. Годится и код в любом виде — с пробелом,
 * дефисом, маленькими или русскими буквами, — и вся ссылка из QR-кода. ticket — билет из неё, см. relay/door.js;
 * odd — первый знак, которого в кодах не бывает: исправить его мы не можем, пусть сверят с экраном.
 */
export function readCode(text) {
  const [, found, ticket = ''] = String(text).slice(-300).match(/([^#/]*?)(?:\.([\w-]{22}))?\s*$/);
  let code = '', odd = '';
  for (const sign of found.toUpperCase().replace(/[\s.-]/g, '')) {
    const mine = TWINS[sign] || sign;
    if (SIGNS.includes(mine)) code += mine;
    else odd = odd || sign;
  }
  return { code: code.slice(0, LENGTH), ticket: isCode(code) ? ticket : '', odd };
}
