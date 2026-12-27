// Партия: деньги, места, дома, торги, обмены и чей ход. Экрана здесь нет. Состояние — простой объект,
// поэтому его можно сохранить в любой момент и продолжить с него же.
//
// После броска игра не считает всё сразу, а складывает дела в очередь game.todo, и step() делает по одному:
// шаг, плата, сюрприз… Экран показывает каждое, а потом просит следующее.
//
// phase: 'ready' — пора бросать;       'busy' — в очереди ещё есть дела;
//        'offer' — место свободно: купить его или пусть решают торги;
//        'lot'   — идут торги;         'debt' — нечем заплатить: продавай дома или закладывай места;
//        'over'  — конец.

import { FIGURES } from '../dice/shapes.js';
import { listOf, number, text } from '../memory.js';
import { CELLS, FLOORS, FOUNTAIN, LIFT, LOTS, RIDES, SETS, WATTS, setOf } from './city.js';

export const MONEY = 1500; // столько у каждого в начале
export const SALARY = 200; // за каждый проход через старт
export const FEE = 50; // мастеру, чтобы выпустил из лифта
export const TRIES = 3; // столько ходов в лифте самое большее
export const BANK = -1, POOL = -2; // кому ещё платят: банку и в фонтан
const POND = 100; // столько в фонтане лежит всегда
const LEASH = 0.1; // сверху за выкуп заложенного
const GROWTH = 0.1; // на столько за круг дорожает плата, когда партия затянулась

/** Сюрпризы: сколько таких карточек в колоде. */
export const CARDS = {
  purse: 1, lottery: 1, birthday: 1, treat: 1, rain: 1, thief: 1, robin: 1, hole: 1, dentist: 1, roof: 1,
  start: 1, ride: 1, back: 1, wish: 1, tour: 1, stuck: 1, key: 2, gift: 1,
};

const random = Math.random;

function shuffle(list) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const k = Math.floor(random() * (i + 1));
    [out[i], out[k]] = [out[k], out[i]];
  }
  return out;
}

/**
 * Новая партия. laps — сколько кругов играем, 0 — пока не останется один; deal — сколько случайных мест
 * раздать каждому сразу, чтобы игра началась быстрее; first — кто ходит первым.
 *
 * Без обменов партия «до последнего» могла бы не кончиться никогда, поэтому после круга calm плата растёт.
 */
export function newGame(names, { laps = 0, deal = 0, first = 0 } = {}) {
  const game = {
    players: names.map((name) => ({ name, cash: MONEY, at: 0, stuck: 0, keys: 0, out: false, got: 0, best: 0, built: 0, trips: 0 })),
    own: CELLS.map(() => BANK), level: CELLS.map(() => 0), pawned: CELLS.map(() => false),
    first, turn: first, phase: 'ready', doubles: 0, again: false, dice: [],
    lap: 1, laps, calm: laps ? 0 : Math.round(100 / names.length) + 2, pool: POND, deck: [], todo: [],
    was: null, // чьё что было в миг броска: пока фишка идёт, стройка и обмены на плату не влияют
    lot: null, // торги: { cell, price, who }
    debt: null, // долг: { from, to, sum, why, cell }
    deals: [], count: 0, // предложения обмена: { id, from, to, give, take, sum }
  };
  const free = shuffle(LOTS);
  for (let k = 0; k < deal; k++) names.forEach((name, i) => (game.own[free.pop()] = i));
  return game;
}

/**
 * Как выглядит запись о партии, см. restore() в memory.js. Поменялось то, что в ней лежит, или сам город, —
 * прибавь к version единицу и научи older переделывать прежнюю. ids — номера телефонов, они только на приставке.
 */
