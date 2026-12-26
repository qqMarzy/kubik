// Языки. Игра написана по-русски, и русская надпись прямо в коде — это и ключ к
// переводам: t('Твой ход!'). Сами переводы — в js/lang/, по файлу на язык. Если для
// какой-то надписи перевода нет, она останется русской, а tools/check.mjs об этом скажет.
//
// Язык у каждого устройства свой: сначала тот, что стоит в телефоне, потом можно
// выбрать другой в настройках. Телевизор говорит на языке ведущего, см. party/tv.js.

import { memory } from './memory.js';
import { safely } from './safe.js';

export const LANGS = [
  { id: 'ru', name: 'Русский', locale: 'ru-RU' },
  { id: 'uk', name: 'Українська', locale: 'uk-UA' },
  { id: 'en', name: 'English', locale: 'en-US' },
  { id: 'de', name: 'Deutsch', locale: 'de-DE' },
  { id: 'pl', name: 'Polski', locale: 'pl-PL' },
  { id: 'es', name: 'Español', locale: 'es-ES' },
  { id: 'fr', name: 'Français', locale: 'fr-FR' },
  { id: 'it', name: 'Italiano', locale: 'it-IT' },
  { id: 'pt', name: 'Português', locale: 'pt-BR' },
  { id: 'tr', name: 'Türkçe', locale: 'tr-TR' },
];
const NEAR = { be: 'ru', kk: 'ru', ky: 'ru', tg: 'ru', tt: 'ru', uz: 'ru', gl: 'es', ca: 'es', szl: 'pl' }; // своего перевода нет, но этот поймут
const PATIENCE = 2500; // если перевод грузится дольше, начинаем по-русски, а он подменит надписи потом

const find = (id) => LANGS.find((one) => one.id === id);
const watchers = [];
let now = LANGS[0];
let words = {}; // русская надпись → перевод
let wanted = '';

/** Язык из настроек телефона: первый из них, который мы знаем. */
function guess() {
  const list = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || ''];
  for (const tag of list) {
    const id = String(tag).toLowerCase().split(/[-_]/)[0];
    if (find(id)) return id;
    if (NEAR[id]) return NEAR[id];
  }
  return 'en';
}

const fill = (text, values) => text.replace(/\{(\w+)\}/g, (whole, key) => (key in values ? values[key] : whole));

/** Надпись на нужном языке; {имя} в ней заменяется на values.имя. */
export const t = (text, values = {}) => fill(words[text] || text, values);

/** Какая из форм «{n} кубик|{n} кубика|{n} кубиков» подходит к числу n. */
function form(n) {
  const ones = n % 10, tens = n % 100;
  const few = ones > 1 && ones < 5 && (tens < 12 || tens > 14);
  if (now.id === 'pl') return n === 1 ? 0 : few ? 1 : 2;
  if (now.id === 'ru' || now.id === 'uk') return ones === 1 && tens !== 11 ? 0 : few ? 1 : 2;
  if (now.id === 'fr') return n < 2 ? 0 : 1;
  return n === 1 ? 0 : 1;
}

/** То же, но форма зависит от числа n: plural('{n} кубик|{n} кубика|{n} кубиков', 3). */
export function plural(forms, n) {
  const list = (words[forms] || forms).split('|');
  return fill(list[Math.min(form(n), list.length - 1)], { n: Number(n) });
}

/**
 * Число и доля так, как их пишут на этом языке. Их вставляют и прямо в разметку, а число могли
 * прислать, поэтому здесь и в plural() выходит только число: чужая строка станет «NaN», а не тегом.
 */
export const format = (n) => Number(n).toLocaleString(now.locale);
export const percent = (part) => Number(part).toLocaleString(now.locale, { style: 'percent' });

/**
 * Перевести готовую разметку: у надписей в ней есть пометка data-t, а у кнопок без надписи,
 * чьё название слышит только экранный диктор, — data-t-label.
 */
export function translate(root) {
  root.querySelectorAll('[data-t]').forEach((el) => {
    if (!el.dataset.t) el.dataset.t = el.textContent;
    el.textContent = t(el.dataset.t);
  });
  root.querySelectorAll('[data-t-label]').forEach((el) => {
    if (!el.dataset.tLabel) el.dataset.tLabel = el.getAttribute('aria-label');
    el.setAttribute('aria-label', t(el.dataset.tLabel));
  });
}

export const lang = {
  /** Какой язык сейчас: 'ru', 'en'… */
  get id() {
    return now.id;
  },

  /** Выбрал ли его человек сам. */
  get chosen() {
    return Boolean(find(memory.read('lang')));
  },

  /** Сообщать, когда язык сменился. */
  watch: (fn) => watchers.push(fn),

  /** Заговорить на языке id; если перевод не загрузился, всё остаётся как было. */
  async use(id) {
    const next = find(id);
    if (!next || wanted === id) return;
    wanted = id;
    let book = {};
    try {
      if (id !== 'ru') book = (await import(`./lang/${id}.js`)).default;
    } catch (e) {
      if (wanted === id) wanted = now.id;
      return;
    }
    if (wanted !== id) return; // пока грузился, выбрали другой
    now = next;
    words = book;
    document.documentElement.lang = id;
    translate(document);
    watchers.forEach((fn) => safely(fn)); // один экран не перевёлся — остальные переведутся
  },

  /** Человек выбрал язык сам: запоминаем. */
  choose(id) {
    memory.write('lang', id);
    return lang.use(id);
  },

  /** Первый язык страницы. */
  start() {
    const late = new Promise((done) => setTimeout(done, PATIENCE));
    return Promise.race([lang.use(lang.chosen ? memory.read('lang') : guess()), late]);
  },
};
