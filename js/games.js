// Мини-игры для приставки. У каждой две половины: стол на телевизоре и джойстик на
// телефоне. Как добавить свою — в README.

import { createFarkleTv } from './farkle/tv.js';
import { createFarklePad } from './farkle/pad.js';
import { rulebook } from './farkle/rulebook.js';
import { createLudoTv } from './ludo/tv.js';
import { createLudoPad } from './ludo/pad.js';
import { rulebook as ludoRules } from './ludo/rulebook.js';
import { passed } from './ludo/game.js';
import { timePhrase } from './ludo/words.js';
import { format, percent, t } from './lang.js';

export const GAMES = [
  {
    id: 'farkle',
    title: () => t('Фаркл'),
    players: () => t('2–6 игроков'),
    min: 2,
    max: 6,
    // Что выбирает ведущий: usual — обычное значение (иначе первое), print — как его писать,
    // а hint(значение, сколько игроков) — мелко под ним.
    options: [{ key: 'goal', title: () => t('Играем до'), values: [5000, 10000], print: format }],
    about: ({ goal }) => t('Фаркл до {goal}', { goal: format(goal) }),
    createTable: createFarkleTv,
    createPad: createFarklePad,
    rules: ({ goal }) => rulebook(goal),
    // Счёт в незаконченной партии play (это save() её стола); null — продолжать нечего. print — как его писать.
    board: ({ game, ids }) => (game.phase === 'over' ? null : game.players.map(({ name, score }, i) => ({ id: ids[i], name, score }))),
    print: format,
  },
  {
    id: 'ludo',
    title: () => t('Лудо'),
    players: () => t('2–4 игрока'),
    min: 2,
    max: 4,
    options: [{
      key: 'pieces',
      title: () => t('Фишек у каждого'),
      values: [2, 3, 4],
      usual: 4,
      hint: (pieces, players) => timePhrase(players, pieces),
    }],
    about: ({ pieces }) => t('Лудо, по {n} фишки', { n: pieces }),
    createTable: createLudoTv,
    createPad: createLudoPad,
    rules: ludoRules,
    // Вместо счёта — какая часть пути пройдена.
    board: ({ game, ids }) => (game.phase === 'over' ? null : game.players.map((player, i) => ({ id: ids[i], name: player.name, score: passed(player) }))),
    print: (score) => percent(score / 100),
  },
];

export const MOST = Math.max(...GAMES.map(({ max }) => max)); // столько телефонов помещается в комнату

export const findGame = (id) => GAMES.find((game) => game.id === id) || GAMES[0];
