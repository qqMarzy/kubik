// «Магнат» на одном телефоне: выбор игроков, кнопки под городом, стройка и обмены. Сам город и ход партии — в table.js.

import { FIGURES } from '../dice/shapes.js';
import { fillKey } from '../farkle/words.js';
import { HUES } from '../marathon/hues.js';
import { format, lang, t, translate } from '../lang.js';
import { checked, listOf, memory, number, restore, stamp, text } from '../memory.js';
import { squeeze } from '../motion.js';
import { settings } from '../settings.js';
import { sound } from '../sound/sound.js';
import { CELLS } from './city.js';
import { createDesk, dealCard } from './desk.js';
import * as rules from './game.js';
import { rulebook } from './rulebook.js';
import { createTable } from './table.js';
import { optionsOf, kinds } from './words.js';

const GRACE = 350; // мс после того, как кубики легли, когда касание ещё не бросает: вдруг палец просто торопится
const LEAST = 2, MOST = 8;

export function createTycoon({ view, calm }) {
  const root = document.getElementById('tycoon');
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
    <div class="ground"></div>
    <footer class="panel">
      <div class="actions">
        <button class="key white"><b></b><span></span></button>
        <button class="key citron"><b></b><span></span></button>
        <button class="key"><b></b><span></span></button>
      </div>
    </footer>
    <section class="office" hidden>
      <div class="tabs"></div>
      <div class="yard"></div>
      <button class="key white parting"><b data-t>Готово</b></button>
    </section>`;
  translate(root);
  const [bar, ground, panel, office] = root.children, headline = bar.children[1];
  const [firstKey, moreKey, extraKey] = panel.querySelectorAll('.key');
  const [tabs, yard, back] = office.children;
  const sheet = document.getElementById('rules');

  const setup = checked({ count: 4, kind: 2, names: [], shapes: FIGURES.slice() }, memory.read('tycoon-setup'), {
    count: (n) => number(n, LEAST, MOST), kind: (n) => number(n, 1, 3), names: (list) => listOf(list, (name) => !name || text(name)),
    shapes: (list) => listOf(list, (one) => FIGURES.includes(one), MOST),
  });
  const store = () => memory.write('tycoon-setup', setup);
  let settled = 0; // когда всё улеглось
  let lost = false; // прошлая партия не открылась: сказать об этом
  let who = 0; // чьи дела открыты

  const table = createTable({ view, calm, root, places, onChange: render });
  root.append(office);
  const { rich, paper, felt } = table;
  const desk = createDesk({
    root: yard,
    onDeal: (on) => office.classList.toggle('dealing', on),
    send(what) {
      if (what.do === 'propose') {
        const id = table.propose({ from: who, to: what.to, give: what.give, take: what.take, sum: what.sum });
        if (id) ask(id);
      } else table.manage(who, what.do, what.cell);
      if (!office.hidden) desk.render(table.game, who);
    },
  });

  const playerName = (i) => t('Игрок {n}', { n: i + 1 });

  function places() {
    const { left, top, width, height } = ground.getBoundingClientRect(), wide = width > height;
    return { field: { left: left + 4, top: top + 2, width: width - 8, height: height - 4 }, unit: Math.min(width / 7, height / 9, 62), tilt: 72, far: 60, tall: !wide };
  }

  // ---------- Надписи и кнопки ----------

  function render() {
    const { game, locked } = table;
    memory.write('tycoon', game && game.phase !== 'over' ? stamp({ game, shapes: table.shapes }, rules.SAVE) : null);
    root.classList.toggle('setup', !game);
    sound.music(Boolean(game));
    if (!locked) settled = performance.now();
    if (!game) {
      renderSetup();
      return;
    }
    const { phase, turn, debt } = game, man = game.players[debt ? debt.from : turn], over = phase === 'over';
    root.dataset.scene = phase;
    headline.textContent = over ? t('Победа!') : game.laps ? t('Круг {n} из {all}', { n: Math.min(game.lap, game.laps), all: game.laps }) : t('Круг {n}', { n: game.lap });
    bar.classList.toggle('hot', over);
    const deals = over ? '' : t('Дела');
    if (over) {
      fillKey(firstKey, t('Ещё раз'), '', !locked);
      fillKey(moreKey, t('Сменить игроков'), '', !locked);
      fillKey(extraKey, '');
    } else if (phase === 'offer') {
      const { price } = CELLS[man.at];
      fillKey(firstKey, t('Купить'), `−${format(price)}`, !locked && man.cash >= price);
      fillKey(moreKey, t('На торги'), '', !locked);
      fillKey(extraKey, deals);
    } else if (phase === 'debt') {
      const enough = man.cash >= debt.sum, able = man.cash + rules.reserve(game, debt.from) >= debt.sum;
      fillKey(firstKey, enough ? t('Заплатить') : able ? t('Собрать') : t('Сдаться'), enough || able ? `−${format(debt.sum)}` : '', !locked);
      fillKey(moreKey, deals);
      fillKey(extraKey, '');
    } else if (phase === 'lot') {
      fillKey(firstKey, '');
      fillKey(moreKey, deals);
      fillKey(extraKey, '');
      renderBids();
    } else {
      fillKey(firstKey, t('Бросить'), '', phase === 'ready' && !locked);
      if (phase === 'ready' && man.stuck && !locked) fillKey(moreKey, man.keys ? t('Свой ключ') : t('Мастер'), man.keys ? '' : `−${rules.FEE}`, man.keys > 0 || man.cash >= rules.FEE);
      else fillKey(moreKey, deals);
      fillKey(extraKey, phase === 'ready' && man.stuck && !locked ? deals : '');
    }
    if (!office.hidden) openOffice(who);
  }

  /** Торги на общем телефоне: у каждого своя кнопка, и жмут все сразу. */
  function renderBids() {
    const { game } = table, box = paper.querySelector('.bids');
    if (!box || !game.lot) return;
    const next = rules.raiseOf(game.lot.price), list = rules.alive(game);
    if (box.children.length !== list.length) {
      box.className = `bids of-${list.length}`;
      box.innerHTML = list.map((i) => `<button class="key hue hue-${HUES[i]}" data-bid="${i}"><b class="name"></b><span></span></button>`).join('');
      list.forEach((i, k) => {
        const name = box.children[k].children[0];
        name.textContent = game.players[i].name;
        squeeze(name);
      });
    }
    list.forEach((i, k) => {
      const key = box.children[k];
      key.children[1].textContent = format(next);
      key.dataset.sum = next;
      key.disabled = game.lot.who === i || game.players[i].cash < next;
    });
  }

  paper.addEventListener('pointerdown', (event) => {
    const button = event.target.closest('[data-bid]');
    if (button && !button.disabled) table.bid(Number(button.dataset.bid), Number(button.dataset.sum));
  });

  // ---------- Перед игрой ----------

  function renderSetup() {
    headline.textContent = t('Магнат');
    bar.classList.remove('hot');
    root.dataset.scene = 'setup';
    fillKey(firstKey, t('Начать'), '', !table.locked);
    fillKey(moreKey, '');
    fillKey(extraKey, '');
    if (rich.dataset.setup !== `${setup.count}${lang.id}`) {
      rich.dataset.setup = `${setup.count}${lang.id}`;
      rich.className = `rich of-${setup.count}`;
      rich.innerHTML = Array.from({ length: setup.count }, (_, i) => `<li class="magnate tile hue-${HUES[i]}"><input class="name" maxlength="10" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="done" aria-label="${t('Имя игрока {n}', { n: i + 1 })}" placeholder="${playerName(i)}"></li>`).join('');
      Array.from(rich.children).forEach((seat, i) => {
        const input = seat.children[0];
        input.value = setup.names[i] || '';
        input.addEventListener('input', () => {
          setup.names[i] = input.value.trim();
          store();
        });
        input.addEventListener('keydown', (event) => event.key === 'Enter' && input.blur());
        input.addEventListener('blur', () => scrollTo(0, 0));
      });
    }
    const list = kinds(setup.count);
    paper.className = 'leaf is-ask';
    paper.innerHTML = `
      ${lost ? `<p>${t('Прошлая партия не открылась')}</p>` : ''}
      <p>${t('Сколько вас?')}</p>
      <div class="counter"><button class="key" data-count="-1" aria-label="${t('Меньше')}"${setup.count <= LEAST ? ' disabled' : ''}><b>−</b></button><b>${setup.count}</b><button class="key" data-count="1" aria-label="${t('Больше')}"${setup.count >= MOST ? ' disabled' : ''}><b>+</b></button></div>
      <p>${t('Какая партия')}</p>
      <div class="kinds">${list.map(({ name, time }, k) => `<button class="key" data-kind="${k + 1}" aria-pressed="${setup.kind === k + 1}"><b>${name}</b><span>${time}</span></button>`).join('')}</div>`;
  }

  paper.addEventListener('click', (event) => {
    const button = event.target.closest('[data-count], [data-kind]');
    if (!button || table.locked || table.game) return;
    const { count, kind } = button.dataset;
    if (count) setup.count = Math.max(LEAST, Math.min(MOST, setup.count + Number(count)));
    else setup.kind = Number(kind);
    lost = false;
    store();
    render();
    if (count) table.example(setup.count, setup.shapes);
  });

  // ---------- Кнопки ----------

  function begin(names, first) {
    const { laps, deal } = optionsOf(names.length, setup.kind);
    table.begin(names, { laps, deal, first }, setup.shapes);
  }

  function throwDice(point) {
    if (performance.now() - settled < GRACE) return;
    table.roll(point);
  }

  firstKey.addEventListener('click', () => {
    const { game, locked } = table;
    if (locked) return;
    if (document.activeElement) document.activeElement.blur();
    if (!game) begin(Array.from({ length: setup.count }, (_, i) => setup.names[i] || playerName(i)), Math.floor(Math.random() * setup.count));
    else if (game.phase === 'over') begin(game.players.map(({ name }) => name), (game.first + 1) % game.players.length);
    else if (game.phase === 'ready') table.roll();
    else if (game.phase === 'offer') table.buy();
    else if (game.phase === 'debt') {
      const { from, sum } = game.debt;
      if (game.players[from].cash + rules.reserve(game, from) < sum) table.quit();
      else table.settle(true);
    }
  });
  moreKey.addEventListener('click', () => {
    const { game, locked } = table;
    if (game && game.phase === 'over') {
      if (!locked) table.reset(setup.count);
    } else if (game && game.phase === 'offer') table.decline();
    else if (game && game.phase === 'ready' && game.players[game.turn].stuck && !locked) table.unlock(game.players[game.turn].keys > 0);
    else if (game) openOffice(game.phase === 'debt' ? game.debt.from : game.turn, true);
  });
  extraKey.addEventListener('click', () => table.game && openOffice(table.game.turn, true));

  // Бросить можно касанием кубиков и места вокруг них, а карточка любого места открывается касанием клетки.
  felt.children[0].addEventListener('pointerdown', (event) => event.isPrimary && !event.button && table.game && table.game.phase === 'ready' && throwDice({ x: event.clientX, y: event.clientY }));
  ground.addEventListener('click', (event) => {
    const { game } = table, cell = table.board.pick(event.clientX, event.clientY);
    if (!game || game.phase === 'over' || cell < 0 || !CELLS[cell].price) return;
    sound.key();
    openOffice(game.own[cell] >= 0 && !game.players[game.own[cell]].out && game.phase !== 'debt' ? game.turn : game.phase === 'debt' ? game.debt.from : game.turn, true);
    desk.pick(cell);
  });

  // ---------- Дела: стройка, залог и обмен ----------

  function openOffice(i, fresh) {
    const { game } = table;
    if (fresh) {
      desk.close();
      who = i;
      showOffice(true);
      sound.whoosh(0.05);
    }
    if (game.players[who].out || game.phase === 'over') {
      showOffice(false);
      return;
    }
    const list = rules.alive(game), key = `${list.join()}:${who}:${game.players.map(({ cash, name }) => cash + name).join()}`;
    if (tabs.dataset.key !== key) {
      tabs.dataset.key = key;
      tabs.className = `tabs of-${list.length}`;
      tabs.innerHTML = list.map((k) => `<button class="key hue hue-${HUES[k]}" data-who="${k}" aria-pressed="${k === who}"><b class="name"></b><span>${format(game.players[k].cash)}</span></button>`).join('');
      list.forEach((k, n) => {
        const name = tabs.children[n].children[0];
        name.textContent = game.players[k].name;
        squeeze(name);
      });
    }
    desk.render(game, who);
  }

  tabs.addEventListener('click', (event) => {
    const button = event.target.closest('[data-who]');
    if (!button) return;
    who = Number(button.dataset.who);
    desk.close();
    openOffice(who);
  });
  back.addEventListener('click', () => {
    desk.close();
    showOffice(false);
  });

  /** Пока открыты дела, кубиков не видно: холст с ними лежит поверх всего. */
  function showOffice(on) {
    office.hidden = !on;
    if (!on) office.classList.remove('dealing');
    document.body.classList.toggle('covered', on);
    table.covered = on;
  }

  /** Предложение на общем телефоне: телефон передают тому, кому предлагают. */
  function ask(id) {
    const { game } = table, deal = game.deals.find((one) => one.id === id);
    if (!deal) return;
    sheet.innerHTML = `<h2>${t('Обмен')}</h2><p class="pass-to"></p>${dealCard(deal, deal.to)}<div class="actions"><button class="key" data-act="no"><b>${t('Нет')}</b></button><button class="key white" data-act="yes"><b>${t('Согласиться')}</b></button></div>`;
    sheet.classList.add('swap-sheet');
    sheet.querySelector('.pass-to').textContent = t('{other}, решай: предлагает {name}', { other: game.players[deal.to].name, name: game.players[deal.from].name });
    sheet.onclick = (event) => {
      const button = event.target.closest('[data-act]');
      if (!button) return;
      if (button.dataset.act === 'yes') table.accept(id);
      else table.refuse(id);
      sheet.close();
    };
    sheet.oncancel = () => table.refuse(id);
    sheet.onclose = () => {
      sheet.classList.remove('swap-sheet');
      sheet.oncancel = sheet.onclose = null;
      if (!office.hidden) openOffice(who);
    };
    sheet.showModal();
    sheet.scrollTop = 0;
  }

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
      if (act === 'quit') table.reset(setup.count);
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
    if (root.hidden) return;
    table.relabel();
    desk.relabel();
  });

  return {
    layout: table.relayout,

    /** from — большой кубик с главного экрана и камера, под которой он стоял. */
    enter(from) {
      const saved = restore(memory.read('tycoon'), rules.SAVE); // прочитать раньше, чем render() запишет, что партии нет
      lost = !saved && memory.has('tycoon');
      root.hidden = false;
      requestAnimationFrame(() => root.classList.remove('away'));
      if (!saved) render();
      return memory.trial('tycoon', table.open(saved, from, setup.count));
    },

    /** Кубик возвращается на главный экран. home — его камера. */
    async leave(home) {
      if (sheet.open) sheet.close();
      showOffice(false);
      root.classList.add('away');
      const q = await table.close(home);
      root.hidden = true;
      return { q, aim: home };
    },
  };
}
