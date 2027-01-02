// «Магнат» на телевизоре: город во весь экран, а в середине — кто ходит, кубики и плитки игроков. Кнопки — на
// телефонах, и нажимать там можно не только в свой ход: строить и меняться разрешено всегда.

import { FIGURES } from '../dice/shapes.js';
import { fx } from '../fx.js';
import { t } from '../lang.js';
import { center } from '../motion.js';
import { panAt, sound } from '../sound/sound.js';
import * as rules from './game.js';
import { createTable } from './table.js';
import { optionsOf } from './words.js';

const LOST = 1200; // мс: кто ушёл совсем, за того ход заканчиваем сами

/** root — место на экране; changed() — разослать телефонам новое состояние. */
export function createTycoonTv({ view, calm, root, changed }) {
  let ids = []; // чьё место: номера телефонов по кругу
  let kind = 2; // какая партия
  let people = []; // кто в комнате и на связи ли
  let host = '';
  let step = Date.now() % 1e9; // номер положения на столе: нажатие годится, только если телефон видел именно его
  let seen = '';
  let waiting = 0;

  const u = () => Math.min(innerHeight / 100, innerWidth / 177.8); // та же, что в css
  const table = createTable({ view, calm, root, places, pads: true, onChange: render });

  function places() {
    const side = 3 * u(), top = 5.4 * u();
    return { field: { left: side, top, width: innerWidth - 2 * side, height: innerHeight - top - 1.6 * u() }, unit: 11.5 * u(), tilt: 63, far: 36, tall: innerHeight > innerWidth };
  }

  const find = (id) => people.find((one) => one.id === id);
  const online = (id) => Boolean((find(id) || {}).on);

  function render() {
    const { game, locked, flying } = table;
    if (!game) return;
    const { phase, turn } = game, now = [turn, phase, locked, flying, game.lap, game.again, game.players[turn].stuck, game.players[turn].at, game.debt ? game.debt.sum : 0].join();
    if (now !== seen) {
      seen = now;
      step++;
    }
    ids.forEach((id, i) => table.seat(i) && table.seat(i).classList.toggle('lost', !online(id)));

    // Ждём того, кого нет на связи: пусть это будет видно, а кто ушёл совсем, того пропускаем.
    clearTimeout(waiting);
    const who = phase === 'debt' ? game.debt.from : turn;
    if (!locked && ['ready', 'offer', 'debt'].includes(phase) && !online(ids[who])) {
      table.say(game.players[who].name, t('Не в сети, ждём'), table.hue(who));
      if (!find(ids[who]) && ids.some(online)) waiting = setTimeout(table.pass, LOST);
    }
    changed();
  }

  /** Победитель коснулся своего телефона в точке (x, y): туда же на телевизоре летит ракета. */
  function salute(i, { x, y }) {
    const spot = (v, a, b) => a + (b - a) * Math.min(1, Math.max(0, Number(v) || 0));
    fx.rocket(center(table.seat(i).getBoundingClientRect()), { x: innerWidth * spot(x, 0.06, 0.94), y: innerHeight * spot(y, 0.08, 0.62) }, (at) => sound.firework(panAt(at)));
  }

  const begin = (names, first) => table.begin(names, Object.assign(optionsOf(names.length, kind), { first }), FIGURES);

  /** Место из списка клеток, которое прислал телефон. */
  const cells = (list) => (Array.isArray(list) ? list.filter((cell, i) => Number.isInteger(cell) && cell >= 0 && cell < 40 && list.indexOf(cell) === i) : []);

  return {
    /** Новая партия или, если есть saved, продолжение; from — большой кубик и его камера. */
    async start({ players, options, saved, from }) {
      ids = saved ? saved.ids : players.map((one) => one.id);
      kind = options.kind;
      await table.open(saved ? { game: saved.game, shapes: saved.shapes } : null, from, ids.length);
      if (!saved) begin(players.map((one) => one.name), Math.floor(Math.random() * players.length));
    },

    /** Кто в комнате: пропавших видно на плитках. */
    people(list, leader) {
      const before = ids.map(online).join();
      people = list;
      host = leader;
      if (!table.game) return;
      if (!table.locked && before !== ids.map(online).join()) table.remind();
      render();
    },

    /** Телефон что-то нажал. leads — это ведущий. */
    act({ id }, what, leads) {
      const { game, locked } = table, i = ids.indexOf(id);
      if (!game || i < 0 || !table.seat(i)) return; // партию продолжают, а стол ещё не накрыт
      // Стройка, обмены и торги идут сами по себе, хоть кубики ещё летят.
      if (what.do === 'bid') table.bid(i, what.sum);
      else if (['build', 'raze', 'pawn', 'redeem'].includes(what.do)) table.manage(i, what.do, what.cell);
      else if (what.do === 'propose') table.propose({ from: i, to: what.to, give: cells(what.give), take: cells(what.take), sum: Math.round(Number(what.sum) || 0) });
      else if (what.do === 'accept' || what.do === 'refuse') {
        const deal = game.deals.find((one) => one.id === what.deal);
        if (deal && (deal.to === i || (deal.from === i && what.do === 'refuse'))) table[what.do](what.deal);
      } else if (what.do === 'fire' && game.phase === 'over' && rules.ranks(game)[0] === i) salute(i, what);
      if (locked) return;
      const turn = game.turn === i, mine = turn && what.at === step;
      if (what.do === 'roll' && mine) table.roll();
      else if (what.do === 'hold' && turn) table.hold(Boolean(what.on));
      else if (what.do === 'unlock' && mine) table.unlock(Boolean(what.key));
      else if (what.do === 'buy' && mine) table.buy();
      else if (what.do === 'decline' && mine) table.decline();
      else if (what.do === 'settle' && game.debt && game.debt.from === i) table.settle(Boolean(what.auto));
      else if (what.do === 'quit' && game.debt && game.debt.from === i && what.at === step) table.quit();
      else if (what.do === 'pass' && what.at === step && !online(ids[game.debt ? game.debt.from : game.turn])) table.pass();
      else if (what.do === 'again' && leads && game.phase === 'over') {
        // Имена могли смениться, пока играли; начинает следующий по кругу.
        begin(ids.map((one, k) => (find(one) || game.players[k]).name), (game.first + 1) % ids.length);
      }
    },

    /** Что должны знать телефоны: почти вся партия, но монеты — те, что уже прилетели. */
    state() {
      const { game, locked, flying, shaking, seen: cash, past } = table;
      if (!game) return null;
      const { players, own, level, pawned, phase, turn, lap, laps, calm: quiet, lot, debt, deals, dice, pool } = game;
      return {
        step, ids, phase, busy: locked, fly: flying, hold: shaking, host, past,
        game: {
          players: players.map(({ name, at, stuck, keys, out, got, best, built }, i) => ({ name, at, stuck, keys, out, got, best, built, cash: cash[i] })),
          own, level, pawned: pawned.map(Number), phase, turn, lap, laps, calm: quiet, lot, debt, deals, dice: flying ? [] : dice, pool,
        },
      };
    },

    /** С чем продолжать партию, если страницу откроют заново. */
    save: () => ({ ids, game: table.game, shapes: table.shapes }),

    relabel: () => table.game && table.relabel(),
    seat: (id) => table.seat(ids.indexOf(id)),
    target: () => (table.game ? ids[table.game.phase === 'over' ? rules.ranks(table.game)[0] : table.game.turn] : ''),
    layout: () => table.relayout(),

    async stop(home) {
      clearTimeout(waiting);
      const q = await table.close(home);
      return { q, aim: home };
    },
  };
}
