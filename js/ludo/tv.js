// Лудо на телевизоре: доска посередине, по углам — плитки игроков, рядом с плиткой того, чей
// ход, падает кубик. Кнопки — на телефонах.

import { createTable } from './table.js';
import { fieldFor } from './field.js';
import { housed, newGame, rank, winner } from './game.js';
import { chancePhrase, pegs } from './words.js';
import { t } from '../lang.js';
import { CROWN } from '../art.js';
import { fx } from '../fx.js';
import { center, squeeze } from '../motion.js';
import { panAt, sound } from '../sound/sound.js';

/** root — место на экране; changed() — разослать телефонам новое состояние. */
export function createLudoTv({ view, calm, root, changed }) {
  root.innerHTML = '<div class="sides"></div><p class="status"></p>';
  const [seats, status] = root.children;

  let ids = []; // чьё место: номера телефонов по кругу
  let count = 0; // сколько у каждого фишек
  let people = []; // кто в комнате и на связи ли
  let host = ''; // кто ведущий: он решает, что после партии
  let step = Date.now() % 1e9; // номер положения на столе: нажатие годится, только если телефон видел именно его
  let seen = '';
  let waiting = 0;

  const u = () => Math.min(innerHeight / 100, innerWidth / 177.8); // та же, что в css

  const table = createTable({ view, calm, root, places, tray, seat: (i) => seats.children[i], pads: true, onChange: render });

  /**
   * Где плитка угла corner: right — справа ли от доски, low — внизу ли, row — какая по счёту в своей
   * половине. На кресте их по одной в каждом углу экрана, вокруг звезды — до двух.
   */
  function sideOf(field, corner) {
    const spot = (at) => ({ right: field.lean[at] < 179, low: field.lean[at] > 91 && field.lean[at] < 271, up: Math.cos((field.lean[at] * Math.PI) / 180) });
    const mine = spot(corner), same = field.lean.map((angle, at) => at).filter((at) => spot(at).right === mine.right && spot(at).low === mine.low);
    return Object.assign(mine, { row: same.filter((at) => spot(at).up > mine.up).length, of: same.length });
  }

  function places() {
    const wide = 106 * u();
    return { field: { left: (innerWidth - wide) / 2, top: innerHeight / 2 - 47.5 * u(), width: wide, height: 94.5 * u() }, unit: 12.5 * u(), tilt: 61, far: 34 };
  }

  /** Кубик падает сбоку от доски: у верхних игроков под их плиткой, у нижних — над ней. */
  function tray(i) {
    const { players } = table.game, field = fieldFor(players.length), { right, low, of } = sideOf(field, players[i].corner);
    const wide = innerWidth / 2 - 52.5 * u(), tight = of > 1; // плиток две, и места между ними меньше
    return { left: right ? innerWidth - wide - 4 * u() : 4 * u(), top: innerHeight / 2 + (tight ? (low ? -14 : -10) : low ? -24 : -15) * u(), width: wide, height: (tight ? 27 : 36) * u() };
  }

  const find = (id) => people.find((one) => one.id === id);
  const online = (id) => Boolean((find(id) || {}).on);

  function seatPlayers(players) {
    const field = fieldFor(players.length);
    seats.className = `sides${field.arms > 4 ? ' star' : ''}`;
    seats.innerHTML = players.map(({ corner }) => {
      const { right, low, row, of } = sideOf(field, corner);
      return `<div class="seat tile ${field.colors[corner]} at-${right ? 'right' : 'left'} at-${low ? 'low' : 'up'} row-${row} of-${of}"><b class="name"></b><span class="pegs"></span>${CROWN}</div>`;
    }).join('');
    players.forEach(({ name }, i) => (seats.children[i].children[0].textContent = name));
    names();
  }

  const names = () => Array.from(seats.children).forEach((seat) => squeeze(seat.children[0]));

  function render() {
    const { game, locked, last } = table;
    if (!game) return;
    const { phase, turn } = table, { players } = game;
    if (seats.children.length !== players.length || players.some(({ name, corner }, i) => seats.children[i].children[0].textContent !== name || !seats.children[i].classList.contains(fieldFor(players.length).colors[corner]))) seatPlayers(players);
    const over = phase === 'over', best = winner(game);
    const now = [turn, phase, locked, game.roll, game.tries, last ? last.n : 0].join();
    if (now !== seen) {
      seen = now;
      step++;
    }

    players.forEach((player, i) => {
      const seat = seats.children[i], [, dots] = seat.children;
      seat.classList.toggle('turn', over ? i === best : i === turn);
      seat.classList.toggle('won', over && i === best);
      seat.classList.toggle('lost', !online(ids[i]));
      const text = over && i !== best ? t('{n}-е место', { n: rank(game, i) }) : '';
      if (text) dots.textContent = text;
      else dots.innerHTML = pegs(housed(game, i), player.pieces.length);
    });

    const { right, low, of } = sideOf(fieldFor(players.length), players[over ? best : turn].corner);
    status.className = `status at-${right ? 'right' : 'left'} at-${low ? 'low' : 'up'} of-${of}${over ? ' big' : ''}`;
    status.textContent = over ? t('Победа!') : statusOf(phase, turn);

    // Кто ушёл совсем, тот ход пропускает сам собой, если есть кому играть дальше.
    clearTimeout(waiting);
    if (!over && !locked && !find(ids[turn]) && ids.some(online)) waiting = setTimeout(table.pass, 1200);
    changed();
  }

  /** Что сейчас делает тот, чей ход. */
  function statusOf(phase, turn) {
    if (phase === 'fly' || phase === 'walk') return '';
    if (!table.locked && !online(ids[turn])) return t('Не в сети, ждём');
    if (phase === 'stuck') return t('Ходить нечем');
    if (phase === 'choose') return table.locked ? '' : t('Выбирает фишку');
    if (table.shaking) return t('Трясёт кубик…');
    return chancePhrase(table.game) || t('Кубик в телефоне — бросай!');
  }

  /** Победитель коснулся своего телефона в точке (x, y): туда же на телевизоре летит ракета. */
  function salute(i, { x, y }) {
    const spot = (v, a, b) => a + (b - a) * Math.min(1, Math.max(0, Number(v) || 0));
    const to = { x: innerWidth * spot(x, 0.06, 0.94), y: innerHeight * spot(y, 0.08, 0.62) };
    fx.rocket(center(seats.children[i].getBoundingClientRect()), to, (at) => sound.firework(panAt(at)));
  }

  return {
    /** Новая партия или, если есть saved, продолжение; from — большой кубик и его камера. */
    start({ players, options, saved, from }) {
      ids = saved ? saved.ids : players.map((one) => one.id);
      count = options.pieces;
      return table.open(saved ? { game: saved.game, last: saved.last } : { game: newGame(players.map((one) => one.name), count) }, from);
    },

    /** Кто в комнате: пропавших видно на плитках. */
    people(list, leader) {
      people = list;
      host = leader;
      if (table.game) render();
    },

    /** Телефон что-то нажал. leads — это ведущий. */
    act({ id }, what, leads) {
      const { game, locked } = table;
      if (!game || locked) return;
      const turn = ids[game.turn] === id;
      const mine = turn && what.at === step;
      if (what.do === 'roll' && mine) table.roll();
      else if (what.do === 'go' && mine) table.choose(what.piece);
      else if (what.do === 'hold' && turn) table.hold(Boolean(what.on));
      else if (what.do === 'pass' && what.at === step && !online(ids[game.turn])) table.pass();
      else if (what.do === 'again' && leads && game.phase === 'over') {
        // Имена могли смениться, пока играли; начинает следующий по кругу.
        table.begin(ids.map((one, i) => (find(one) || game.players[i]).name), count, (game.first + 1) % ids.length);
      } else if (what.do === 'fire' && game.phase === 'over' && ids[winner(game)] === id) salute(winner(game), what);
    },

    /** Что должны знать телефоны. */
    state() {
      const { game, last, locked, shaking, offered } = table;
      if (!game) return null;
      const { phase, turn } = table, { players, roll, tries, again } = game;
      return {
        step, ids, turn, phase, tries, again,
        roll: phase === 'fly' || phase === 'ready' ? 0 : roll,
        busy: locked,
        hold: shaking,
        moves: offered.map(({ piece, to }) => [piece, to]),
        players: players.map(({ name, corner, pieces, ate, lost, sixes }) => ({ name, corner, pieces, ate, lost, sixes })),
        last,
      };
    },

    /** С чем продолжать партию, если страницу откроют заново. */
    save: () => ({ ids, game: table.game, last: table.last }),

    relabel: () => table.game && render(),
    seat: (id) => seats.children[ids.indexOf(id)],
    target: () => (table.game && table.game.phase !== 'over' ? ids[table.game.turn] : ids[winner(table.game)]),
    layout() {
      names();
      table.relayout();
    },

    async stop(home) {
      clearTimeout(waiting);
      const q = await table.close(home);
      return { q, aim: home };
    },
  };
}