export const SAVE = {
  version: 1,
  fits({ game, shapes, ids }) {
    const { players, first, turn, phase, doubles, again, dice, lap, laps, calm, pool, deck, todo, was, lot, debt, deals, count } = game, n = players.length;
    const seat = (i) => number(i, 0, n - 1), yes = (on) => typeof on === 'boolean', place = (cell) => LOTS.includes(cell);
    const payee = (to) => seat(to) || to === BANK || to === POOL || to === 'all'; // кому платят
    const city = ({ own, level, pawned }) => listOf(own, (i) => i === BANK || seat(i), CELLS.length, CELLS.length) && listOf(level, (one) => number(one, 0, FLOORS), CELLS.length, CELLS.length) && listOf(pawned, yes, CELLS.length, CELLS.length);
    const doings = {
      free: () => true, stay: () => true, lift: () => true, land: () => true, card: () => true, end: () => true,
      walk: ({ n: steps, to }) => (steps === undefined ? number(to, 0, CELLS.length - 1) : number(steps, -CELLS.length, CELLS.length)),
      pay: ({ from, to, sum }) => seat(from) && payee(to) && number(sum),
      gain: ({ who, sum }) => listOf(who, seat, 1) && number(sum),
      house: ({ cell }) => place(cell),
    };
    return listOf(players, ({ name, cash, at, stuck, keys, out, got, best, built, trips }) => text(name) && number(at, 0, CELLS.length - 1) && number(stuck, 0, TRIES)
        && (out === false || number(out, 1, n)) && [cash, keys, got, best, built, trips].every((one) => number(one)), 2, 8)
      && city(game) && (was === null || city(was)) && seat(first) && seat(turn) && yes(again) && number(doubles, 0, 3) && number(laps, 0, 99) && number(calm, 0, 99) && number(lap, 1, 999) && number(pool) && number(count)
      && (dice.length === 0 || listOf(dice, (value) => number(value, 1, 6), 2, 2)) && listOf(deck, (id) => id in CARDS) && listOf(todo, (one) => doings[one.do](one))
      && listOf(deals, ({ id, from, to, give, take, sum }) => number(id, 1) && seat(from) && seat(to) && listOf(give, place) && listOf(take, place) && Number.isInteger(sum))
      && (['ready', 'over'].includes(phase) || (todo.length > 0 && (phase === 'busy' || (phase === 'offer' && place(players[turn].at))
        || (phase === 'lot' && place(lot.cell) && number(lot.price) && (seat(lot.who) || lot.who === BANK)) || (phase === 'debt' && seat(debt.from) && payee(debt.to) && number(debt.sum)))))
      && (!shapes || listOf(shapes, (one) => FIGURES.includes(one), n)) && (!ids || listOf(ids, text, n, n));
  },
};

// ---------- Что у кого ----------

export const alive = ({ players }) => players.map((one, i) => i).filter((i) => !players[i].out);

/** Весь район (весь транспорт, обе станции) у одного хозяина. */
export const whole = ({ own }, cell) => own[cell] >= 0 && setOf(cell).every((k) => own[k] === own[cell]);

/** Во сколько раз плата сейчас выше обычной. */
export const heat = ({ lap, calm }) => (calm && lap > calm ? Math.round((1 + GROWTH) ** (lap - calm) * 10) / 10 : 1);

/** Сколько платит гость клетки cell: dice — сумма на кубиках, rise — во сколько раз всё подорожало. */
export function rentOf({ own, level, pawned }, cell, dice = 7, rise = 1) {
  const { kind, rents } = CELLS[cell], who = own[cell];
  if (who < 0 || pawned[cell]) return 0;
  const mine = setOf(cell).filter((k) => own[k] === who).length;
  const usual = kind === 'ride' ? RIDES[mine - 1] : kind === 'works' ? WATTS[mine - 1] * dice : level[cell] ? rents[level[cell]] : rents[0] * (whole({ own }, cell) ? 2 : 1);
  return Math.round(usual * rise);
}

/** Сколько стоит всё, что у игрока есть: по этому считают, кто богаче. */
export const worth = (game, i) => LOTS.filter((cell) => game.own[cell] === i).reduce(
  (sum, cell) => sum + CELLS[cell].price * (game.pawned[cell] ? 0.5 : 1) + (CELLS[cell].floor || 0) * game.level[cell],
  game.players[i].cash
);

