// Слова Лудо: одни и те же на общем телефоне, телевизоре и джойстике.

import { plural, t } from '../lang.js';
import { LAST } from './field.js';
import { TRIES } from './game.js';

/** Нужна ли шестёрка, чтобы вообще пойти: на дорожке никого нет, а кто-то ещё не вышел. */
const needsSix = ({ players, turn }) => !players[turn].pieces.some((place) => place >= 0 && place <= LAST);

/** Почему бросать снова или сколько осталось попыток; если говорить нечего — ''. */
export function chancePhrase(game) {
  if (game.again) return t('Шестёрка! Ещё бросок');
  if (!needsSix(game)) return '';
  const left = TRIES - game.tries;
  return `${t('Нужна шестёрка')}. ${plural('Ещё {n} попытка|Ещё {n} попытки|Ещё {n} попыток', left)}`;
}

/** Кружки по числу фишек: закрашены те, что уже дома. */
export const pegs = (n, count) => Array.from({ length: count }, (_, i) => `<i${i < n ? ' class="on"' : ''}></i>`).join('');

// Сколько минут длится обычная партия: по числу игроков и фишек у каждого.
const LONG = { 2: { 2: 5, 3: 8, 4: 12 }, 3: { 2: 8, 3: 14, 4: 20 }, 4: { 2: 11, 3: 20, 4: 30 } };
export const timePhrase = (players, pieces) => plural('{n} минута|{n} минуты|{n} минут', LONG[Math.min(Math.max(players, 2), 4)][pieces]);
