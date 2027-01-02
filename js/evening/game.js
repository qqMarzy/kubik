// Вечер игр: правила и весь ход партии. Экрана здесь нет: всё, что нужно показать или спросить,
// просим у stage. Телевизор показывает по-настоящему, а tools/check.mjs — играет тысячи вечеров подряд.
//
// Партия — обычный объект, её можно сохранить в начале любого хода и продолжить с него же.
//
// Дорога бывает в один конец и кольцом. По кольцу идут несколько кругов: прошёл круг — монеты, а с той минуты, как кто-то
// начал последний, монеты для всех вдвойне. Кончается вечер одинаково: кто-то дошёл до финиша.

import { FIGURES } from '../dice/shapes.js';
import { listOf, number, text } from '../memory.js';
import { THEMES, exits, left, unpack } from './map.js';

export const START = 10; // монет у каждого в начале
export const CHEST = [15, 8]; // кто дошёл до финиша раньше всех — и остальным, кто успел
export const LAP = 10, HASTE = 5; // за пройденный круг и сверх того — первому, кто его прошёл
const FLAT = ['toll', 'lap', 'chest', 'game']; // на последнем круге вдвойне всё, кроме этого: в играх места удвоены раньше, см. prize()
export const DUEL = 5; // столько проигравший дуэль отдаёт победителю
export const BUMP = 2; // встал на занятую клетку — столько забираешь у каждого, кто на ней
export const MEDAL = 5;
const MINI = [8, -4], SHORT = [5, -2]; // первому и последнему месту в мини-игре и в перебивке
const DULL = 1.6; // столько кругов подряд без игр — и они начинаются сами
const THROWS = 4; // больше бросков подряд не бывает
const LEAST = 3; // столько игр, вместе с последней, будет даже в самый короткий вечер

const MEDALS = ['wins', 'lost', 'steps', 'sixes', 'cards', 'duels']; // за что награждают в конце

/**
 * Сюрпризы: сколько таких карточек в колоде. Одни помогают тому, кто наступил, другие мешают, а третьи
 * касаются всех.
 */
export const CARDS = {
  purse: 2, hole: 2, birthday: 1, treat: 1, robin: 1, rain: 1, wind: 1, keys: 1, swap: 1, quake: 1,
  luck: 1, charm: 1, saving: 1, guess: 2, magnet: 1, thief: 2, gather: 1,
};

const random = Math.random;
const pick = (list) => list[Math.floor(random() * list.length)];

function shuffle(list) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const k = Math.floor(random() * (i + 1));
    [out[i], out[k]] = [out[k], out[i]];
  }
  return out;
}

/** Новая партия на карте map для count игроков; laps — сколько кругов, если карта кольцом. Первым ходит случайный. */
export function newGame(map, count, laps = 1) {
  const first = Math.floor(random() * count);
  return {
    map, phase: 'road', // 'road' — в пути, 'final' — последняя игра, 'over' — всё
    laps: map.ring ? laps : 1, led: 0, // led — сколько кругов прошёл тот, кто ушёл дальше всех
    round: 1, turn: 0, order: Array.from({ length: count }, (_, i) => (first + i) % count),
    deck: [], minis: [], shorts: [], quiet: 0, // колоды и сколько ходов подряд никто ни во что не играл
    played: 0, // сколько раз уже играли
    men: Array.from({ length: count }, () => ({
      at: 0, lap: 0, trail: [], coins: START, two: false, charm: false, place: 0, // lap — сколько кругов позади, place — каким дошёл до финиша
      wins: 0, lost: 0, steps: 0, sixes: 0, cards: 0, duels: 0,
    })),
    medals: [],
  };
}

/**
 * Как выглядит запись о вечере, см. restore() в memory.js. Поменялось то, что в ней лежит, — прибавь к version
 * единицу и научи older переделывать прежнюю. Карта в записи — одной строкой, см. pack().
 */
