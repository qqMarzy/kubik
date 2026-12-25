// Мини-игры для приставки. У каждой две половины: стол на телевизоре и джойстик на
// телефоне. Как добавить свою — в README.

import { createFarkleTv } from './farkle/tv.js';
import { createFarklePad } from './farkle/pad.js';
import { rulebook } from './farkle/rulebook.js';
import { t } from './lang.js';

export const GAMES = [
  {
    id: 'farkle',
    title: () => t('Фаркл'),
    min: 2, // сколько нужно игроков
    max: 6,
    options: [{ key: 'goal', title: () => t('Играем до'), values: [5000, 10000] }], // первое значение — обычное
    createTable: createFarkleTv,
    createPad: createFarklePad,
    rules: ({ goal }) => rulebook(goal),
    // Счёт в незаконченной партии play (это save() её стола); null — продолжать нечего.
    board: ({ game, ids }) => (game.phase === 'over' ? null : game.players.map(({ name, score }, i) => ({ id: ids[i], name, score }))),
  },
];

export const findGame = (id) => GAMES.find((game) => game.id === id) || GAMES[0];
