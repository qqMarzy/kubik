// Фаркл на одном телефоне: выбор игроков, кнопки под столом и правила. Сам стол и
// ход партии — в table.js.

import { DICE, canRoll, canTake, diceLeft, leaders, pot, usefulDice } from './game.js';
import { createTable } from './table.js';
import { createTaps } from './taps.js';
import { rulebook } from './rulebook.js';
import { dicePhrase, fillKey, fillNote, format, goalPhrase, sumUp, winPhrase } from './words.js';
import { memory } from '../memory.js';
import { sound } from '../sound/sound.js';

const GOALS = [5000, 10000];

const $ = (id) => document.getElementById(id);

export function createFarkle({ view, calm }) {
  const root = $('farkle');
  const ring = $('ring');
  const tally = $('tally');
  const goalLine = $('goal');
  const rollKey = $('roll');
  const takeKey = $('take');
  const sheet = $('rules');

  const setup = Object.assign({ count: 2, goal: 10000, names: [] }, memory.read('farkle-setup'));
  const saved = memory.read('farkle-hints');
  let hints = saved === null ? 3 : saved; // сколько ещё раз подсказать про отметки

  const table = createTable({ view, calm, root, ring, kept: $('kept'), purse: takeKey, makeSeat, biggest: 76, onChange: render });
  const { middle } = table;
  const taps = createTaps({ view, hand: table.hand, box: ring });

  const note = (...parts) => fillNote(tally, parts);

  function makeSeat(i) {
    const seat = document.createElement('li');
    seat.className = 'seat tile';
    seat.innerHTML = `<input class="name" maxlength="10" autocomplete="off" autocorrect="off" spellcheck="false"
      enterkeyhint="done" aria-label="Имя игрока ${i + 1}" placeholder="Игрок ${i + 1}">
      <span class="points"><b>0</b><i></i></span>`;
    const input = seat.firstElementChild;
    input.value = setup.names[i] || '';
    input.readOnly = Boolean(table && table.game);
    input.tabIndex = input.readOnly ? -1 : 0;
    input.addEventListener('input', () => {
      setup.names[i] = input.value.trim();
      memory.write('farkle-setup', setup);
    });
    input.addEventListener('keydown', (event) => event.key === 'Enter' && input.blur());
    input.addEventListener('blur', () => scrollTo(0, 0));
    return seat;
  }

  // ---------- Надписи и кнопки ----------

  function render() {
    const { game, news, locked } = table;
    memory.write('farkle', game && game.phase !== 'over' ? { game, news } : null);
    root.classList.toggle('setup', !game);
    placeTaps();
    if (!game) {
      renderSetup();
      return;
    }

    const { phase, turn, last } = game;
    const over = phase === 'over';
    goalLine.textContent = goalPhrase(game);
    goalLine.parentElement.classList.toggle('hot', last !== null && !over);
    ring.querySelectorAll('.seat .name').forEach((name) => {
      name.readOnly = true;
      name.tabIndex = -1;
    });

    if (over) {
      const best = leaders(game);
      table.title(best.length > 1 ? 'Ничья!' : 'Победа!', winPhrase(game, best), best[0]);
      note('');
      fillKey(rollKey, 'Ещё раз', '', !locked);
      fillKey(takeKey, 'Новый состав', '', !locked);
      return;
    }

    if (phase === 'ready') {
      table.title(game.players[turn].name, 'Нажми, чтобы бросить', turn);
      middle.append(callToRoll());
      note(...news);
      fillKey(rollKey, 'Бросить', '', !locked);
      fillKey(takeKey, '');
      return;
    }

    // Пока кубики летят, результат уже посчитан, но подсказывать его рано.
    if (locked) {
      note('');
      fillKey(rollKey, 'Бросить ещё', '', false);
      fillKey(takeKey, 'Забрать', '', false);
      return;
    }
    const left = diceLeft(game);
    const hot = canRoll(game) && left === DICE;
    const parts = sumUp(game);
    if (hot) parts.push({ line: 'Сыграли все шесть: можно снова' });
    else if (hints > 0 && parts.length) parts.push({ line: 'Лишний кубик можно снять касанием' });
    note(...(parts.length ? parts : ['Отметь хотя бы один кубик']));
    fillKey(rollKey, hot ? 'Бросить снова' : 'Бросить ещё', canRoll(game) ? dicePhrase(left) : '', canRoll(game));
    fillKey(takeKey, 'Забрать', canTake(game) ? format(pot(game)) : '', canTake(game));
  }

  /** Невидимая кнопка на весь стол: бросить можно касанием где угодно. */
  function callToRoll() {
    const call = document.createElement('button');
    call.className = 'call';
    call.setAttribute('aria-label', 'Бросить кубики');
    call.addEventListener('pointerdown', (event) => event.isPrimary && event.button === 0 && rollDice({ x: event.clientX, y: event.clientY }));
    call.addEventListener('click', (event) => event.detail === 0 && rollDice());
    return call;
  }

  function placeTaps() {
    const { game, locked, thrown } = table;
    if (!game || game.phase !== 'choose' || locked) {
      taps.clear();
      return;
    }
    const useful = usefulDice(game);
    const which = thrown.map((_, i) => i).filter((i) => useful[i]);
    taps.place(which.map((i) => ({ die: thrown[i], value: game.roll[i], on: game.picked[i] })), (k) => {
      if (hints) memory.write('farkle-hints', (hints = 0));
      table.toggle(which[k]);
    });
  }

  function renderSetup() {
    goalLine.textContent = 'Фаркл';
    goalLine.parentElement.classList.remove('hot');
    middle.classList.remove('off');
    middle.innerHTML = `
      <p id="ask-count">Сколько вас?</p>
      <div class="choice" role="group" aria-labelledby="ask-count">
        ${[2, 3, 4, 5, 6].map((n) => `<button class="key" data-count="${n}" aria-pressed="${n === setup.count}"><b>${n}</b></button>`).join('')}
      </div>
      <p id="ask-goal">Играем до</p>
      <div class="choice" role="group" aria-labelledby="ask-goal">
        ${GOALS.map((n) => `<button class="key" data-goal="${n}" aria-pressed="${n === setup.goal}"><b>${format(n)}</b></button>`).join('')}
      </div>
      <p>Имена на плитках можно поменять</p>`;
    note('');
    fillKey(rollKey, 'Начать', '', !table.locked);
    fillKey(takeKey, '');
  }

  middle.addEventListener('click', (event) => {
    const button = event.target.closest('[data-count], [data-goal]');
    if (!button) return;
    const { count, goal } = button.dataset;
    if (count) {
      setup.count = Number(count);
      table.seatPlayers(setup.count);
    } else setup.goal = Number(goal);
    memory.write('farkle-setup', setup);
    render();
    middle.querySelector(count ? '[data-count][aria-pressed="true"]' : '[data-goal][aria-pressed="true"]').focus({ preventScroll: true });
  });

  function begin(names, goal, first) {
    if (document.activeElement) document.activeElement.blur();
    table.begin(names, goal, first);
  }

  /** Подсказку про отметки показываем несколько первых раз. */
  async function rollDice(point) {
    await table.roll(point);
    if (hints && table.game && table.game.phase === 'choose') memory.write('farkle-hints', --hints);
  }

  rollKey.addEventListener('click', () => {
    const { game, locked } = table;
    if (locked) return;
    if (!game) begin(Array.from({ length: setup.count }, (_, i) => setup.names[i] || `Игрок ${i + 1}`), setup.goal, 0);
    else if (game.phase === 'over') begin(game.players.map((p) => p.name), game.goal, (game.first + 1) % game.players.length);
    else rollDice();
  });

  takeKey.addEventListener('click', () => {
    if (table.locked) return;
    if (table.game && table.game.phase === 'over') table.reset(setup.count);
    else table.take();
  });

  root.addEventListener('pointerdown', () => table.hurry());

  // ---------- Правила ----------

  $('rules-open').addEventListener('click', () => {
    const { game, locked } = table;
    const running = game && game.phase !== 'over' && !locked;
    sheet.innerHTML = `${rulebook(game ? game.goal : setup.goal)}
      <div class="actions">
        ${running ? '<button class="key" data-act="ask"><b>Новая партия</b></button>' : ''}
        <button class="key white" data-act="close" autofocus><b>Понятно</b></button>
      </div>`;
    sheet.onclick = (event) => {
      const button = event.target.closest('[data-act]');
      const act = button && button.dataset.act;
      if (act === 'ask') {
        // Счёт пропадёт насовсем, поэтому переспрашиваем.
        button.dataset.act = 'quit';
        button.children[0].textContent = 'Точно закончить?';
        return;
      }
      if (event.target === sheet || act) sheet.close();
      if (act === 'quit') table.reset(setup.count);
    };
    sheet.showModal();
    sheet.scrollTop = 0;
  });

  // ---------- Вход и выход ----------

  return {
    layout: table.relayout,

    /** from — большой кубик с главного экрана и камера, под которой он стоял. */
    enter(from) {
      root.hidden = false;
      requestAnimationFrame(() => root.classList.remove('away'));
      sound.music(true);
      table.open(memory.read('farkle'), setup.count, from);
    },

    /** Кубики разлетаются, один возвращается на главный экран. home — его камера. */
    async leave(home) {
      if (sheet.open) sheet.close();
      taps.clear();
      root.classList.add('away');
      const q = await table.close(home);
      root.hidden = true;
      return { q, aim: home };
    },
  };
}