export const SAVE = {
  version: 2,
  older: {
    /** Кольца раньше не было: дорога одна, и круг один. */
    1: (data) => Object.assign({}, data, { game: Object.assign({}, data.game, { laps: 1, led: 0, men: data.game.men.map((man) => Object.assign({}, man, { lap: 0 })) }) }),
  },
  fits({ ids, names, shapes, game }) {
    const { phase, round, turn, order, deck, minis, shorts, quiet, played, men, medals, laps, led } = game, n = ids.length, map = unpack(game.map);
    const { length, spots, kinds, worth, lanes } = map, cell = (at) => number(at, 0, spots.length - 1), seat = (i) => number(i, 0, n - 1);
    /** Доводит ли дорога от клетки at до финиша: по кругу игра пошла бы без конца. */
    const ends = (at) => {
      for (let steps = spots.length; at !== length && steps; steps--) at = exits(map, at)[0].cell;
      return at === length;
    };
    return listOf(ids, text, 2, 8) && listOf(names, text, n, n) && listOf(shapes, (one) => FIGURES.includes(one), n, n)
      && number(length, 1, spots.length - 1) && spots.every(([x, y]) => Number.isFinite(x + y)) && kinds.every(Boolean) && worth.every((one) => number(one))
      && lanes.every(({ from, to, first, count, theme, toll }) => cell(from) && cell(to) && number(count, 1) && cell(first) && cell(first + count - 1) && theme in THEMES && number(toll))
      && spots.every((spot, at) => ends(at))
      && number(laps, 1, map.ring ? 9 : 1) && number(led, 0, laps - 1) && ['road', 'final', 'over'].includes(phase) && number(round, 1) && number(turn, 0, n) && listOf(order, seat, n, n) && number(quiet) && number(played)
      && listOf(deck, (id) => id in CARDS) && listOf(minis, text) && listOf(shorts, text) && listOf(medals, ({ id, who }) => MEDALS.includes(id) && listOf(who, seat))
      && listOf(men, (man) => cell(man.at) && number(man.lap, 0, laps - 1) && listOf(man.trail, cell) && typeof man.two === 'boolean' && typeof man.charm === 'boolean' && number(man.place, 0, n)
        && ['coins'].concat(MEDALS).every((key) => number(man[key])), n, n);
  },
};

/** Сколько монет за место в игре, где участвует count человек; place 0 — не участвовал. */
export function prize(place, count, short, double) {
  if (!place) return 0;
  const [top, low] = short ? SHORT : MINI, step = count > 1 ? (top - low) / (count - 1) : 0;
  return Math.round(top - step * (place - 1)) * (double ? 2 : 1);
}

/** Сколько шагов осталось игроку до финиша, если никуда не сворачивать: вместе с кругами, которые впереди. */
export const togo = ({ map, laps }, { at, lap }) => left(map, at) + (laps - 1 - lap) * map.length;

/** Кто-то уже на последнем круге из нескольких: монеты вдвойне. */
export const rush = ({ laps, led }) => laps > 1 && led === laps - 1;

/** Игроки по порядку: у кого больше монет, тот раньше; при равных — кто дальше прошёл. */
export const ranks = (game) => game.men.map((one, i) => i).sort((a, b) => game.men[b].coins - game.men[a].coins || togo(game, game.men[a]) - togo(game, game.men[b]) || a - b);

/** Место игрока: у равных оно одно на всех. */
export const rankOf = ({ men }, i) => 1 + men.filter(({ coins }) => coins > men[i].coins).length;

/**
 * Куда приведут n шагов из клетки at, если на первой же развилке выбрать way, а дальше не сворачивать. on — круг ещё не
 * последний: за финишем дорога продолжается.
 */
export function reach(map, at, n, way, on = false) {
  const cells = [];
  for (let k = 0; k < n && at !== map.length; k++) {
    const ways = exits(map, at);
    at = (k === 0 && way ? way : ways[0]).cell;
    if (on && at === map.length) at = 0;
    cells.push(at);
  }
  return cells;
}

/** Взять из колоды следующую; кончилась — тасуем заново. ok — подходит ли она сейчас. */
function draw(game, name, all, ok = () => true) {
  for (let i = 0; i < 2; i++) {
    const at = game[name].findIndex(ok);
    if (at >= 0) return game[name].splice(at, 1)[0];
    game[name] = shuffle(all());
  }
  return null;
}

