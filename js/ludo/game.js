// Партия в Лудо: чей ход, что выпало и где чьи фишки. Состояние — простой объект, поэтому
// его можно сохранить и продолжить партию позже. Где какая клетка — в field.js: поле зависит от
// того, сколько игроков.
//
// phase: 'ready'  — пора бросать;
//        'choose' — кубик лежит, решаем, какой фишкой пойти;
//        'stuck'  — такое число, что ходить нечем;
//        'over'   — кто-то завёл все фишки в дом.

import { listOf, number, text } from '../memory.js';
import { MOST, YARD, cellOf, fieldFor } from './field.js';

export const TRIES = 3; // столько раз можно бросить, если на дорожке нет ни одной своей фишки

const fieldOf = ({ players }) => fieldFor(players.length);

/** count — сколько у каждого фишек. Одна сразу стоит на старте: так веселее, чем ждать шестёрку. */
export function newGame(names, count, first = 0) {
  const { seats } = fieldFor(names.length);
  return {
    players: names.map((name, i) => ({
      name,
      corner: seats[names.length][i],
      pieces: Array.from({ length: count }, (_, k) => (k ? YARD : 0)),
      // О чём рассказать в конце: сколько чужих фишек съедено, сколько своих потеряно и сколько выпало шестёрок.
      ate: 0, lost: 0, sixes: 0,
    })),
    first,
    turn: first,
    phase: 'ready',
    roll: 0,
    tries: 0, // сколько бросков за этот ход уже пропало зря
    again: false, // выпала шестёрка, и этот бросок — ещё один
  };
}

/**
 * Как выглядит запись о партии, см. restore() в memory.js. Поменялось то, что в ней лежит, или само поле, —
 * прибавь к version единицу и научи older переделывать прежнюю. ids — номера телефонов, они только на приставке.
 */
export const SAVE = {
  version: 1,
  fits({ game, last, ids }) {
    const { players, first, turn, phase, roll: value, tries, again } = game, n = players.length, field = fieldFor(n), count = players[0].pieces.length;
    const seat = (i) => number(i, 0, n - 1), piece = (i) => number(i, 0, count - 1), place = (at) => number(at, YARD, field.last + field.house);
    return listOf(players, ({ name, corner, pieces, ate, lost, sixes }, i) => text(name) && corner === field.seats[n][i]
        && listOf(pieces, place, count, count) && [ate, lost, sixes].every((one) => number(one)), 2, MOST)
      && number(count, 1, field.yards[0].length) && seat(first) && seat(turn) && number(tries, 0, TRIES) && typeof again === 'boolean' && number(value, 0, 6)
      && (phase === 'ready' || (phase === 'stuck' && value > 0) || (phase === 'choose' && moves(game).length > 0) || (phase === 'over' && winner(game) >= 0))
      && (!last || (number(last.n, 1) && seat(last.who) && piece(last.piece) && place(last.from) && place(last.to) && (!last.eaten || (seat(last.eaten[0]) && piece(last.eaten[1])))))
      && (!ids || listOf(ids, text, n, n));
  },
};

/** Стоит ли фишка на дорожке, а не дома и не в углу. */
export const onTrack = (game, place) => place >= 0 && place <= fieldOf(game).last;

/**
 * Куда можно пойти: [{ piece, to }]. По дороге фишки перепрыгивают друг друга, в доме тоже. Те,
 * что ещё не вышли, одинаковые, поэтому из них предлагается одна.
 */
export function moves({ players, turn, roll }) {
  const { pieces } = players[turn], { last, house } = fieldFor(players.length);
  const out = [];
  pieces.forEach((place, piece) => {
    if (place === YARD && (roll !== 6 || pieces.indexOf(YARD) !== piece)) return;
    const to = place === YARD ? 0 : place + roll;
    if (to <= last + house && !pieces.includes(to)) out.push({ piece, to });
  });
  return out;
}

/** Чья фишка стоит там, куда встанет фишка игрока who, если пройдёт to клеток: [игрок, фишка] или null. */
export function victim(game, who, to) {
  if (!onTrack(game, to)) return null;
  const { players } = game, field = fieldOf(game), cell = cellOf(field, players[who].corner, to);
  for (let i = 0; i < players.length; i++) {
    if (i === who) continue;
    const piece = players[i].pieces.findIndex((place) => onTrack(game, place) && cellOf(field, players[i].corner, place) === cell);
    if (piece >= 0) return [i, piece];
  }
  return null;
}

export function roll(game, value) {
  game.roll = value;
  game.again = false;
  if (value === 6) game.players[game.turn].sixes++;
  game.phase = moves(game).length ? 'choose' : 'stuck';
}

/** Ход следующего. */
export function pass(game) {
  Object.assign(game, { turn: (game.turn + 1) % game.players.length, phase: 'ready', tries: 0, again: false });
}

/** Можно ли бросить ещё раз, если ходить нечем: только пока на дорожке нет своих. */
const mayRetry = (game) => game.tries + 1 < TRIES && !game.players[game.turn].pieces.some((place) => onTrack(game, place));

/** Ходить нечем: ещё попытка или ход следующего. */
export function skip(game) {
  if (game.phase === 'stuck' && game.roll === 6) Object.assign(game, { phase: 'ready', tries: 0, again: true });
  else if (game.phase === 'stuck' && mayRetry(game)) Object.assign(game, { phase: 'ready', tries: game.tries + 1 });
  else pass(game);
}

/** Пойти фишкой piece. Вернёт, что произошло: { who, piece, from, to, eaten: [игрок, фишка] или null }. */
export function move(game, piece) {
  const who = game.turn, player = game.players[who];
  const { to } = moves(game).find((one) => one.piece === piece);
  const from = player.pieces[piece], eaten = victim(game, who, to);
  player.pieces[piece] = to;
  if (eaten) {
    const other = game.players[eaten[0]];
    other.pieces[eaten[1]] = YARD;
    other.lost++;
    player.ate++;
  }
  if (housed(game, who) === player.pieces.length) game.phase = 'over';
  else if (game.roll === 6) Object.assign(game, { phase: 'ready', tries: 0, again: true });
  else pass(game);
  return { who, piece, from, to, eaten };
}

/** Сколько фишек игрока i уже дома. */
export const housed = (game, i) => game.players[i].pieces.filter((place) => place > fieldOf(game).last).length;

/** Кто впереди: сначала смотрим, сколько фишек дома, потом — сколько всего пройдено. */
export const progress = (game, i) => housed(game, i) * 1000 + game.players[i].pieces.reduce((sum, place) => sum + place + 1, 0);

/** Какая часть пути пройдена игроком i, в процентах: в начале ноль. */
export function passed(game, i) {
  const { pieces } = game.players[i];
  return Math.round((pieces.reduce((sum, place) => sum + Math.max(place, 0), 0) / (pieces.length * (fieldOf(game).last + 1))) * 100);
}

/** Какое место занимает игрок i: если дошли одинаково, место общее. */
export const rank = (game, i) => game.players.filter((one, k) => progress(game, k) > progress(game, i)).length + 1;

/** Победитель: у кого все фишки дома. */
export const winner = (game) => game.players.findIndex((one, i) => housed(game, i) === one.pieces.length);
