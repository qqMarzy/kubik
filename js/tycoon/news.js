// Что случилось в «Магнате» — одной строкой. Телевизор пишет её под кубиками, а телефоны помнят пять последних.
// Записи без слов: у каждого телефона свой язык.

import { pictureFor, CARD_TEXTS } from './cards.js';
import { CELLS, FLOORS } from './city.js';
import { sign } from './signs.js';
import { PLACE_NAMES } from './words.js';
import { format, t } from '../lang.js';

const KEEP = 5;

/** Дела, которые делают подряд: вместо пяти строк про пять домов — одна, про последний. */
const DEEDS = {
  build: () => t('строит'),
  raze: () => t('продаёт дом'),
  pawn: () => t('закладывает'),
  redeem: () => t('выкупает'),
};

/** Добавить запись: в list остаются пять последних. */
export function remember(list, one) {
  const last = list[list.length - 1], same = last && DEEDS[one.k] && last.k === one.k && last.i === one.i;
  return (same ? list.slice(0, -1) : list).concat(one).slice(-KEEP);
}

/**
 * Что написать о записи: { picture, title, text }. names(i) — как зовут игрока. k — что случилось: 'rent' — заплатили хозяину,
 * 'tax' — в фонтан, 'pool' — забрали фонтан, 'card' — сюрприз, 'bought' и 'unsold' — место продано или никому не нужно,
 * 'lift' — застряли, 'broke' — банкрот, 'swap' — обмен и всё из DEEDS.
 */
export function newsOf({ k, i, to, cell, sum, id, level }, names) {
  const place = cell >= 0 ? PLACE_NAMES[CELLS[cell].id]() : '', n = format(sum || 0), name = names(i), other = names(to);
  const picture = k === 'card' ? pictureFor(id) : k === 'pool' ? sign('fountain') : k === 'lift' ? sign('lift') : cell >= 0 ? sign(CELLS[cell].id) : '';
  const row = (title, text = '') => ({ picture, title, text });
  if (k === 'rent') return row(`${name} → ${other}: ${n}`, place);
  if (k === 'tax') return row(`${name} → ${t('Фонтан')}: ${n}`, place);
  if (k === 'pool') return row(`${t('Фонтан')} → ${name}: ${n}`);
  if (k === 'card') return row(`${name}: ${CARD_TEXTS[id].title()}`, CARD_TEXTS[id].text({ name, other, sum }));
  if (k === 'bought') return row(`${name}: ${t('{place} за {n}', { place, n })}`);
  if (k === 'unsold') return row(place, t('Никому не нужно'));
  if (k === 'lift') return row(`${name}: ${t('Лифт застрял!')}`);
  if (k === 'broke') return row(`${name}: ${t('банкрот')}`);
  if (k === 'swap') return row(`${name} ⇄ ${other}${sum ? ` · ${n}` : ''}`, t('Обмен!'));
  return row(`${name} ${DEEDS[k]()}`, `${place}${k === 'build' && level === FLOORS ? ` — ${t('отель')}` : ''}`);
}

/** То же одной строкой. */
export function lineOf(one, names) {
  const { title, text } = newsOf(one, names);
  return text && one.k !== 'card' ? `${title} · ${text}` : title;
}