/**
 * Провести вечер. stage показывает и спрашивает, и всё это — обещания:
 *   round() — начало круга; away(i) — игрока нет на связи, ход пропускаем; begin(i) — ход перешёл;
 *   roll(i, сколько кубиков) — бросок, вернёт числа;
 *   ask(i, { kind, … }) — вопрос игроку, вернёт номер ответа; hop(i, сколько осталось) — шаг на соседнюю
 *   клетку; fly(список [i, …]) — фишки перелетают на свои новые места; land(i) — остановился;
 *   coins(список { i, sum, saved }, почему) — монеты прибавились или убавились; card(i, какая, кого ещё
 *   касается) — сюрприз; item(i, какой) — вещь в карман; lap(i, первым ли) — прошёл круг; rush() — начался
 *   последний круг; finish(i) — дошёл до финиша;
 *   contest(id, кто, как) — сыграть в игру, вернёт места; prizes(id, места, монеты) — таблица после неё;
 *   last() — впереди последняя игра; medals(список) — награды; over() — конец; keep() — пора сохранить;
 *   idle(i) — спит ли телефон игрока; minis и shorts — какие игры бывают.
 */
export async function evening(game, stage) {
  while (game.phase === 'road') {
    await stage.round();
    for (; game.turn < game.order.length; game.turn++) {
      const i = game.order[game.turn];
      stage.keep();
      if (!game.men[i].place && !(await stage.away(i))) await turn(game, stage, i);
    }
    game.turn = 0;
    game.round++;
    if (game.men.some(({ place }) => place)) game.phase = 'final';
    else if (game.quiet >= DULL * game.men.length) await contest(game, stage, null, 'gather');
    stage.keep();
  }
  if (game.phase === 'final') {
    // Добежали слишком быстро — сперва доиграем то, чего не успели.
    while (game.played < LEAST - 1) await contest(game, stage, null, 'gather');
    await stage.last();
    await contest(game, stage, null, 'last');
    award(game);
    game.phase = 'over';
    stage.keep();
    await stage.medals(game.medals);
  }
  await stage.over();
}

async function turn(game, stage, i) {
  const man = game.men[i];
  game.quiet++;
  await stage.begin(i);
  for (let throws = 0, again = true; again && !man.place && throws < THROWS; throws++) {
    const dice = await stage.roll(i, man.two ? 2 : 1);
    man.two = false;
    man.sixes += dice.filter((value) => value === 6).length;
    await travel(game, stage, i, dice.reduce((sum, value) => sum + value, 0));
    again = !man.place && (await land(game, stage, i, 0)) && throws < THROWS - 1;
  }
}

/** n шагов вперёд. На развилках спрашиваем, куда. */
async function travel(game, stage, i, n) {
  const { map, men } = game, man = men[i];
  for (let more = n; more > 0 && !man.place; more--) {
    const ways = exits(map, man.at);
    let way = ways[0];
    if (ways.length > 1) {
      way = ways[await stage.ask(i, { kind: 'fork', ways, more })] || way;
      const toll = way.lane >= 0 && man.at === map.lanes[way.lane].from ? map.lanes[way.lane].toll : 0;
      if (toll) {
        if (man.coins < toll) way = ways[0];
        else await pay(game, stage, [[i, -toll]], 'toll');
      }
    }
    const again = way.cell === map.length && man.lap < game.laps - 1; // это ещё не финиш: кругов впереди хватает
    man.trail.push(man.at);
    man.at = again ? 0 : way.cell;
    man.steps++;
    await stage.hop(i, more - 1);
    if (again) await lapped(game, stage, i);
    else if (man.at === map.length) {
      const early = men.filter(({ place }) => place).length;
      man.place = early + 1;
      await stage.finish(i);
      await pay(game, stage, [[i, game.laps > 1 ? LAP + (early ? 0 : HASTE) : CHEST[Math.min(early, CHEST.length - 1)]]], 'chest');
    }
  }
}

/** Круг позади. Первому, кто его прошёл, — надбавка, и он же начинает последний круг для всех. */
async function lapped(game, stage, i) {
  const man = game.men[i], first = man.lap === game.led;
  man.lap++;
  man.trail = []; // назад за старт уже не вернуться
  await stage.lap(i, first);
  await pay(game, stage, [[i, LAP + (first ? HASTE : 0)]], 'lap');
  if (!first) return;
  game.led++;
  if (rush(game)) await stage.rush();
}

/** n шагов назад по своим же следам. */
async function retreat(game, stage, i, n) {
  const man = game.men[i];
  for (let more = Math.min(n, man.trail.length); more > 0; more--) {
    man.at = man.trail.pop();
    await stage.hop(i, more - 1, true);
  }
}