/** Сколько можно выручить, если продать все дома и заложить всё. */
export const reserve = (game, i) => LOTS.filter((cell) => game.own[cell] === i).reduce(
  (sum, cell) => sum + (game.pawned[cell] ? 0 : CELLS[cell].price / 2) + ((CELLS[cell].floor || 0) / 2) * game.level[cell],
  0
);

/** Места по порядку: выбывшие — в конце, кто дольше продержался, тот выше. */
export const ranks = (game) => game.players.map((one, i) => i).sort((a, b) => (game.players[a].out || 0) - (game.players[b].out || 0) || worth(game, b) - worth(game, a) || a - b);
export const rankOf = (game, i) => ranks(game).findIndex((k) => k === i || (!game.players[i].out && !game.players[k].out && worth(game, k) === worth(game, i))) + 1;

// ---------- Дома и залог ----------

const houses = ({ level }, cell) => setOf(cell).map((k) => level[k]);

/** Почему нельзя построить дом: 'set' — район не весь, 'pawn' — что-то заложено, 'even' — сначала соседи, 'top', 'cash'; '' — можно. */
export function barrier(game, i, cell) {
  const { kind, floor } = CELLS[cell], { own, level, pawned, players } = game;
  if (kind !== 'shop' || own[cell] !== i || !whole(game, cell)) return 'set';
  if (level[cell] >= FLOORS) return 'top';
  if (setOf(cell).some((k) => pawned[k])) return 'pawn';
  if (level[cell] > Math.min(...houses(game, cell))) return 'even';
  return players[i].cash < floor ? 'cash' : '';
}

export function build(game, i, cell) {
  if (game.phase === 'over' || barrier(game, i, cell)) return false;
  game.players[i].cash -= CELLS[cell].floor;
  game.players[i].built++;
  game.level[cell]++;
  return true;
}

/** Дом продают банку за полцены, и тоже ровно: сначала там, где их больше. */
export const canRaze = (game, i, cell) => game.own[cell] === i && game.level[cell] > 0 && game.level[cell] === Math.max(...houses(game, cell));

export function raze(game, i, cell) {
  if (game.phase === 'over' || !canRaze(game, i, cell)) return false;
  game.players[i].cash += CELLS[cell].floor / 2;
  game.level[cell]--;
  return true;
}

/** Заложить можно, если в районе нет домов. */
export const canPawn = (game, i, cell) => game.own[cell] === i && !game.pawned[cell] && houses(game, cell).every((n) => !n);
export const ransom = (cell) => Math.ceil((CELLS[cell].price / 2) * (1 + LEASH));

export function pawn(game, i, cell) {
  if (game.phase === 'over' || !canPawn(game, i, cell)) return false;
  game.pawned[cell] = true;
  game.players[i].cash += CELLS[cell].price / 2;
  return true;
}

export function redeem(game, i, cell) {
  if (game.phase === 'over' || game.own[cell] !== i || !game.pawned[cell] || game.players[i].cash < ransom(cell)) return false;
  game.pawned[cell] = false;
  game.players[i].cash -= ransom(cell);
  return true;
}

/** Собрать need монет: сначала закладываем то, что меньше всего приносит, потом продаём дома. */
export function raise(game, i, need) {
  const man = game.players[i], mine = () => LOTS.filter((cell) => game.own[cell] === i);
  while (man.cash < need) {
    const spare = mine().filter((cell) => canPawn(game, i, cell)).sort((a, b) => whole(game, a) - whole(game, b) || rentOf(game, a) - rentOf(game, b))[0];
    const built = mine().filter((cell) => canRaze(game, i, cell)).sort((a, b) => rentOf(game, a) - rentOf(game, b))[0];
    if (spare !== undefined && (!whole(game, spare) || built === undefined)) pawn(game, i, spare);
    else if (built !== undefined) raze(game, i, built);
    else if (spare !== undefined) pawn(game, i, spare);
    else return false;
  }
  return true;
}

