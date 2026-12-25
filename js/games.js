// Мини-игры для приставки. У каждой две половины: стол на телевизоре и джойстик на
// телефоне. Как добавить свою — в README.

import { createFarkleTv } from './farkle/tv.js';
import { createFarklePad } from './farkle/pad.js';
import { rulebook } from './farkle/rulebook.js';

export const GAMES = [
  {
    id: 'farkle',
    title: 'Фаркл',
    min: 2, // сколько нужно игроков
    max: 6,
    options: [{ key: 'goal', title: 'Играем до', values: [5000, 10000] }], // первое значение — обычное
    createTable: createFarkleTv,
    createPad: createFarklePad,
    rules: ({ goal }) => rulebook(goal),
  },
];

export const findGame = (id) => GAMES.find((game) => game.id === id) || GAMES[0];