/** Фишка остановилась: что на клетке, то и происходит. deep — сколько раз за бросок её уже переносило. Вернёт, бросать ли ещё. */
async function land(game, stage, i, deep) {
  const { map, men } = game, man = men[i], kind = map.kinds[man.at], worth = map.worth[man.at];
  await stage.land(i);
  const here = men.map((one, k) => k).filter((k) => k !== i && men[k].at === man.at && man.at > 0);
  if (here.length) await pay(game, stage, here.map((k) => [k, -BUMP]).concat([[i, 'rest']]), 'bump');
  if (kind === 'plus') await pay(game, stage, [[i, worth]], 'cell');
  else if (kind === 'minus') await pay(game, stage, [[i, -worth]], 'cell');
  else if (kind === 'game') await contest(game, stage, i, 'cell');
  else if (kind === 'duel') await duel(game, stage, i);
  else if (kind === 'what') return surprise(game, stage, i, deep);
  else if (kind === 'again') return true;
  else if ((kind === 'ahead' || kind === 'behind') && !deep) {
    await (kind === 'ahead' ? travel : retreat)(game, stage, i, worth);
    if (!man.place) return land(game, stage, i, deep + 1);
  }
  return false;
}

/**
 * Раздать и забрать монеты: list — [игрок, сколько]; 'rest' — всё, что отдали другие. Больше, чем есть, не
 * отнимешь, а у кого амулет, тот ничего не теряет, но только один раз.
 */
async function pay(game, stage, list, why) {
  const done = [], rate = rush(game) && !FLAT.includes(why) ? 2 : 1;
  let pool = 0;
  list.forEach(([i, sum]) => {
    const man = game.men[i];
    sum = sum === 'rest' ? pool : sum * rate;
    const saved = sum < 0 && man.charm && why !== 'toll';
    if (saved) man.charm = false;
    const real = saved ? 0 : Math.max(-man.coins, sum);
    man.coins += real;
    if (real < 0) {
      man.lost -= real;
      pool -= real;
    }
    done.push({ i, sum: real, saved });
  });
  await stage.coins(done, why);
}

/** Мини-игра для всех. by — кто её запустил: он и выбирает из трёх; null — выбирает случай. */
async function contest(game, stage, by, why) {
  const { men } = game, double = why === 'last' || rush(game), all = men.map((one, i) => i);
  const small = why === 'party';
  const options = small ? [draw(game, 'shorts', stage.shorts)] : by === null ? [draw(game, 'minis', stage.minis)] : [draw(game, 'minis', stage.minis), draw(game, 'minis', stage.minis), draw(game, 'shorts', stage.shorts)];
  const id = options.length > 1 ? options[await stage.ask(by, { kind: 'game', options })] || options[0] : options[0];
  // Что не выбрали, возвращается в колоду: ещё пригодится.
  options.filter((one) => one !== id).forEach((one) => game[stage.minis().includes(one) ? 'minis' : 'shorts'].push(one));
  const short = !stage.minis().includes(id);
  const places = await stage.contest(id, all, { why, by, short, double });
  game.quiet = 0;
  game.played++;
  places.forEach((place, i) => (men[i].wins += place === 1 ? 1 : 0));
  const list = places.map((place, i) => [i, prize(place, men.length, short, double)]);
  const before = men.map(({ coins }) => coins);
  await pay(game, { coins: (done) => stage.prizes(id, places, done, before) }, list, 'game');
}

/** Дуэль: соперника выбирает тот, кто наступил. */
async function duel(game, stage, i) {
  const { men } = game, others = men.map((one, k) => k).filter((k) => k !== i), awake = others.filter((k) => !stage.idle(k)), rivals = awake.length ? awake : others;
  const foe = rivals.length > 1 ? rivals[await stage.ask(i, { kind: 'rival', rivals })] || rivals[0] : rivals[0];
  const id = draw(game, 'shorts', stage.shorts);
  const places = await stage.contest(id, [i, foe], { why: 'duel', by: i, short: true });
  game.quiet = 0;
  game.played++;
  [i, foe].forEach((k) => men[k].duels++);
  const winner = places[0] === places[1] ? null : places[0] && (!places[1] || places[0] < places[1]) ? i : foe;
  if (winner === null) return stage.coins([], 'draw');
  const loser = winner === i ? foe : i;
  men[winner].wins++;
  return pay(game, stage, [[loser, -DUEL], [winner, 'rest']], 'duel');
}

