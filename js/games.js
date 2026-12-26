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
import { rulebook as marathonRules } from './marathon/rulebook.js';
import { format, percent, plural, t } from './lang.js';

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
  {
    id: 'marathon',
    title: () => t('Марафон'),
    players: () => t('2–8 игроков'),
    min: 2,
    max: 8,
    options: [{
      key: 'rounds',
      title: () => t('Сколько мини-игр'),
      values: [5, 10, 15, 20, 30],
      usual: 10,
      // Мини-игра с перебивкой, правилами и таблицей — примерно две минуты с небольшим.
      hint: (rounds) => t('{n} мин', { n: Math.round((rounds * 2.2) / 5) * 5 }),
    }],
    about: ({ rounds }) => plural('Марафон: {n} мини-игра|Марафон: {n} мини-игры|Марафон: {n} мини-игр', rounds),
    // Мини-игр много, и нужны они только здесь: загружаем их, когда открыли приставку.
    load: () => import('./marathon/index.js'),
    rules: marathonRules,
    board: ({ party }) => (party.round >= party.plan.length ? null : party.names.map((name, i) => ({ id: party.ids[i], name, score: party.totals[i] }))),
    print: format,
  },
];

/** Загрузить всё, что игре понадобится. Повторный вызов ничего не стоит. */
export function fetchGame(game) {
  if (game.createTable) return Promise.resolve(game);
  if (!game.going) {
    game.going = game.load().then((parts) => Object.assign(game, { createTable: parts.createTable, createPad: parts.createPad }), (error) => {
      game.going = null; // сеть моргнула: попробуем ещё раз
      throw error;
    });
  }
  return game.going;
}

/**
 * Игра не загрузилась, хотя сеть есть: скорее всего, сайт обновился, пока страница была открыта, а
 * старое с новым не работает. Открываем страницу заново, но не чаще раза в пять минут. Вернёт,
 * получилось ли.
 */
export function renew() {
  try {
    if (navigator.onLine === false || Date.now() - Number(sessionStorage.getItem('renewed')) < 300000) return false;
    sessionStorage.setItem('renewed', Date.now());
    location.reload();
    return true;
  } catch (e) {
    return false; // память закрыта: не рискуем перезагружаться по кругу
  }
}

export const fetchAll = () => GAMES.forEach((game) => fetchGame(game).catch(() => {}));

export const MOST = Math.max(...GAMES.map(({ max }) => max)); // столько телефонов помещается в комнату

export const findGame = (id) => GAMES.find((game) => game.id === id) || GAMES[0];