// ---------- Обмен ----------

/** Можно ли ещё выполнить обмен: места у тех же хозяев, домов в этих районах нет, денег хватает. */
export function fair(game, { from, to, give, take, sum }) {
  const { players, own } = game;
  if (from === to || !players[from] || !players[to] || players[from].out || players[to].out || game.phase === 'over') return false;
  if (!give.length && !take.length) return false;
  const free = (cell, who) => own[cell] === who && houses(game, cell).every((n) => !n);
  return give.every((cell) => free(cell, from)) && take.every((cell) => free(cell, to)) && players[sum > 0 ? from : to].cash >= Math.abs(sum);
}

/** Предложить: from отдаёт места give и sum монет (меньше нуля — просит), а получает места take. */
export function propose(game, deal) {
  if (!fair(game, deal)) return null;
  game.deals = game.deals.filter(({ from }) => from !== deal.from).concat([Object.assign({ id: ++game.count }, deal)]);
  return game.count;
}

export function refuse(game, id) {
  const before = game.deals.length;
  game.deals = game.deals.filter((one) => one.id !== id);
  return game.deals.length < before;
}

/** Согласиться. Вернёт сам обмен или null, если он уже невозможен. */
export function accept(game, id) {
  const deal = game.deals.find((one) => one.id === id);
  refuse(game, id);
  if (!deal || !fair(game, deal)) return null;
  const { from, to, give, take, sum } = deal;
  give.forEach((cell) => (game.own[cell] = to));
  take.forEach((cell) => (game.own[cell] = from));
  game.players[from].cash -= sum;
  game.players[to].cash += sum;
  game.deals = game.deals.filter((one) => fair(game, one)); // остальные предложения могли устареть
  return deal;
}

// ---------- Ход ----------

const plan = (game, ...list) => {
  game.todo = list.concat(game.todo);
  game.phase = 'busy';
};

/** Бросок. dice — что выпало. Дальше — step(), пока он что-то возвращает. */
export function roll(game, dice) {
  if (game.phase !== 'ready') return;
  const man = game.players[game.turn], double = dice[0] === dice[1], sum = dice[0] + dice[1];
  Object.assign(game, { dice, again: false, was: { own: game.own.slice(), level: game.level.slice(), pawned: game.pawned.slice() } });
  if (man.stuck) {
    // Дубль открывает двери, а на третий раз лифт чинят и так.
    if (double || man.stuck >= TRIES) plan(game, { do: 'free', why: double ? 'double' : 'last' }, { do: 'walk', n: sum }, { do: 'land' }, { do: 'end' });
    else plan(game, { do: 'stay' }, { do: 'end' });
    return;
  }
  game.doubles = double ? game.doubles + 1 : 0;
  game.again = double;
  if (game.doubles === 3) plan(game, { do: 'lift', why: 'doubles' }, { do: 'end' });
  else plan(game, { do: 'walk', n: sum }, { do: 'land' }, { do: 'end' });
}

/** Выйти из лифта до броска: заплатить мастеру или открыть своим ключом. */
export function leaveLift(game, key) {
  const man = game.players[game.turn];
  if (game.phase !== 'ready' || !man.stuck || (key ? !man.keys : man.cash < FEE)) return null;
  man.stuck = 0;
  if (key) man.keys--;
  else {
    man.cash -= FEE;
    game.pool += FEE;
  }
  return { do: 'free', i: game.turn, why: key ? 'key' : 'fee', sum: key ? 0 : FEE };
}

