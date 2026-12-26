// Партия в Фаркл: чей ход, что отложено, сколько очков на кону. Состояние —
// простой объект, поэтому его можно сохранить и продолжить партию позже.
//
// phase: 'ready'  — игрок ещё не бросал;
//        'choose' — кубики лежат, решаем: бросить ещё или забрать очки;
//        'bust'   — фаркл, очки хода сгорели;
//        'over'   — партия окончена.

import { listOf, number, text } from '../memory.js';
import { bestPick, score } from './rules.js';

export const DICE = 6;

export function newGame(names, goal, first = 0) {
  return {
    // Кроме счёта — о чём рассказать в конце: лучший ход, сколько фарклов и сгоревших очков.
    players: names.map((name) => ({ name, score: 0, best: 0, busts: 0, burnt: 0 })),
    goal,
    first,
    turn: first,
    last: null, // кто первым набрал goal: после него у остальных по одному ходу
    ...fresh(),
  };
}

/**
 * Как выглядит запись о партии, см. restore() в memory.js. Поменялось то, что в ней лежит, — прибавь к
 * version единицу и научи older переделывать прежнюю. ids — номера телефонов, они есть только на приставке.
 */
export const SAVE = {
  version: 1,
  fits({ game, event, ids }) {
    const { players, goal, first, turn, last, phase, roll: lying, picked, kept, bank } = game, n = players.length;
    const seat = (i) => number(i, 0, n - 1), die = (value) => number(value, 1, 6), dice = phase === 'choose' || phase === 'bust' ? DICE : 0;
    return listOf(players, ({ name, score: points, best = 0, busts = 0, burnt = 0 }) => text(name) && [points, best, busts, burnt].every((one) => number(one)), 2, 6)
      && number(goal, 1, 1e5) && seat(first) && seat(turn) && (last === null || seat(last)) && ['ready', 'choose', 'bust', 'over'].includes(phase) && number(bank)
      && listOf(lying, die) && listOf(kept, die) && kept.length + lying.length === dice && listOf(picked, (on) => typeof on === 'boolean', lying.length, lying.length)
      && (!event || (seat(event.who) && ['take', 'bust', 'skip'].includes(event.what) && number(event.points || 0)))
      && (!ids || listOf(ids, text, n, n));
  },
};

const fresh = () => ({ phase: 'ready', roll: [], picked: [], kept: [], bank: 0 });

const chosen = (game) => game.roll.filter((_, i) => game.picked[i]);

/** Очки за последний бросок и из чего они сложились. */
export const pickScore = (game) => score(chosen(game)) || { points: 0, parts: [] };

/** Сколько очков на кону: отложенное раньше за этот ход плюс последний бросок. */
export const pot = (game) => game.bank + pickScore(game).points;

/** Сколько кубиков полетит, если бросить сейчас. */
export function diceLeft(game) {
  if (game.phase === 'ready') return DICE;
  const left = DICE - game.kept.length - chosen(game).length;
  return left || DICE; // сыграли все шесть — бросаем их заново
}

export const canRoll = (game) => game.phase === 'ready' || game.phase === 'choose';
export const canTake = (game) => game.phase === 'choose';

/**
 * Бросок: values — что выпало, их ровно diceLeft(game). Кубики с очками откладываются
 * сами: picked — какие из них.
 */
export function roll(game, values) {
  if (game.phase === 'choose') {
    game.bank = pot(game);
    game.kept = [...game.kept, ...chosen(game)];
    if (game.kept.length === DICE) game.kept = [];
  }
  game.roll = values;
  game.picked = bestPick(values);
  game.phase = game.picked.some(Boolean) ? 'choose' : 'bust';
}

/** Забрать очки или, после фаркла, просто передать ход следующему по кругу. */
export function endTurn(game) {
  const player = game.players[game.turn];
  if (game.phase === 'choose') {
    const points = pot(game);
    player.score += points;
    player.best = Math.max(player.best || 0, points);
    if (player.score >= game.goal && game.last === null) game.last = game.turn;
  } else if (game.phase === 'bust') {
    player.busts = (player.busts || 0) + 1;
    player.burnt = (player.burnt || 0) + game.bank;
  }
  Object.assign(game, fresh());
  game.turn = (game.turn + 1) % game.players.length;
  if (game.turn === game.last) game.phase = 'over';
}

/** Какое место занимает игрок i: у равных счётов место общее. */
export const rank = ({ players }, i) => players.filter(({ score: other }) => other > players[i].score).length + 1;

/** Лидеры по очкам: один или несколько, если ничья. */
export function leaders(game) {
  const top = Math.max(...game.players.map((p) => p.score));
  return top ? game.players.map((p, i) => i).filter((i) => game.players[i].score === top) : [];
}
