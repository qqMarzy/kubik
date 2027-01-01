// Лудо на одном телефоне: выбор игроков, кнопки под полем и правила. Само поле и ход
// партии — в table.js.

import { createTable } from './table.js';
import { MOST, fieldFor } from './field.js';
import { SAVE, housed, newGame, rank, winner } from './game.js';
import { rulebook } from './rulebook.js';
import { chancePhrase, choices, pegs, timePhrase, usual } from './words.js';
import { fillKey } from '../farkle/words.js';
import { CROWN } from '../art.js';
import { lang, t, translate } from '../lang.js';
import { checked, listOf, memory, number, restore, stamp, text } from '../memory.js';
import { settings } from '../settings.js';
import { sound } from '../sound/sound.js';

const GRACE = 350; // мс после того, как кубик лёг, когда касание ещё не бросает: вдруг палец просто торопится

export function createLudo({ view, calm }) {
  const root = document.getElementById('ludo');
  root.innerHTML = `
    <header class="bar">
      <a class="icon" href="#" data-t-label aria-label="На главный экран">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 5 7.5 12l7 7"/></svg>
      </a>
      <p></p>
      <button class="icon" data-act="settings" data-t-label aria-label="Настройки">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8.2h7.6M16.8 8.2H20M4 15.8h3.2M12.4 15.8H20"/><circle cx="14.2" cy="8.2" r="2.6"/><circle cx="9.8" cy="15.8" r="2.6"/></svg>
      </button>
      <button class="icon" data-act="rules" data-t-label aria-label="Правила">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.8 9.2a3.3 3.3 0 1 1 4.9 2.9c-1.1.6-1.7 1.3-1.7 2.4M12 18.2v.1"/></svg>
      </button>
    </header>
    <div class="duo"></div>
    <div class="ground"><button class="call" aria-hidden="true" tabindex="-1"></button></div>
    <div class="duo"></div>
    <div class="tray"><p class="tally"></p><button class="call" data-t-label aria-label="Бросить кубик"></button></div>
    <div class="ask"></div>
    <footer class="panel">
      <p class="tally"></p>
      <div class="actions">
        <button class="key white"><b></b><span></span></button>
        <button class="key citron"><b></b><span></span></button>
      </div>
    </footer>`;
  translate(root);
  const [bar, above, field, below, tray, ask, panel] = root.children;
  const headline = bar.children[1], tally = panel.children[0];
  const [hint, call] = tray.children; // подсказка — над кубиком: под ним он бы её закрыл
  const [rollKey, extraKey] = panel.querySelectorAll('.key');
  const sheet = document.getElementById('rules');

  const setup = checked({ count: 2, pieces: 4, names: [] }, memory.read('ludo-setup'), {
    count: (n) => number(n, 2, MOST), pieces: (n) => number(n, 1, 4), names: (list) => listOf(list, (name) => !name || text(name)),
  });
  /** По скольку фишек: что выбрали, а если столько не бывает — обычное число. */
  const amount = () => (choices(setup.count).includes(setup.pieces) ? setup.pieces : usual(setup.count));
  let settled = 0; // когда всё улеглось
  let lost = false; // прошлая партия не открылась: сказать об этом
  let shown = ''; // чьи плитки на экране

  const seats = [];
  const table = createTable({ view, calm, root, places, tray: rink, seat: (i) => seats[i], onChange: render });

  /** Где катится кубик: между подсказкой и кнопкой, и ни на ту, ни на другую он заехать не должен. */
  function rink() {
    const { left, width, height } = tray.getBoundingClientRect(), { bottom: top } = hint.getBoundingClientRect();
    return { left, top, width, height: height && rollKey.getBoundingClientRect().top - 4 - top };
  }

  function places() {
    // Пока партии нет, места для броска на экране тоже нет.
    const { height: under } = rink(), { left, top, width, height } = field.getBoundingClientRect();
    return { field: { left, top, width, height }, unit: Math.min(under ? under / 2.5 : 60, width / 6.4, 66), tilt: 64, far: 30, keys: under ? rollKey.getBoundingClientRect() : null };
  }

  const playerName = (i) => t('Игрок {n}', { n: i + 1 });
  /** Как встанут фишки, если начать сейчас: поле показывает это ещё до игры. */
  const preview = () => newGame(Array.from({ length: setup.count }, (_, i) => setup.names[i] || playerName(i)), amount());

  // ---------- Плитки игроков ----------

  /** Плитки стоят у своих углов: половина сверху, половина снизу. */
  function seatPlayers(players) {
    const next = players.map(({ corner }) => corner).join() + lang.id;
    if (next === shown) return;
    shown = next;
    seats.length = 0;
    const { arms, colors, lean } = fieldFor(players.length);
    const low = (corner) => lean[corner] > 91 && lean[corner] < 271, across = (corner) => Math.sin((lean[corner] * Math.PI) / 180);
    [above, below].forEach((row) => {
      row.textContent = '';
      row.classList.toggle('many', arms > 4);
    });
    players.map((one, i) => i).sort((a, b) => across(players[a].corner) - across(players[b].corner)).forEach((i) => {
      const { corner } = players[i], seat = document.createElement('div');
      seat.className = `seat tile ${colors[corner]} at-${across(corner) > 0 ? 'right' : 'left'}`;
      seat.innerHTML = `<input class="name" maxlength="10" autocomplete="off" autocorrect="off" spellcheck="false"
        enterkeyhint="done" aria-label="${t('Имя игрока {n}', { n: i + 1 })}" placeholder="${playerName(i)}"><span class="pegs"></span>${CROWN}`;
      const input = seat.children[0];
      input.value = setup.names[i] || '';
      input.addEventListener('input', () => {
        setup.names[i] = input.value.trim();
        memory.write('ludo-setup', setup);
      });
      input.addEventListener('keydown', (event) => event.key === 'Enter' && input.blur());
      input.addEventListener('blur', () => scrollTo(0, 0));
      seats[i] = seat;
      (low(corner) ? below : above).append(seat);
    });
  }

  // ---------- Надписи и кнопки ----------

  function render() {
    const { game, last, locked } = table;
    memory.write('ludo', game && game.phase !== 'over' ? stamp({ game, last }, SAVE) : null);
    root.classList.toggle('setup', !game);
    sound.music(Boolean(game));
    const players = game ? game.players : preview().players;
    seatPlayers(players);
    if (!locked) settled = performance.now();
    if (!game) {
      renderSetup();
      return;
    }

    const { turn, phase } = table;
    const over = phase === 'over', best = winner(game);
    players.forEach((player, i) => {
      const [name, dots] = seats[i].children;
      name.value = player.name;
      name.readOnly = true;
      name.tabIndex = -1;
      seats[i].classList.toggle('turn', over ? i === best : i === turn);
      seats[i].classList.toggle('won', over && i === best);
      if (over && i !== best) dots.textContent = t('{n}-е место', { n: rank(game, i) });
      else dots.innerHTML = pegs(housed(game, i), player.pieces.length);
    });
    headline.textContent = over ? t('Победа!') : players[turn].name;
    bar.classList.toggle('hot', over);
    root.dataset.scene = phase;

    fillKey(extraKey, over ? t('Сменить игроков') : '', '', !locked);
    if (over) {
      hint.textContent = `${t('Победа!')} ${players[best].name}`;
      fillKey(rollKey, t('Ещё раз'), '', !locked);
      return;
    }
    hint.textContent = {
      ready: chancePhrase(game) || t('Нажми, чтобы бросить'),
      choose: locked ? '' : t('Выбери фишку'),
      stuck: t('Ходить нечем'),
    }[phase] || '';
    fillKey(rollKey, t('Бросить'), '', phase === 'ready' && !locked);
  }

  function renderSetup() {
    headline.textContent = t('Лудо');
    bar.classList.remove('hot');
    root.dataset.scene = 'setup';
    seats.forEach((seat, i) => {
      seat.classList.remove('turn', 'won');
      seat.children[0].value = setup.names[i] || '';
      seat.children[0].readOnly = false;
      seat.children[0].tabIndex = 0;
      seat.children[1].innerHTML = '';
    });
    const row = (name, title, chosen, list) => `
      <p id="ask-${name}">${title}</p>
      <div class="choice of-${list.length}" role="group" aria-labelledby="ask-${name}">
        ${list.map((n) => `<button class="key" data-${name}="${n}" aria-pressed="${n === chosen}"><b>${n}</b></button>`).join('')}
      </div>`;
    ask.innerHTML = row('count', t('Сколько вас?'), setup.count, Array.from({ length: MOST - 1 }, (_, i) => i + 2)) + row('pieces', t('Фишек у каждого'), amount(), choices(setup.count));
    tally.textContent = lost ? t('Прошлая партия не открылась') : t('Партия — примерно {time}', { time: timePhrase(setup.count, amount()) });
    fillKey(rollKey, t('Начать'), '', !table.locked);
    fillKey(extraKey, '');
  }

  ask.addEventListener('click', (event) => {
    const button = event.target.closest('[data-count], [data-pieces]');
    if (!button || table.locked) return;
    const { count, pieces } = button.dataset, name = count ? 'count' : 'pieces';
    setup[name] = Number(count || pieces);
    lost = false;
    memory.write('ludo-setup', setup);
    render();
    table.example(preview().players);
    ask.querySelector(`[data-${name}][aria-pressed="true"]`).focus({ preventScroll: true });
  });

  function rollDie(event) {
    if (performance.now() - settled < GRACE) return;
    table.roll(event);
  }

  rollKey.addEventListener('click', () => {
    const { game, locked } = table;
    if (locked) return;
    if (document.activeElement) document.activeElement.blur();
    if (!game) table.begin(preview().players.map(({ name }) => name), amount(), 0);
    else if (game.phase === 'over') table.begin(game.players.map(({ name }) => name), game.players[0].pieces.length, (game.first + 1) % game.players.length);
    else table.roll();
  });
  extraKey.addEventListener('click', () => table.game && table.game.phase === 'over' && !table.locked && table.reset(preview().players));

  // Бросить можно касанием кубика и места вокруг него, а выбрать фишку — касанием её самой.
  call.addEventListener('pointerdown', (event) => event.isPrimary && !event.button && rollDie({ x: event.clientX, y: event.clientY }));
  call.addEventListener('click', (event) => event.detail === 0 && table.roll());
  field.children[0].addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button || !table.offered.length) return;
    const piece = table.board.pick(event.clientX, event.clientY);
    if (piece < 0) return;
    sound.key();
    table.choose(piece);
  });

  // ---------- Правила ----------

  function openRules() {
    const { game, locked } = table;
    const running = game && game.phase !== 'over' && !locked;
    sheet.innerHTML = `${rulebook()}
      <div class="actions">
        ${running ? `<button class="key" data-act="ask"><b>${t('Новая партия')}</b></button>` : ''}
        <button class="key white" data-act="close" autofocus><b>${t('Понятно')}</b></button>
      </div>`;
    sheet.onclick = (event) => {
      const button = event.target.closest('[data-act]');
      const act = button && button.dataset.act;
      if (act === 'ask') {
        // Партия пропадёт насовсем, поэтому переспрашиваем.
        button.dataset.act = 'quit';
        button.children[0].textContent = t('Точно закончить?');
        return;
      }
      if (event.target === sheet || act) sheet.close();
      if (act === 'quit') table.reset(preview().players);
    };
    sheet.showModal();
    sheet.scrollTop = 0;
  }

  bar.addEventListener('click', (event) => {
    const button = event.target.closest('[data-act]');
    if (!button) return;
    if (button.dataset.act === 'settings') settings.open();
    else openRules();
  });

  // ---------- Вход и выход ----------

  lang.watch(() => {
    translate(root);
    if (!root.hidden) render();
  });

  return {
    layout: table.relayout,

    /** from — большой кубик с главного экрана и камера, под которой он стоял. */
    enter(from) {
      root.hidden = false;
      requestAnimationFrame(() => root.classList.remove('away'));
      const saved = restore(memory.read('ludo'), SAVE);
      lost = !saved && memory.has('ludo');
      return memory.trial('ludo', table.open(saved, from, preview().players));
    },

    /** Кубик возвращается на главный экран. home — его камера. */
    async leave(home) {
      if (sheet.open) sheet.close();
      root.classList.add('away');
      const q = await table.close(home);
      root.hidden = true;
      return { q, aim: home };
    },
  };
}
