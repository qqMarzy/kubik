// Фаркл на телевизоре: стол во весь экран, а кнопки — на телефонах игроков. До броска
// кубики лежат у того, чей ход, в телефоне и вылетают на стол из его плитки.

import { DICE, canTake, diceLeft, leaders, newGame, pot } from './game.js';
import { createTable } from './table.js';
import { cheatSheet } from './rulebook.js';
import { eventPhrase, fillNote, goalPhrase, sumUp, winPhrase } from './words.js';
import { format, t, translate } from '../lang.js';
import { fx } from '../fx.js';
import { center, squeeze } from '../motion.js';
import { panAt, sound } from '../sound/sound.js';

/** root — место на экране; changed() — разослать телефонам новое состояние. */
export function createFarkleTv({ view, calm, root, changed }) {
  root.innerHTML = `
    <div class="ring"></div>
    <aside class="stake">
      <p class="goal"></p>
      <p class="pot"><span data-t>на кону</span><b></b></p>
      <div class="kept"></div>
      <p class="tally"></p>
      <div class="cheat"></div>
      <table class="places"></table>
    </aside>`;
  const [ring, stake] = root.children;
  const [goalLine, pile, kept, tally, cheat, places] = stake.children;

  const table = createTable({ view, calm, root, ring, kept, purse: pile, makeSeat, biggest: 190, pads: true, onChange: render });

  let ids = []; // чьё место: номера телефонов по кругу
  let people = []; // кто в комнате и на связи ли
  let host = ''; // кто ведущий: он решает, что после партии
  let step = Date.now() % 1e9; // номер положения на столе: нажатие годится, только если телефон видел именно его
  let seen = '';
  let waiting = 0;

  function makeSeat() {
    const seat = document.createElement('li');
    seat.className = 'seat tile';
    seat.innerHTML = '<b class="name"></b><span class="points"><b>0</b><i></i></span>';
    return seat;
  }

  const find = (id) => people.find((one) => one.id === id);
  const online = (id) => Boolean((find(id) || {}).on);

  function render() {
    const { game, event, locked, secret } = table;
    if (!game) return;
    const { phase, turn, last } = game;
    const over = phase === 'over';
    const now = [turn, phase, locked, secret, game.kept.length, game.bank, game.roll.join('')].join();
    if (now !== seen) {
      seen = now;
      step++;
    }

    goalLine.textContent = goalPhrase(game);
    goalLine.classList.toggle('hot', last !== null && !over);
    const sum = phase === 'choose' && !secret ? pot(game) : game.bank;
    pile.children[1].textContent = format(sum);
    // На кону пусто — вместо числа шпаргалка: сколько стоят кубики.
    stake.classList.toggle('empty', !sum);
    if (phase === 'choose' && !secret) {
      const parts = sumUp(game);
      if (canTake(game) && diceLeft(game) === DICE) parts.push({ line: t('Сыграли все шесть!') });
      fillNote(tally, parts);
    } else if (over) fillNote(tally, [find(host) ? t('Дальше решает {name}', { name: find(host).name }) : '']);
    else fillNote(tally, eventPhrase(event, game.players));

    stake.classList.toggle('over', over);
    if (over) {
      const best = leaders(game);
      showPlaces(game.players);
      table.title(best.length > 1 ? t('Ничья!') : t('Победа!'), winPhrase(game, best), best[0]);
    } else if (phase === 'ready') {
      const what = !online(ids[turn]) ? t('Не в сети, ждём') : table.shaking ? t('Трясёт кубики…') : t('Кубики в телефоне — бросай!');
      table.title(game.players[turn].name, what, turn);
    }
    ring.querySelectorAll('.seat').forEach((seat, i) => seat.classList.toggle('lost', !online(ids[i])));

    // Кто ушёл совсем, тот ход пропускает сам собой, если есть кому играть дальше.
    clearTimeout(waiting);
    if (!over && !locked && !find(ids[turn]) && ids.some(online)) waiting = setTimeout(table.pass, 1200);
    changed();
  }

  /** Кто какое место занял. */
  function showPlaces(players) {
    places.textContent = '';
    players.slice().sort((a, b) => b.score - a.score).forEach(({ name, score }) => {
      const row = places.insertRow();
      const place = players.filter((other) => other.score > score).length + 1;
      row.className = place === 1 ? 'first' : '';
      row.insertCell().textContent = place;
      row.insertCell().textContent = name;
      row.insertCell().textContent = format(score);
    });
  }

  /** Победитель коснулся своего телефона в точке (x, y): туда же на телевизоре летит ракета. */
  function salute(i, { x, y }) {
    const spot = (v, a, b) => a + (b - a) * Math.min(1, Math.max(0, Number(v) || 0));
    const to = { x: innerWidth * spot(x, 0.06, 0.94), y: innerHeight * spot(y, 0.08, 0.62) };
    fx.rocket(center(table.seat(i).getBoundingClientRect()), to, (at) => sound.firework(panAt(at)));
  }

  /** Надписи, которые сами не меняются. */
  function relabel() {
    translate(root);
    cheat.innerHTML = cheatSheet();
  }
  relabel();

  return {
    /** Новая партия или, если есть saved, продолжение; from — большой кубик и его камера. */
    start({ players, options, saved, from }) {
      ids = saved ? saved.ids : players.map((one) => one.id);
      const game = saved ? saved.game : newGame(players.map((one) => one.name), options.goal);
      return table.open({ game, event: saved ? saved.event : null }, 0, from);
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
      if (!game || (locked && what.do !== 'hurry')) return;
      const turn = ids[game.turn] === id;
      const mine = turn && what.at === step;
      if (what.do === 'roll' && mine) table.roll();
      else if (what.do === 'take' && mine && canTake(game)) table.take();
      else if (what.do === 'hold' && turn && game.phase !== 'over') table.hold(Boolean(what.on));
      else if (what.do === 'hurry' && turn) table.hurry();
      else if (what.do === 'pass' && what.at === step && !online(ids[game.turn])) table.pass();
      else if (what.do === 'again' && leads && game.phase === 'over') {
        const names = ids.map((one, i) => (find(one) || game.players[i]).name);
        table.begin(names, game.goal, (game.first + 1) % ids.length);
      } else if (what.do === 'fire' && game.phase === 'over' && leaders(game).includes(ids.indexOf(id))) salute(ids.indexOf(id), what);
    },

    /** Плитка человека, а если её нет — null. */
    seat: (id) => (ids.includes(id) && table.game ? table.seat(ids.indexOf(id)) : null),

    /** В кого сейчас летят помидоры: кто ходит, а в конце — победитель. */
    target() {
      const { game } = table;
      if (!game) return null;
      return ids[game.phase === 'over' ? leaders(game)[0] || 0 : game.turn];
    },

    /** Что знают телефоны. Пока кубики в воздухе, результат не выдаём. */
    state() {
      const { game, event, locked, secret } = table;
      if (!game) return null;
      return Object.assign({}, game, secret ? { phase: 'fly', roll: [], picked: [] } : null, { ids, event, step, busy: locked, hold: table.shaking, news: [] }); // news ждут страницы, открытые до обновления
    },

    save: () => table.game && { game: table.game, event: table.event, ids },
    layout() {
      ring.querySelectorAll('.seat .name').forEach(squeeze);
      table.relayout();
    },

    /** Телевизор заговорил на другом языке. */
    relabel() {
      relabel();
      if (table.game) render();
    },

    /** Убрать стол; возвращает кубик для следующего экрана, home — его камера. */
    async stop(home) {
      clearTimeout(waiting);
      const q = await table.close(home);
      return { q, aim: home };
    },
  };
}