/** Следующее дело из очереди: что произошло — чтобы показать; null — ждём решения игрока. */
export function step(game) {
  if (game.phase !== 'busy') return null;
  const next = game.todo.shift(), i = game.turn, man = game.players[i];
  if (!next) return null;

  if (next.do === 'free') {
    man.stuck = 0;
    return { do: 'free', i, why: next.why };
  }
  if (next.do === 'stay') {
    man.stuck++;
    return { do: 'stay', i, left: TRIES - man.stuck + 1 };
  }
  if (next.do === 'walk') {
    const from = man.at, n = next.n !== undefined ? next.n : (next.to - from + CELLS.length) % CELLS.length || CELLS.length;
    man.at = (from + n + CELLS.length) % CELLS.length;
    const paid = n > 0 && from + n >= CELLS.length;
    if (paid) {
      man.cash += SALARY;
      man.trips++;
    }
    return { do: 'walk', i, from, n, salary: paid ? SALARY : 0 };
  }
  if (next.do === 'lift') {
    const from = man.at;
    Object.assign(man, { at: LIFT, stuck: 1 });
    game.again = false;
    game.doubles = 0;
    return { do: 'lift', i, from, why: next.why };
  }
  if (next.do === 'land') return land(game, i);
  if (next.do === 'pay') return pay(game, next);
  if (next.do === 'card') return card(game, i);
  if (next.do === 'gain') {
    // Монеты от банка или из фонтана: всем из списка поровну.
    next.who.forEach((k) => (game.players[k].cash += next.sum));
    if (next.from === POOL) game.pool = POND;
    return { do: 'gain', who: next.who, sum: next.sum, from: next.from, why: next.why };
  }
  if (next.do === 'house') {
    game.level[next.cell]++;
    man.built++;
    return { do: 'house', i, cell: next.cell };
  }
  return end(game);
}

function land(game, i) {
  const man = game.players[i], cell = man.at, { kind, sum } = CELLS[cell];
  if (kind === 'trap') plan(game, { do: 'lift', why: 'trap' });
  else if (kind === 'tax') plan(game, { do: 'pay', from: i, to: POOL, sum, why: 'tax', cell });
  else if (kind === 'fountain') plan(game, { do: 'gain', who: [i], sum: game.pool, from: POOL, why: 'fountain' });
  else if (kind === 'what') plan(game, { do: 'card' });
  else if (CELLS[cell].price && game.own[cell] === BANK) {
    game.phase = 'offer';
    return { do: 'offer', i, cell };
  } else if (CELLS[cell].price) {
    const before = game.was || game, who = before.own[cell], rent = who >= 0 && !game.players[who].out ? rentOf(before, cell, game.dice[0] + game.dice[1], heat(game)) : 0;
    if (who !== i && rent) plan(game, { do: 'pay', from: i, to: who, sum: rent, why: 'rent', cell });
  }
  return { do: 'land', i, cell };
}

/** Заплатить: to — игрок, банк, фонтан или 'all' — каждому из остальных по sum. Не хватает — ждём, пока соберёт. */
function pay(game, op) {
  const { from, to, sum, why, cell } = op, man = game.players[from], others = alive(game).filter((k) => k !== from);
  const total = to === 'all' ? sum * others.length : sum;
  if (man.cash < total) {
    game.todo.unshift(op);
    game.phase = 'debt';
    game.debt = { from, to, sum: total, why, cell };
    return { do: 'debt', i: from, to, sum: total, why, cell };
  }
  game.debt = null;
  man.cash -= total;
  if (to === 'all') others.forEach((k) => (game.players[k].cash += sum));
  else if (to === POOL) game.pool += total;
  else if (to >= 0) {
    game.players[to].cash += total;
    if (why === 'rent') {
      game.players[to].got += total;
      game.players[to].best = Math.max(game.players[to].best, total);
    }
  }
  return { do: 'pay', from, to, sum: total, each: sum, why, cell };
}

/** Игрока нет на связи: его ход пропускаем. */
export function skip(game) {
  if (game.phase !== 'ready') return;
  game.again = false;
  plan(game, { do: 'end' });
}

