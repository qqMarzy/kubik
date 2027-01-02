// Мини-игры для приставки. У каждой две половины: стол на телевизоре и джойстик на
// телефоне. Как добавить свою — в README.

import { SAVE as farkleSave } from './farkle/game.js';
import { createFarkleTv } from './farkle/tv.js';
import { createFarklePad } from './farkle/pad.js';
import { rulebook } from './farkle/rulebook.js';
import { createLudoTv } from './ludo/tv.js';
import { createLudoPad } from './ludo/pad.js';
import { rulebook as ludoRules } from './ludo/rulebook.js';
import { SAVE as ludoSave, passed } from './ludo/game.js';
import { choices, timePhrase, usual } from './ludo/words.js';
import { rulebook as marathonRules } from './marathon/rulebook.js';
import { minutesOf, planFor } from './evening/words.js';
import { kinds } from './tycoon/words.js';
import { format, percent, plural, t } from './lang.js';

export const GAMES = [
  {
    id: 'farkle',
    title: () => t('Фаркл'),
    players: () => t('2–6 игроков'),
    min: 2,
    max: 6,
    // Что выбирает ведущий: values — из чего, usual — обычное значение (иначе первое); и то и другое
    // может зависеть от числа игроков. print — как его писать, а hint(значение, сколько игроков) —
    // мелко под ним; named — значения словами, им нужно больше места.
    options: [{ key: 'goal', title: () => t('Играем до'), values: [5000, 10000], print: format }],
    about: ({ goal }) => t('Фаркл до {goal}', { goal: format(goal) }),
    createTable: createFarkleTv,
    createPad: createFarklePad,
    rules: ({ goal }) => rulebook(goal), // второе, что сюда приходит, — состояние партии: посреди неё марафон расскажет и о мини-игре
    save: farkleSave, // как выглядит запись о партии: у больших игр она приедет вместе с ними, см. fetchGame()
    // Счёт в незаконченной партии play (это save() её стола); null — продолжать нечего. print — как его писать.
    board: ({ game, ids }) => (game.phase === 'over' ? null : game.players.map(({ name, score }, i) => ({ id: ids[i], name, score }))),
    print: format,
  },
  {
    id: 'ludo',
    title: () => t('Лудо'),
    players: () => t('2–8 игроков'),
    min: 2,
    max: 8,
    options: [{
      key: 'pieces',
      title: () => t('Фишек у каждого'),
      values: choices,
      usual,
      hint: (pieces, players) => timePhrase(players, pieces),
    }],
    about: ({ pieces }) => plural('Лудо, по {n} фишке|Лудо, по {n} фишки|Лудо, по {n} фишек', pieces),
    createTable: createLudoTv,
    createPad: createLudoPad,
    rules: ludoRules,
    save: ludoSave,
    // Вместо счёта — какая часть пути пройдена.
    board: ({ game, ids }) => (game.phase === 'over' ? null : game.players.map((player, i) => ({ id: ids[i], name: player.name, score: passed(game, i) }))),
    print: (score) => percent(score / 100),
  },
  {
    id: 'tycoon',
    title: () => t('Магнат'),
    players: () => t('2–8 игроков'),
    min: 2,
    max: 8,
    options: [{
      key: 'kind',
      title: () => t('Какая партия'),
      values: [1, 2, 3],
      usual: 2,
      print: (kind) => kinds(4)[kind - 1].name,
      named: true,
      hint: (kind, players) => kinds(players)[kind - 1].time,
    }],
    about: ({ kind }) => [t('Магнат, быстрая партия'), t('Магнат'), t('Магнат до последнего')][kind - 1],
    load: () => import('./tycoon/index.js'),
    rules: () => `<p>${t('Загружаю игру…')}</p>`,
    board: ({ game, ids }) => (!game || game.phase === 'over' ? null : game.players.map(({ name, cash }, i) => ({ id: ids[i], name, score: cash }))),
    print: format,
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
  {
    id: 'evening',
    title: () => t('Вечер игр'),
    players: () => t('2–8 игроков'),
    min: 2,
    max: 8,
    options: [{
      key: 'length',
      title: () => t('Какой вечер'),
      values: [1, 2, 3],
      usual: 2,
      print: (length) => [t('Короткий'), t('Обычный'), t('Долгий')][length - 1],
      named: true,
      hint(length, players) {
        const { laps, ring } = planFor(players, length), time = t('{n} мин', { n: minutesOf(length) });
        return `${ring ? plural('{n} круг|{n} круга|{n} кругов', laps) : t('дорога')}<br>${time}`;
      },
    }],
    about: ({ length }) => [t('Короткий вечер игр'), t('Вечер игр'), t('Долгий вечер игр')][length - 1],
    load: () => import('./evening/index.js'),
    // Правила с картинками клеток приедут вместе с самой игрой, см. fetchGame().
    rules: () => `<p>${t('Загружаю игру…')}</p>`,
    board: ({ game, ids, names }) => (!game || game.phase === 'over' ? null : names.map((name, i) => ({ id: ids[i], name, score: game.men[i].coins }))),
    print: format,
  },
];

/** Из чего выбирает ведущий, когда игроков столько. */
export const valuesOf = ({ values }, players) => (typeof values === 'function' ? values(players) : values);

/** Что стоит в настройках игры: чего ведущий не выбирал или что не подходит такому числу игроков, то обычное. */
export function settled(game, options, players) {
  const out = {};
  game.options.forEach(({ key, values, usual: often }) => {
    const list = valuesOf({ values }, players);
    out[key] = list.includes(options[key]) ? options[key] : typeof often === 'function' ? often(players) : often === undefined ? list[0] : often;
  });
  return out;
}

/** Загрузить всё, что игре понадобится. Повторный вызов ничего не стоит. */
export function fetchGame(game) {
  if (game.createTable) return Promise.resolve(game);
  if (!game.going) {
    game.going = game.load().then((parts) => Object.assign(game, { createTable: parts.createTable, createPad: parts.createPad, rules: parts.rulebook || game.rules, save: parts.SAVE }), (error) => {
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
