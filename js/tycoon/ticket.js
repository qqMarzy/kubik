// Карточка места: что это, сколько стоит и сколько за него берут. Одинаковая на телевизоре и на телефонах.

import { CELLS, RIDES, WATTS, setOf } from './city.js';
import { heat, rentOf, whole } from './game.js';
import { sign } from './signs.js';
import { DISTRICT_NAMES, PLACE_NAMES } from './words.js';
import { COIN } from '../evening/cards.js';
import { format, t } from '../lang.js';

const roof = (body) => `<svg class="roof" viewBox="0 0 20 20" aria-hidden="true">${body}</svg>`;
export const HOUSE = roof('<path d="M3.5 9h13v9.5h-13z" fill="var(--die)"/><path d="M1 10L10 1.5 19 10z" fill="var(--red)"/><path d="M8 12h4v6.5H8z" fill="var(--pip)"/>');
export const HOTEL = roof('<path d="M2 5h16v14H2z" fill="var(--die)"/><path d="M1 1.5h18v4.5H1z" fill="var(--yellow)"/><path d="M4.5 8.5h3v3h-3zM8.5 8.5h3v3h-3zM12.5 8.5h3v3h-3zM4.5 13.5h3v3h-3zM12.5 13.5h3v3h-3zM8.5 13h3v6h-3z" fill="var(--pip)"/>');

/** Монеты: значок и число. */
export const coins = (n) => `${COIN}<b>${format(n)}</b>`;

/** Дома рядом: сколько их — столько и значков. */
export const homes = (level) => (level > 4 ? HOTEL : HOUSE.repeat(level));

/** Строчки платы: [подпись, плата, действует ли сейчас]. */
function fees(game, cell) {
  const { kind, rents } = CELLS[cell], own = game.own[cell] >= 0 && !game.pawned[cell], mine = setOf(cell).filter((k) => own && game.own[k] === game.own[cell]).length;
  if (kind === 'ride') return RIDES.map((sum, k) => [t('{n} из {all}', { n: k + 1, all: 4 }), format(sum), mine === k + 1]);
  if (kind === 'works') return WATTS.map((rate, k) => [t('{n} из {all}', { n: k + 1, all: 2 }), `×${rate}`, mine === k + 1]);
  return rents.map((sum, level) => [level ? homes(level) : t('Без домов'), format(sum * (!level && own && whole(game, cell) ? 2 : 1)), own && game.level[cell] === level]);
}

/** Мелко под платой: чего в таблице не видно. */
function hint(cell) {
  const { kind, floor } = CELLS[cell];
  if (kind === 'works') return t('умножаем на очки с кубиков');
  if (kind === 'ride') return t('чем больше транспорта, тем дороже');
  return t('весь район — плата вдвое, и можно строить: дом {n}', { n: floor });
}

/** Разметка карточки. Имена игроков сюда не попадают: их вставляют отдельно, см. .owner. */
export const ticket = (game, cell) => `
  <div class="ticket">
    <i class="emblem">${sign(CELLS[cell].id)}</i>
    <div class="about"><b>${PLACE_NAMES[CELLS[cell].id]()}</b><span>${CELLS[cell].kind === 'shop' ? DISTRICT_NAMES[CELLS[cell].district]() : ''}</span></div>
    <ul class="fees">${fees(game, cell).map(([label, sum, on]) => `<li${on ? ' class="on"' : ''}><span>${label}</span><b>${sum}</b></li>`).join('')}</ul>
    <p class="tip">${hint(cell)}</p>
  </div>`;

/** Сколько заплатит гость сейчас: у станции — множитель. */
export function feeOf(game, cell) {
  const { own } = game;
  if (CELLS[cell].kind !== 'works') return rentOf(game, cell, 7, heat(game));
  return WATTS[setOf(cell).filter((k) => own[k] === own[cell]).length - 1] * heat(game);
}

/** Что написать на клетке: цена, плата гостя или сколько лежит в фонтане. */
export function priceOf(cell, { rent = 0, pool = 0, owned = false }) {
  const { kind, price, sum } = CELLS[cell];
  if (kind === 'fountain') return format(pool);
  if (kind === 'start') return '+200';
  if (kind === 'tax') return `−${sum}`;
  if (!price) return '';
  if (!owned) return format(price);
  return kind === 'works' ? `×${rent}` : `−${format(rent)}`;
}