/** Денег уже хватает: расплатиться и играть дальше. */
export function settle(game) {
  if (game.phase !== 'debt' || game.players[game.debt.from].cash < game.debt.sum) return false;
  game.phase = 'busy';
  return true;
}

/** Сдаться: всё достаётся тому, кому должен, а если банку — места снова свободны. */
export function quit(game, i = game.debt && game.debt.from) {
  const man = game.players[i];
  if (!man || man.out || game.phase === 'over') return null;
  const mine = LOTS.filter((cell) => game.own[cell] === i), debt = game.debt && game.debt.from === i ? game.debt : null;
  const heir = debt && debt.to >= 0 ? debt.to : BANK;
  mine.forEach((cell) => {
    man.cash += ((CELLS[cell].floor || 0) / 2) * game.level[cell];
    game.level[cell] = 0;
    game.own[cell] = heir;
    if (heir === BANK) game.pawned[cell] = false;
  });
  const sum = man.cash;
  if (heir >= 0) {
    game.players[heir].cash += sum;
    game.players[heir].keys += man.keys;
  }
  Object.assign(man, { cash: 0, keys: 0, stuck: 0, out: alive(game).length }); // out — место, которое он занял
  game.deals = game.deals.filter((one) => fair(game, one));
  if (game.lot && game.lot.who === i) Object.assign(game.lot, { who: BANK, price: 0 });
  if (debt) game.debt = null;
  game.todo = game.todo.filter((one) => one.from !== i); // платить он больше не будет
  game.todo.concat(game.debt || []).forEach((one) => one.to === i && (one.to = BANK)); // кому платили, тот вышел
  if (i === game.turn) {
    // Чужой ход не трогаем, а свой заканчиваем.
    Object.assign(game, { todo: [{ do: 'end' }], again: false, phase: 'busy', lot: null });
  } else if (alive(game).length < 2) Object.assign(game, { todo: [{ do: 'end' }], phase: 'busy', lot: null });
  else if (debt) game.phase = 'busy'; // должник был не тот, чей ход: ход идёт дальше с того места, где ждали денег
  return { do: 'broke', i, to: heir, sum, cells: mine };
}

function end(game) {
  const { players, turn, first } = game, left = alive(game);
  if (left.length < 2) {
    game.phase = 'over';
    return { do: 'over' };
  }
  if (game.again && !players[turn].out && !players[turn].stuck) {
    game.phase = 'ready';
    return { do: 'turn', i: turn, again: true };
  }
  let next = turn, fresh = false;
  do {
    next = (next + 1) % players.length;
    if (next === first) fresh = true;
  } while (players[next].out);
  Object.assign(game, { turn: next, doubles: 0, again: false, phase: 'ready' });
  if (fresh) game.lap++;
  if (fresh && game.laps && game.lap > game.laps) {
    game.phase = 'over';
    return { do: 'over' };
  }
  return { do: 'turn', i: next, lap: fresh ? game.lap : 0, rise: fresh && heat(game) > 1 ? heat(game) : 0 };
}

// ---------- Покупка и торги ----------

export function buy(game) {
  const i = game.turn, man = game.players[i], cell = man.at, { price } = CELLS[cell];
  if (game.phase !== 'offer' || man.cash < price) return null;
  man.cash -= price;
  game.own[cell] = i;
  game.phase = 'busy';
  return { do: 'bought', i, cell, sum: price, why: 'price' };
}

/** Не беру: место уходит на торги. */
export function decline(game) {
  if (game.phase !== 'offer') return null;
  const cell = game.players[game.turn].at;
  game.phase = 'lot';
  game.lot = { cell, price: 0, who: BANK };
  return { do: 'lot', cell };
}

/** Следующая ставка: чем больше цена, тем крупнее шаг. */
export const raiseOf = (price) => price + (price < 100 ? 10 : price < 300 ? 20 : 50);

export function bid(game, i, sum) {
  const { lot, players } = game;
  if (game.phase !== 'lot' || !players[i] || players[i].out || lot.who === i || !(sum > lot.price) || players[i].cash < sum) return false;
  Object.assign(lot, { price: sum, who: i });
  return true;
}