/** Сюрприз. Вернёт, бросать ли ещё. */
async function surprise(game, stage, i, deep) {
  const { men, map } = game, man = men[i], others = men.map((one, k) => k).filter((k) => k !== i);
  const road = others.filter((k) => !men[k].place && men[k].at > 0 && men[k].at !== man.at); // кого можно двигать
  const ahead = road.filter((k) => men[k].lap === man.lap && left(map, men[k].at) < left(map, man.at)).sort((a, b) => left(map, men[b].at) - left(map, men[a].at))[0]; // через старт магнит не тянет
  const rich = others.filter((k) => men[k].coins > 1);
  const fits = {
    wind: () => !deep, keys: () => !deep && man.trail.length > 3, swap: () => road.length, quake: () => road.length > 1,
    luck: () => !man.two, charm: () => !man.charm, magnet: () => ahead !== undefined, thief: () => rich.length,
    hole: () => man.coins > 2, treat: () => man.coins >= others.length, robin: () => Math.max(...men.map(({ coins }) => coins)) - Math.min(...men.map(({ coins }) => coins)) > 5,
  };
  const id = draw(game, 'deck', () => [].concat(...Object.keys(CARDS).map((card) => Array(CARDS[card]).fill(card))), (card) => !fits[card] || fits[card]());
  const other = id === 'swap' ? pick(road) : id === 'magnet' ? ahead : null;
  man.cards++;
  await stage.card(i, id, other);
  if (id === 'purse') await pay(game, stage, [[i, 6]], id);
  else if (id === 'hole') await pay(game, stage, [[i, -4]], id);
  else if (id === 'birthday') await pay(game, stage, others.map((k) => [k, -2]).concat([[i, 'rest']]), id);
  else if (id === 'treat') await pay(game, stage, [[i, -others.length]].concat(others.map((k) => [k, 1])), id);
  else if (id === 'rain') await pay(game, stage, men.map((one, k) => [k, 3]), id);
  else if (id === 'robin') {
    const order = ranks(game);
    await pay(game, stage, [[order[0], -5], [order[order.length - 1], 'rest']], id);
  } else if (id === 'wind') {
    await travel(game, stage, i, 3);
    if (!man.place) return land(game, stage, i, deep + 1);
  } else if (id === 'keys') {
    await retreat(game, stage, i, 3);
    return land(game, stage, i, deep + 1);
  } else if (id === 'swap') {
    [man.at, men[other].at] = [men[other].at, man.at];
    [man.trail, men[other].trail] = [men[other].trail, man.trail];
    [man.lap, men[other].lap] = [men[other].lap, man.lap];
    await stage.fly([i, other], id);
  } else if (id === 'magnet') {
    man.trail = men[other].trail.slice();
    man.at = men[other].at;
    await stage.fly([i], id);
  } else if (id === 'quake') {
    const shaken = men.map((one, k) => k).filter((k) => !men[k].place && men[k].trail.length);
    shaken.forEach((k) => {
      for (let n = 0; n < 2 && men[k].trail.length; n++) men[k].at = men[k].trail.pop();
    });
    await stage.fly(shaken, id);
  } else if (id === 'luck' || id === 'charm') {
    man[id === 'luck' ? 'two' : 'charm'] = true;
    await stage.item(i, id);
  } else if (id === 'saving') {
    const [value] = await stage.roll(i, 1, id);
    await pay(game, stage, [[i, value]], id);
  } else if (id === 'guess') {
    const odd = (await stage.ask(i, { kind: 'guess' })) === 0, [value] = await stage.roll(i, 1, id);
    await pay(game, stage, [[i, (value % 2 === 1) === odd ? 6 : -3]], id);
  } else if (id === 'thief') {
    const k = rich.length > 1 ? rich[await stage.ask(i, { kind: 'victim', rivals: rich })] || rich[0] : rich[0];
    await pay(game, stage, [[k, -4], [i, 'rest']], id);
  } else if (id === 'gather') await contest(game, stage, null, 'party');
  return false;
}

/** Награды в конце: три случайные из тех, где победитель ясен. */
function award(game) {
  const { men } = game, most = Math.max(1, Math.floor(men.length / 3));
  const found = MEDALS.map((id) => {
    const top = Math.max(...men.map((one) => one[id]));
    return { id, value: top, who: top ? men.map((one, i) => i).filter((i) => men[i][id] === top) : [] };
  }).filter(({ who }) => who.length && who.length <= most);
  game.medals = shuffle(found).slice(0, 3);
  game.medals.forEach(({ who }) => who.forEach((i) => (men[i].coins += MEDAL)));
}
