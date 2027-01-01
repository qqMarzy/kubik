// Фаркл на одном телефоне: выбор игроков, кнопки под столом и правила. Сам стол и
// ход партии — в table.js.

import { DICE, SAVE, diceLeft, leaders, pot } from './game.js';
import { createTable } from './table.js';
import { rulebook } from './rulebook.js';
import { dicePhrase, eventPhrase, fillKey, fillNote, goalPhrase, sumUp, winPhrase } from './words.js';
import { format, lang, t } from '../lang.js';
import { checked, listOf, memory, number, restore, stamp, text } from '../memory.js';
import { sound } from '../sound/sound.js';

const GOALS = [5000, 10000];
const GRACE = 450; // мс после броска, когда касание кубиков ещё не бросает: вдруг палец просто торопится

const $ = (id) => document.getElementById(id);

export function createFarkle({ view, calm }) {
  const root = $('farkle');
  const ring = $('ring');
  const tally = $('tally');
  const goalLine = $('goal');
  const rollKey = $('roll');
  const takeKey = $('take');
  const sheet = $('rules');

  const setup = checked({ count: 2, goal: 10000, names: [] }, memory.read('farkle-setup'), {
    count: (n) => number(n, 2, 6), goal: (n) => GOALS.includes(n), names: (list) => listOf(list, (name) => !name || text(name)),
  });
  const saved = memory.read('farkle-again');
  let hints = saved === null ? 3 : saved; // сколько ещё раз подсказать про касание кубиков
  let settled = 0; // когда кубики улеглись после броска
  let lost = false; // прошлая партия не открылась: сказать об этом

  const table = createTable({ view, calm, root, ring, kept: $('kept'), purse: takeKey, makeSeat, biggest: 76, onChange: render });
  const { middle } = table;

  const note = (...parts) => fillNote(tally, parts);

  const playerName = (i) => t('Игрок {n}', { n: i + 1 });

  function makeSeat(i) {
    const seat = document.createElement('li');
    seat.className = 'seat tile';
    seat.innerHTML = `<input class="name" maxlength="10" autocomplete="off" autocorrect="off" spellcheck="false"
      enterkeyhint="done" aria-label="${t('Имя игрока {n}', { n: i + 1 })}" placeholder="${playerName(i)}">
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
    const { game, event, locked } = table;
    memory.write('farkle', game && game.phase !== 'over' ? stamp({ game, event }, SAVE) : null);
    root.classList.toggle('setup', !game);
    sound.music(Boolean(game));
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
      table.title(best.length > 1 ? t('Ничья!') : t('Победа!'), winPhrase(game, best), best[0]);
      note('');
      fillKey(rollKey, t('Ещё раз'), '', !locked);
      fillKey(takeKey, t('Сменить игроков'), '', !locked);
      return;
    }

    if (phase === 'ready') {
      table.title(game.players[turn].name, t('Нажми, чтобы бросить'), turn);
      middle.append(callToRoll());
      note(...eventPhrase(event, game.players));
      fillKey(rollKey, t('Бросить'), '', !locked);
      fillKey(takeKey, '');
      return;
    }

    // Пока кубики летят, результат уже посчитан, но подсказывать его рано.
    if (locked) {
      note('');
      fillKey(rollKey, t('Бросить ещё'), '', false);
      fillKey(takeKey, t('Забрать'), '', false);
      return;
    }
    const left = diceLeft(game);
    const hot = left === DICE;
    const parts = sumUp(game);
    if (hot) parts.push({ line: t('Сыграли все шесть: можно снова') });
    else if (hints > 0) parts.push({ line: t('Коснись кубиков, чтобы бросить ещё') });
    note(...parts);
    fillKey(rollKey, hot ? t('Бросить снова') : t('Бросить ещё'), dicePhrase(left));
    fillKey(takeKey, t('Забрать'), format(pot(game)));
  }

  /** Невидимая кнопка на весь стол: бросить можно касанием где угодно. */
  function callToRoll() {
    const call = document.createElement('button');
    call.className = 'call';
    call.setAttribute('aria-label', t('Бросить кубики'));
    call.addEventListener('pointerdown', (event) => event.isPrimary && event.button === 0 && rollDice({ x: event.clientX, y: event.clientY }));
    call.addEventListener('click', (event) => event.detail === 0 && rollDice());
    return call;
  }

  // Кубики лежат — бросить ещё можно касанием самих кубиков.
  ring.addEventListener('pointerdown', (event) => {
    const { game, locked } = table;
    if (!event.isPrimary || event.button || locked || !game || game.phase !== 'choose') return;
    if (performance.now() - settled < GRACE || !table.touched(event.clientX, event.clientY)) return;
    if (hints) memory.write('farkle-again', (hints = 0));
    rollDice({ x: event.clientX, y: event.clientY });
  });

  function renderSetup() {
    goalLine.textContent = t('Фаркл');
    goalLine.parentElement.classList.remove('hot');
    middle.classList.remove('off');
    middle.innerHTML = `
      <p id="ask-count">${t('Сколько вас?')}</p>
      <div class="choice" role="group" aria-labelledby="ask-count">
        ${[2, 3, 4, 5, 6].map((n) => `<button class="key" data-count="${n}" aria-pressed="${n === setup.count}"><b>${n}</b></button>`).join('')}
      </div>
      <p id="ask-goal">${t('Играем до')}</p>
      <div class="choice" role="group" aria-labelledby="ask-goal">
        ${GOALS.map((n) => `<button class="key" data-goal="${n}" aria-pressed="${n === setup.goal}"><b>${format(n)}</b></button>`).join('')}
      </div>
      <p>${lost ? t('Прошлая партия не открылась') : t('Имена на плитках можно поменять')}</p>`;
    note('');
    fillKey(rollKey, t('Начать'), '', !table.locked);
    fillKey(takeKey, '');
  }

  middle.addEventListener('click', (event) => {
    const button = event.target.closest('[data-count], [data-goal]');
    if (!button) return;
    const { count, goal } = button.dataset;
    lost = false;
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

  async function rollDice(point) {
    await table.roll(point);
    settled = performance.now();
    if (hints && table.game && table.game.phase === 'choose') memory.write('farkle-again', --hints);
  }

  rollKey.addEventListener('click', () => {
    const { game, locked } = table;
    if (locked) return;
    if (!game) begin(Array.from({ length: setup.count }, (_, i) => setup.names[i] || playerName(i)), setup.goal, 0);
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
        ${running ? `<button class="key" data-act="ask"><b>${t('Новая партия')}</b></button>` : ''}
        <button class="key white" data-act="close" autofocus><b>${t('Понятно')}</b></button>
      </div>`;
    sheet.onclick = (event) => {
      const button = event.target.closest('[data-act]');
      const act = button && button.dataset.act;
      if (act === 'ask') {
        // Счёт пропадёт насовсем, поэтому переспрашиваем.
        button.dataset.act = 'quit';
        button.children[0].textContent = t('Точно закончить?');
        return;
      }
      if (event.target === sheet || act) sheet.close();
      if (act === 'quit') table.reset(setup.count);
    };
    sheet.showModal();
    sheet.scrollTop = 0;
  });

  // ---------- Вход и выход ----------

  lang.watch(() => {
    if (root.hidden) return;
    if (!table.game && !table.locked) table.seatPlayers(setup.count);
    render();
  });

  return {
    layout: table.relayout,

    /** from — большой кубик с главного экрана и камера, под которой он стоял. */
    enter(from) {
      root.hidden = false;
      requestAnimationFrame(() => root.classList.remove('away'));
      const saved = restore(memory.read('farkle'), SAVE);
      lost = !saved && memory.has('farkle');
      return memory.trial('farkle', table.open(saved, setup.count, from));
    },

    /** Кубики разлетаются, один возвращается на главный экран. home — его камера. */
    async leave(home) {
      if (sheet.open) sheet.close();
      root.classList.add('away');
      const q = await table.close(home);
      root.hidden = true;
      return { q, aim: home };
    },
  };
}