/** Торги кончились: место у того, кто назвал больше. */
export function sold(game) {
  if (game.phase !== 'lot') return null;
  const { cell, price, who } = game.lot, ok = who >= 0 && game.players[who].cash >= price;
  game.lot = null;
  game.phase = 'busy';
  if (!ok) return { do: 'unsold', cell };
  game.players[who].cash -= price;
  game.own[cell] = who;
  return { do: 'bought', i: who, cell, sum: price, why: 'lot' };
}

// ---------- Сюрпризы ----------

function card(game, i) {
  const { players } = game, man = players[i], others = alive(game).filter((k) => k !== i);
  const rich = others.slice().sort((a, b) => players[b].cash - players[a].cash)[0], order = alive(game).sort((a, b) => players[b].cash - players[a].cash);
  const mine = LOTS.filter((cell) => game.own[cell] === i), roofs = mine.reduce((sum, cell) => sum + game.level[cell], 0);
  const empty = mine.filter((cell) => ['', 'cash'].includes(barrier(game, i, cell))).sort((a, b) => CELLS[a].price - CELLS[b].price);
  // Карточку, которой сейчас нечего делать, откладываем на потом.
  const fits = { roof: () => roofs > 0, gift: () => empty.length, thief: () => players[rich].cash >= 50, robin: () => players[order[0]].cash - players[order[order.length - 1]].cash > 200 };
  let id = null;
  for (let k = 0; k < 2 && !id; k++) {
    const at = game.deck.findIndex((one) => !fits[one] || fits[one]());
    if (at >= 0) [id] = game.deck.splice(at, 1);
    else game.deck = shuffle([].concat(...Object.keys(CARDS).map((one) => Array(CARDS[one]).fill(one))));
  }
  const gain = (sum, who = [i]) => ({ do: 'gain', who, sum, from: BANK, why: id });
  const lose = (sum, to = POOL) => ({ do: 'pay', from: i, to, sum, why: id });
  const event = { do: 'card', i, id };
  if (id === 'purse') plan(game, gain(100));
  else if (id === 'lottery') plan(game, gain(150));
  else if (id === 'rain') plan(game, gain(50, alive(game)));
  else if (id === 'hole') plan(game, lose(50));
  else if (id === 'dentist') plan(game, lose(100));
  else if (id === 'treat') plan(game, lose(20, 'all'));
  else if (id === 'birthday') others.filter((k) => players[k].cash >= 30).forEach((k) => game.todo.unshift({ do: 'pay', from: k, to: i, sum: 30, why: id }));
  else if (id === 'thief') plan(game, { do: 'pay', from: rich, to: i, sum: 50, why: id });
  else if (id === 'robin') plan(game, { do: 'pay', from: order[0], to: order[order.length - 1], sum: 100, why: id });
  else if (id === 'roof') plan(game, lose(25 * roofs));
  else if (id === 'start') plan(game, { do: 'walk', to: 0 });
  else if (id === 'wish') plan(game, { do: 'walk', to: FOUNTAIN }, { do: 'land' });
  else if (id === 'tour') plan(game, { do: 'walk', to: CELLS.length - 1 }, { do: 'land' });
  else if (id === 'back') plan(game, { do: 'walk', n: -3 }, { do: 'land' });
  else if (id === 'ride') plan(game, { do: 'walk', to: SETS[8].find((cell) => cell > man.at) || SETS[8][0] }, { do: 'land' });
  else if (id === 'stuck') plan(game, { do: 'lift', why: 'card' });
  else if (id === 'key') man.keys++;
  else if (id === 'gift') plan(game, { do: 'house', cell: empty[0] });
  event.other = id === 'thief' ? rich : id === 'robin' ? order[0] : BANK;
  event.sum = id === 'roof' ? 25 * roofs : 0;
  return event;
}
