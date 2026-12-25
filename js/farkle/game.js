// Партия в Фаркл: чей ход, что отложено, сколько очков на кону. Состояние —
// простой объект, поэтому его можно сохранить и продолжить партию позже.
//
// phase: 'ready'  — игрок ещё не бросал;
//        'choose' — кубики лежат, решаем: бросить ещё или забрать очки;
//        'bust'   — фаркл, очки хода сгорели;
//        'over'   — партия окончена.

import { bestPick, score, touch, useful } from './rules.js';

export const DICE = 6;

export function newGame(names, goal, first = 0) {
  return {
    players: names.map((name) => ({ name, score: 0 })),
    goal,
    first,
    turn: first,
    last: null, // кто первым набрал goal: после него у остальных по одному ходу
    ...fresh(),
  };
}

const fresh = () => ({ phase: 'ready', roll: [], picked: [], kept: [], bank: 0 });

const chosen = (game) => game.roll.filter((_, i) => game.picked[i]);

/** Очки за отмеченные кубики и из чего они сложились. */
export const pickScore = (game) => score(chosen(game)) || { points: 0, parts: [] };

/** Сколько очков на кону: отложенное за ход плюс отмеченное сейчас. */
export const pot = (game) => game.bank + pickScore(game).points;

/** Сколько кубиков полетит, если бросить сейчас. */
export function diceLeft(game) {
  if (game.phase === 'ready') return DICE;
  const left = DICE - game.kept.length - chosen(game).length;
  return left || DICE; // сыграли все шесть — бросаем их заново
}

export const canRoll = (game) => game.phase === 'ready' || (game.phase === 'choose' && chosen(game).length > 0);
export const canTake = (game) => game.phase === 'choose' && chosen(game).length > 0;

/** Бросок: values — что выпало, их ровно diceLeft(game). */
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

/** Игрок коснулся кубика i. */
export function toggle(game, i) {
  if (game.phase === 'choose') game.picked = touch(game.roll, game.picked, i);
}

export const usefulDice = (game) => useful(game.roll);

/** Забрать очки или, после фаркла, просто передать ход следующему по кругу. */
export function endTurn(game) {
  if (game.phase === 'choose') {
    const player = game.players[game.turn];
    player.score += pot(game);
    if (player.score >= game.goal && game.last === null) game.last = game.turn;
  }
  Object.assign(game, fresh());
  game.turn = (game.turn + 1) % game.players.length;
  if (game.turn === game.last) game.phase = 'over';
}

/** Лидеры по очкам: один или несколько, если ничья. */
export function leaders(game) {
  const top = Math.max(...game.players.map((p) => p.score));
  return top ? game.players.map((p, i) => i).filter((i) => game.players[i].score === top) : [];
}
