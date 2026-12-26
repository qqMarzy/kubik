// Слова Лудо: одни и те же на общем телефоне, телевизоре и джойстике.

import { plural, t } from '../lang.js';
import { TRIES, onTrack } from './game.js';

/** Нужна ли шестёрка, чтобы вообще пойти: на дорожке никого нет, а кто-то ещё не вышел. */
const needsSix = (game) => !game.players[game.turn].pieces.some((place) => onTrack(game, place));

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
const LONG = {
  2: { 2: 5, 3: 8, 4: 12 }, 3: { 2: 8, 3: 14, 4: 20 }, 4: { 2: 11, 3: 20, 4: 30 },
  5: { 1: 5, 2: 15, 3: 35 }, 6: { 1: 6, 2: 25, 3: 60 }, 7: { 1: 8, 2: 35 }, 8: { 1: 10, 2: 45 },
};
export const timePhrase = (players, pieces) => plural('{n} минута|{n} минуты|{n} минут', LONG[Math.min(Math.max(players, 2), 8)][pieces]);

/** По скольку фишек может быть у каждого: на звезде круг длиннее и своего хода ждать дольше, поэтому их меньше. */
export const choices = (players) => (players > 6 ? [1, 2] : players > 4 ? [1, 2, 3] : [2, 3, 4]);
/** И сколько их обычно. */
export const usual = (players) => (players > 6 ? 1 : players > 4 ? 2 : 4);
