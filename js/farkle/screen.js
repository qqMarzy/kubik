// Экран Фаркла. Правила и счёт — в game.js и rules.js, здесь только то, что видно:
// кто где сидит, куда летят кубики и что написано на кнопках.

import { HALF } from '../dice/physics.js';
import { createHandful } from '../dice/handful.js';
import { fairValue } from '../dice/throw.js';
import { match } from '../dice/toss.js';
import { DICE, canRoll, canTake, diceLeft, endTurn, leaders, newGame, pickScore, pot, roll, toggle, usefulDice } from './game.js';
import { rulebook } from './rulebook.js';

const ALL = Array.from({ length: DICE }, (_, i) => i);
const FAR = 20; // камера дальше, чем на главном экране: стол большой, а кубики маленькие
const KEPT = 0.68; // отложенные кубики мельче…
const KEPT_MAX = 42; // …и не шире стольких пикселей: ряд под столом узкий
const GOALS = [5000, 10000];

const $ = (id) => document.getElementById(id);
const format = (n) => n.toLocaleString('ru-RU');
const random = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const center = (rect) => ({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });

const dicePhrase = (n) => `${n} ${n === 1 ? 'кубик' : n < 5 ? 'кубика' : 'кубиков'}`;

// Память телефона: незаконченная партия и имена. Без неё игра тоже работает.
const memory = {
  read(key) {
    try {
      return JSON.parse(localStorage.getItem(key));
    } catch {
      return null;
    }
  },
  write(key, data) {
    try {
      if (data !== null) localStorage.setItem(key, JSON.stringify(data));
      else localStorage.removeItem(key);
    } catch {
      // Память закрыта (например, в частном окне) — просто не запомним.
    }
  },
};

export function createFarkle({ view, calm }) {
  const root = $('farkle');
  const ring = $('ring');
  const rows = [$('seats-top'), $('seats-bottom')];
  const middle = $('middle');
  const kept = $('kept');
  const tally = $('tally');
  const goalLine = $('goal');
  const rollKey = $('roll');
  const takeKey = $('take');
  const taps = $('taps');
  const stamp = $('stamp');
  const sheet = $('rules');
  const spoken = $('spoken');

  const hand = createHandful(view, DICE, { calm });
  const setup = { count: 2, goal: 10000, names: [], ...memory.read('farkle-setup') };

  let game = null; // null — выбираем, сколько игроков
  let news = []; // чем закончился прошлый ход
  let held = []; // какие кубики отложены
  let thrown = []; // какие кубики лежат после броска, в том же порядке, что game.roll
  let locked = true; // кубики летят, кнопки ждут
  let stale = false; // экран изменился, пока кубики летели: их нужно переставить
  let life = 0; // меняется при уходе с экрана: старые анимации больше ничего не трогают
  let skip = null; // касание во время «Фаркл!» пропускает паузу
  let aim = { x: 0, y: 0, unit: 60, far: FAR };
  let room = { x0: -3, x1: 3, z0: -3, z1: 3 };
  let table = { left: 0, right: 0, top: 0, bottom: 0 };
  let laps = [];
  let hints = memory.read('farkle-hints') ?? 3; // сколько ещё раз подсказать про отметки

  // ---------- Игроки по кругу ----------

  const seats = () => [...rows[0].children, ...rows[1].children];
  const upper = (count) => Math.ceil(count / 2);

  function seatPlayers(count) {
    const make = (i) => {
      const seat = document.createElement('li');
      seat.className = 'seat tile';
      seat.innerHTML = `<input class="name" maxlength="10" autocomplete="off" autocorrect="off" spellcheck="false"
        enterkeyhint="done" aria-label="Имя игрока ${i + 1}" placeholder="Игрок ${i + 1}">
        <span class="points"><b>0</b><i></i></span>`;
      const input = seat.firstElementChild;
      input.value = setup.names[i] ?? '';
      input.addEventListener('input', () => {
        setup.names[i] = input.value.trim();
        memory.write('farkle-setup', setup);
      });
      input.addEventListener('keydown', (event) => event.key === 'Enter' && input.blur());
      input.addEventListener('blur', () => scrollTo(0, 0));
      return seat;
    };
    const list = Array.from({ length: count }, (_, i) => make(i));
    rows[0].replaceChildren(...list.slice(0, upper(count)));
    rows[1].replaceChildren(...list.slice(upper(count)));
  }

  /** Линия через всех игроков со стрелками: в какую сторону идёт ход. */
  function drawTrack() {
    const box = ring.getBoundingClientRect();
    const mid = (row) => center(row.getBoundingClientRect()).y - box.top;
    const x0 = 11, x1 = box.width - 11, y0 = mid(rows[0]), y1 = mid(rows[1]), r = 28;
    const arc = (x, y) => `A${r} ${r} 0 0 1 ${x} ${y}`;
    const line = `M${x0 + r} ${y0}H${x1 - r}${arc(x1, y0 + r)}V${y1 - r}${arc(x1 - r, y1)}H${x0 + r}${arc(x0, y1 - r)}V${y0 + r}${arc(x0 + r, y0)}Z`;
    const [path, runner, arrows] = $('track').children;
    path.setAttribute('d', line);
    runner.setAttribute('d', line);
    const my = (y0 + y1) / 2;
    arrows.setAttribute('d', `M${x1 - 6} ${my - 4}l6 7 6-7M${x0 - 6} ${my + 4}l6-7 6 7`);

    // Где на этой линии сидит каждый игрок, в тысячных долях круга.
    const width = x1 - x0 - 2 * r, height = y1 - y0 - 2 * r, bend = (Math.PI * r) / 2;
    const total = 2 * (width + height) + 4 * bend;
    const top = upper(seats().length);
    laps = seats().map((seat, i) => {
      const x = center(seat.getBoundingClientRect()).x - box.left;
      const way = i < top ? x - x0 - r : width + 2 * bend + height + (x1 - r - x);
      return (((way / total) * 1000) + 1000) % 1000;
    });
  }

  /** Огонёк бежит по кругу от игрока a к игроку b. */
  function runLap(a, b) {
    const from = laps[a], to = laps[b] > laps[a] ? laps[b] : laps[b] + 1000;
    $('track').children[1].animate(
      [
        { strokeDashoffset: 23 - from, opacity: 0 },
        { opacity: 1, offset: 0.2 },
        { opacity: 1, offset: 0.8 },
        { strokeDashoffset: 23 - to, opacity: 0 },
      ],
      { duration: calm ? 1 : 750, easing: 'ease-in-out' },
    );
  }

  // ---------- Стол ----------

  function layout() {
    const box = ring.getBoundingClientRect();
    if (!box.width) return;
    const top = rows[0].getBoundingClientRect().bottom + 8;
    const bottom = rows[1].getBoundingClientRect().top - 6;
    table = { left: box.left + 18, right: box.right - 18, top, bottom };
    const wide = table.right - table.left, high = bottom - top;
    const unit = clamp(Math.min(wide / 6.2, high / 6.4), 26, 76);
    // На широком экране кнопки далеко от стола: отходим дальше, чтобы кубики у края не косило.
    const { width, height } = root.getBoundingClientRect();
    const far = Math.max(FAR, (Math.hypot(width, height) / unit) * 1.3);
    aim = { x: (table.left + table.right) / 2, y: (top + bottom) / 2 + unit * 0.2, unit, far };
    view.aim(aim);
    root.style.setProperty('--die-width', `${unit}px`);

    // Бортики: стол сужается вдаль, поэтому берём самое узкое место.
    const corners = [[table.left, top], [table.right, top], [table.left, bottom], [table.right, bottom]].map(([x, y]) => view.spotAt(x, y));
    room = {
      x0: Math.max(corners[0].x, corners[2].x),
      x1: Math.min(corners[1].x, corners[3].x),
      z0: corners[0].z + 0.5, // дальние кубики не закрывают плитки игроков
      z1: corners[2].z,
    };
    drawTrack();
  }

  /** Экран изменился: всё на новые места, без анимации. */
  function relayout() {
    if (root.hidden) return;
    layout();
    stale = hand.moving;
    if (stale) return;
    if (!game) place(slots(DICE), ALL, KEPT);
    else if (game.phase === 'ready' || game.phase === 'over') place(spotsAt(game.phase === 'over' ? leaders(game)[0] ?? 0 : game.turn), ALL, 1);
    else {
      place(slots(held.length), held, KEPT);
      for (const die of thrown) {
        const { x, z } = hand.look(die);
        hand.put(die, { x: clamp(x, room.x0 + 0.6, room.x1 - 0.6), z: clamp(z, room.z0 + 0.6, room.z1 - 0.6), q: hand.turn(die) });
      }
      placeTaps();
    }
    hand.redraw();
  }

  const place = (spots, which, size) => which.forEach((die, i) => hand.put(die, { ...spots[i], q: hand.turn(die), size: spots[i].size ?? size }));

  /** Шесть мест для кубиков перед игроком i: он бросает со своей стороны. */
  function spotsAt(i) {
    const seat = center(seats()[i].getBoundingClientRect());
    const { unit } = aim;
    const x = clamp(seat.x, table.left + unit * 1.85, table.right - unit * 1.85);
    const y = i < upper(seats().length) ? table.top + unit * 1.4 : table.bottom - unit * 1.5;
    const spot = view.spotAt(x, y, HALF);
    return ALL.map((k) => ({ x: spot.x + ((k % 3) - 1) * 1.17, z: spot.z + (Math.floor(k / 3) - 0.5) * 1.17 }));
  }

  /** Места в ряду под столом: для отложенных кубиков. */
  function slots(count) {
    if (kept.querySelectorAll('i').length !== count) {
      kept.innerHTML = '<i></i>'.repeat(count) + (game && count ? '<b></b>' : '');
    }
    if (kept.lastElementChild?.tagName === 'B') kept.lastElementChild.textContent = format(game.bank);
    return [...kept.querySelectorAll('i')].map((slot) => {
      const { x, y } = center(slot.getBoundingClientRect());
      const size = Math.min(KEPT, KEPT_MAX / aim.unit);
      const spot = view.spotAt(x, y, HALF * size);
      // Ближе к камере всё крупнее — делаем поправку, чтобы ряд был ровным.
      return { ...spot, size: (size * aim.unit) / view.toScreen(spot.x, HALF * size, spot.z).size };
    });
  }

  /** Все кубики перелетают на места spots, пути не пересекаются. */
  function gather(spots, { time = 0.52, height = 1.6, stagger = 0.04, tilt = 4 } = {}) {
    const order = match(ALL.map((i) => hand.look(i)), spots);
    return Promise.all(
      ALL.map((i) => hand.fly(i, { size: 1, ...spots[order[i]], angle: random(-tilt, tilt) }, { delay: i * stagger, time, height })),
    );
  }

  const shelve = (which, options) => {
    const spots = slots(held.length);
    return Promise.all(held.map((die, i) => {
      const fresh = which.includes(die);
      return hand.fly(die, { ...spots[i], angle: 0 }, { time: fresh ? 0.42 : 0.3, height: fresh ? 1.3 : 0.1, ...options });
    }));
  };

  function unmark() {
    for (const i of ALL) {
      hand.mark(i, false);
      hand.dim(i, false);
    }
  }

  /** Невидимые кнопки над кубиками, которые можно отметить. */
  function placeTaps() {
    if (!game || game.phase !== 'choose' || locked) {
      taps.replaceChildren();
      return;
    }
    const box = ring.getBoundingClientRect();
    const useful = usefulDice(game);
    taps.replaceChildren(...thrown.flatMap((die, i) => {
      if (!useful[i]) return [];
      const index = useful.slice(0, i).filter(Boolean).length;
      const { x, z } = hand.look(die);
      const spot = view.toScreen(x, 0.62, z);
      const size = Math.max(spot.size * 1.22, 44);
      const button = document.createElement('button');
      button.className = 'tap';
      button.style.cssText = `left:${spot.x - box.left}px;top:${spot.y - box.top}px;width:${size}px;height:${size}px`;
      button.setAttribute('aria-label', `Кубик ${game.roll[i]}`);
      button.setAttribute('aria-pressed', game.picked[i]);
      button.addEventListener('click', () => {
        toggle(game, i);
        if (hints) memory.write('farkle-hints', (hints = 0));
        save();
        render();
        taps.children[index].focus({ preventScroll: true }); // кнопки созданы заново, фокус остаётся на месте
      });
      return [button];
    }));
  }

  // ---------- Надписи ----------

  const nameOf = (i) => game.players[i].name;
  const say = (text) => (spoken.textContent = text);

  function key(button, title, small = '', on = true) {
    button.children[0].textContent = title;
    button.children[1].textContent = small;
    button.children[1].hidden = !small;
    button.disabled = !on;
    button.hidden = !title;
  }

  /** Строка над кнопками: текст, [выделенное] и { отдельная строка }. */
  function note(...parts) {
    tally.replaceChildren(...parts.map((part) => {
      if (typeof part === 'string') return part;
      const el = document.createElement(Array.isArray(part) ? 'b' : 'em');
      el.textContent = Array.isArray(part) ? part[0] : part.line;
      return el;
    }));
  }

  function render() {
    root.classList.toggle('setup', !game);
    if (!game) return renderSetup();

    const { phase, turn, last } = game;
    const over = phase === 'over';
    const best = leaders(game);
    const staked = phase === 'choose' && !locked ? pot(game) : game.bank;

    goalLine.textContent = last === null || over
      ? `до ${format(game.goal)}`
      : `Последний круг: надо больше ${format(game.players[best[0]].score)}`;
    goalLine.parentElement.classList.toggle('hot', last !== null && !over);

    seats().forEach((seat, i) => {
      const [name, points] = seat.children;
      seat.classList.toggle('turn', over ? best.includes(i) : i === turn);
      seat.classList.toggle('won', over && best.includes(i));
      seat.setAttribute('aria-current', !over && i === turn ? 'step' : 'false');
      name.value = nameOf(i);
      name.readOnly = true;
      name.tabIndex = -1;
      if (!points.dataset.counting) points.children[0].textContent = format(game.players[i].score);
      points.children[1].textContent = i === turn && staked && !over ? `+${format(staked)}` : '';
    });

    middle.classList.toggle('off', phase === 'choose' || phase === 'bust' || (locked && phase === 'ready'));
    placeTaps();

    if (over) return renderOver(best);

    if (phase === 'ready') {
      middle.replaceChildren(callToRoll());
      lean(turn);
      note(...news);
      key(rollKey, 'Бросить', '', !locked);
      key(takeKey, '');
      return;
    }

    const useful = phase === 'choose' ? usefulDice(game) : [];
    if (!locked) {
      thrown.forEach((die, i) => {
        hand.mark(die, game.picked[i]);
        hand.dim(die, !useful[i]);
      });
    }
    const left = diceLeft(game);
    const hot = phase === 'choose' && canRoll(game) && left === DICE;
    // Пока кубики летят, результат уже посчитан, но подсказывать его рано.
    if (locked) {
      note('');
      key(rollKey, 'Бросить ещё', '', false);
      key(takeKey, 'Забрать', '', false);
      return;
    }
    const parts = pickScore(game).parts.flatMap(({ name, points }, i) => [`${i ? ' + ' : ''}${name} `, [format(points)]]);
    if (hot) parts.push({ line: 'Сыграли все шесть: можно снова' });
    else if (hints > 0 && parts.length) parts.push({ line: 'Лишний кубик можно снять касанием' });
    note(...(parts.length ? parts : ['Отметь хотя бы один кубик']));
    key(rollKey, hot ? 'Бросить снова' : 'Бросить ещё', canRoll(game) ? dicePhrase(left) : '', canRoll(game));
    key(takeKey, 'Забрать', canTake(game) ? format(pot(game)) : '', canTake(game));
  }

  /** Надпись в середине отодвигается от кубиков, что лежат перед игроком i. */
  const lean = (i) => root.style.setProperty('--aside', `calc(var(--die-width) * ${i < upper(seats().length) ? 0.6 : -0.6})`);

  function callToRoll() {
    const box = document.createDocumentFragment();
    const title = document.createElement('h2');
    title.textContent = nameOf(game.turn);
    const hint = document.createElement('p');
    hint.textContent = 'Нажми, чтобы бросить';
    const call = document.createElement('button');
    call.className = 'call';
    call.setAttribute('aria-label', 'Бросить кубики');
    call.addEventListener('pointerdown', (event) => event.isPrimary && event.button === 0 && rollDice(event));
    call.addEventListener('click', (event) => event.detail === 0 && rollDice());
    box.append(title, hint, call);
    return box;
  }

  /** Кубики улеглись: можно нажимать. */
  function unlock() {
    locked = false;
    if (stale) relayout();
    render();
  }

  function renderOver(best) {
    const title = document.createElement('h2');
    title.textContent = best.length > 1 ? 'Ничья!' : 'Победа!';
    const who = document.createElement('p');
    who.textContent = `${best.map(nameOf).join(' и ')}: ${format(game.players[best[0]].score)}`;
    middle.replaceChildren(title, who);
    lean(best[0]);
    note('');
    key(rollKey, 'Ещё раз', '', !locked);
    key(takeKey, 'Новый состав', '', !locked);
  }

  function renderSetup() {
    goalLine.textContent = 'Фаркл';
    goalLine.parentElement.classList.remove('hot');
    taps.replaceChildren();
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
    key(rollKey, 'Начать', '', !locked);
    key(takeKey, '');
  }

  middle.addEventListener('click', (event) => {
    const button = event.target.closest('[data-count], [data-goal]');
    if (!button) return;
    if (button.dataset.count) {
      setup.count = Number(button.dataset.count);
      seatPlayers(setup.count);
      layout();
    } else setup.goal = Number(button.dataset.goal);
    memory.write('farkle-setup', setup);
    render();
    middle.querySelector(button.dataset.count ? '[data-count][aria-pressed="true"]' : '[data-goal][aria-pressed="true"]').focus({ preventScroll: true });
  });

  // ---------- Ход партии ----------

  const save = () => memory.write('farkle', game && game.phase !== 'over' ? { game, news } : null);

  /** Партия закончилась или её бросили: снова выбираем игроков. */
  function toSetup() {
    game = null;
    news = [];
    held = [];
    thrown = [];
    save();
    unmark();
    seatPlayers(setup.count);
    kept.innerHTML = '';
    render();
    layout();
    gather(slots(DICE), { height: 1, tilt: 0 });
    unlock();
  }

  async function begin(names, goal, first) {
    const me = life;
    game = newGame(names, goal, first);
    news = [];
    locked = true;
    held = [];
    thrown = [];
    kept.innerHTML = '';
    save();
    document.activeElement?.blur?.();
    render();
    layout();
    await gather(spotsAt(game.turn));
    if (me !== life) return;
    unlock();
    say(`Ходит ${nameOf(game.turn)}`);
  }

  async function rollDice(event) {
    if (locked || !game || !canRoll(game)) return;
    const me = life;
    const first = game.phase === 'ready';
    const count = diceLeft(game);
    const again = first || count === DICE;
    const picked = first ? [] : thrown.filter((_, i) => game.picked[i]);
    const flying = again ? ALL : thrown.filter((_, i) => !game.picked[i]);
    const values = Array.from({ length: count }, fairValue);

    locked = true;
    news = [];
    if (event) {
      const spot = view.spotAt(event.clientX, event.clientY);
      hand.ripple(spot.x, spot.z);
    }
    // Число уже известно и сохранено: перезагрузка страницы бросок не изменит.
    roll(game, values);
    save();
    unmark();
    held = again ? [] : [...held, ...picked];
    thrown = flying;
    render();
    if (!first && again) {
      kept.innerHTML = '';
      await gather(spotsAt(game.turn), { time: 0.4, stagger: 0.02 });
      if (me !== life) return;
    } else if (held.length) shelve(picked);
    await hand.toss(flying, values, room);
    if (me !== life) return;
    if (game.phase === 'bust') return bust();
    unlock();
    if (hints) memory.write('farkle-hints', --hints);
    say(`Выпало ${values.join(', ')}. ${pickScore(game).parts.map((p) => `${p.name} ${p.points}`).join(', ')}`);
  }

  async function takePoints() {
    if (locked || !game || !canTake(game)) return;
    const who = game.turn, points = pot(game), before = game.players[who].score;
    locked = true;
    flyPoints(points, who, before);
    endTurn(game);
    news = [`${nameOf(who)}: `, [`+${format(points)}`]];
    save();
    await passTurn(who);
  }

  async function bust() {
    const me = life, who = game.turn, lost = game.bank;
    thrown.forEach((die) => hand.dim(die, true));
    say(`Фаркл. ${lost ? `Сгорело ${lost}` : 'Нет кубиков с очками'}`);
    showStamp('Фаркл!', lost ? `сгорело ${format(lost)}` : 'ни одного кубика с очками');
    await new Promise((done) => {
      skip = done;
      setTimeout(done, 1700);
    });
    skip = null;
    if (me !== life) return;
    stamp.hidden = true;
    endTurn(game);
    news = [`${nameOf(who)}: `, ['фаркл']];
    save();
    await passTurn(who);
  }

  /** Ход уходит дальше по кругу, и кубики вместе с ним. */
  async function passTurn(who) {
    const me = life;
    unmark();
    held = [];
    thrown = [];
    kept.innerHTML = '';
    const over = game.phase === 'over';
    render();
    const next = over ? leaders(game)[0] ?? 0 : game.turn;
    runLap(who, next);
    await gather(spotsAt(next), { time: 0.6, height: 2 });
    if (me !== life) return;
    unlock();
    say(over ? middle.textContent : `Ходит ${nameOf(game.turn)}`);
    if (over && !calm) cheer(spotsAt(next));
  }

  /** Победа: кубики перед победителем дважды подпрыгивают волной. */
  async function cheer(spots) {
    const me = life, order = match(ALL.map((i) => hand.look(i)), spots);
    for (let lap = 0; lap < 2; lap++) {
      if (me !== life || game?.phase !== 'over' || locked) return;
      await Promise.all(ALL.map((i) => hand.fly(i, spots[order[i]], { delay: order[i] * 0.07, time: 0.5, height: 2.2, twirl: 1 })));
    }
  }

  function showStamp(title, small) {
    const [b, span] = stamp.children;
    b.textContent = title;
    span.textContent = small;
    stamp.style.left = `${(table.left + table.right) / 2}px`;
    stamp.style.top = `${(table.top + table.bottom) / 2}px`;
    stamp.hidden = false;
    b.animate(
      [{ transform: 'scale(1.9) rotate(-5deg)', opacity: 0 }, { transform: 'scale(0.94) rotate(-5deg)', opacity: 1, offset: 0.6 }, { transform: 'scale(1) rotate(-5deg)' }],
      { duration: calm ? 1 : 300, easing: 'ease-out', fill: 'forwards' },
    );
  }

  /** Очки летят с кнопки на плитку игрока, и счёт на ней подрастает. */
  function flyPoints(points, who, before) {
    const from = center(takeKey.getBoundingClientRect());
    const line = seats()[who].children[1];
    const to = center(line.getBoundingClientRect());
    const gain = document.createElement('div');
    gain.className = 'gain';
    gain.textContent = `+${format(points)}`;
    document.body.append(gain);
    line.dataset.counting = 1;
    const path = (x, y, scale) => `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${scale})`;
    const flight = gain.animate(
      [
        { transform: path(from.x, from.y - 10, 0.9), opacity: 0 },
        { transform: path(from.x, from.y - 46, 1.15), opacity: 1, offset: 0.25 },
        { transform: path(to.x, to.y, 0.8), opacity: 1 },
      ],
      { duration: calm ? 1 : 560, easing: 'cubic-bezier(0.5, 0, 0.4, 1)', fill: 'forwards' },
    );
    flight.finished.catch(() => {}).then(() => {
      gain.remove();
      const start = performance.now();
      (function step(now) {
        const k = calm ? 1 : clamp((now - start) / 420, 0, 1);
        line.children[0].textContent = format(Math.round((before + points * k) / 50) * 50);
        if (k < 1) return requestAnimationFrame(step);
        line.children[0].textContent = format(before + points);
        delete line.dataset.counting;
      })(start);
    });
  }

  rollKey.addEventListener('click', () => {
    if (locked) return;
    if (!game) begin(Array.from({ length: setup.count }, (_, i) => setup.names[i] || `Игрок ${i + 1}`), setup.goal, 0);
    else if (game.phase === 'over') begin(game.players.map((p) => p.name), game.goal, (game.first + 1) % game.players.length);
    else rollDice();
  });

  takeKey.addEventListener('click', () => {
    if (locked) return;
    if (game?.phase === 'over') toSetup();
    else takePoints();
  });

  root.addEventListener('pointerdown', () => skip?.());

  // ---------- Правила ----------

  $('rules-open').addEventListener('click', () => {
    const running = game && game.phase !== 'over' && !locked;
    sheet.innerHTML = `${rulebook(game?.goal ?? setup.goal)}
      <div class="actions">
        ${running ? '<button class="key" data-act="ask"><b>Новая партия</b></button>' : ''}
        <button class="key white" data-act="close" autofocus><b>Понятно</b></button>
      </div>`;
    sheet.showModal();
    sheet.scrollTop = 0;
  });
  sheet.addEventListener('click', (event) => {
    const button = event.target.closest('[data-act]');
    const act = button?.dataset.act;
    if (act === 'ask') {
      // Счёт пропадёт насовсем, поэтому переспрашиваем.
      button.dataset.act = 'quit';
      button.children[0].textContent = 'Точно закончить?';
      return;
    }
    if (event.target === sheet || act) sheet.close();
    if (act === 'quit') toSetup();
  });

  // ---------- Вход и выход ----------

  /** Разложить кубики сохранённой партии. */
  function restore() {
    const { phase } = game;
    if (phase === 'ready') return spotsAt(game.turn);
    held = ALL.slice(0, game.kept.length);
    thrown = ALL.slice(held.length);
    const spots = slots(held.length);
    const span = Math.min(room.x1 - room.x0, 5.4) / 3;
    const cz = (room.z0 + room.z1) / 2;
    thrown.forEach((_, i) => spots.push({
      x: ((i % 3) - 1) * span + random(-0.15, 0.15),
      z: cz + (Math.floor(i / 3) - (thrown.length > 3 ? 0.5 : 0)) * 1.9 + random(-0.2, 0.2),
    }));
    return spots;
  }

  return {
    layout: relayout,

    /** from — большой кубик с главного экрана и камера, под которой он стоял. */
    async enter(from) {
      const me = ++life;
      root.hidden = false;
      requestAnimationFrame(() => root.classList.remove('away'));

      const saved = memory.read('farkle');
      game = saved?.game ?? null;
      news = saved?.news ?? [];
      locked = true;
      held = [];
      thrown = [];
      kept.innerHTML = '';
      seatPlayers(game?.players.length ?? setup.count);
      render();
      layout();

      const spots = game ? restore() : slots(DICE);
      render();
      unmark();
      // Большой кубик уезжает вниз и становится одним из шести, остальные влетают сверху.
      const far = view.spotAt(aim.x, -90).z - 2;
      const values = game && game.phase !== 'ready' ? [...game.kept, ...game.roll] : ALL.map(fairValue);
      ALL.forEach((i) => hand.put(i, { x: spots[i].x * 1.5, z: far - (i % 3), value: values[i], angle: random(-40, 40) }));
      const guest = from?.q && !(game && game.phase !== 'ready');
      if (guest) hand.put(0, { x: 0, z: 0, q: from.q });
      hand.show(true);
      if (from) hand.zoom(from.aim, aim, 0.75);
      await Promise.all(ALL.map((i) => hand.fly(
        i,
        { size: game && i < held.length ? KEPT : 1, ...spots[i], angle: game && !held.includes(i) && thrown.length ? random(-30, 30) : 0 },
        { delay: guest && !i ? 0 : 0.1 + i * 0.06, time: 0.6, height: guest && !i ? 0.6 : 1.4 },
      )));
      if (me !== life) return;
      if (game?.phase === 'bust') return bust();
      unlock();
    },

    /** Кубики разлетаются, один возвращается на главный экран. home — его камера. */
    async leave(home) {
      life++;
      skip?.();
      stamp.hidden = true;
      if (sheet.open) sheet.close();
      taps.replaceChildren();
      unmark();
      root.classList.add('away');
      const far = view.spotAt(aim.x, -90).z - 3;
      hand.zoom(aim, home, 0.6);
      await Promise.all(ALL.map((i) => (i
        ? hand.fly(i, { x: hand.look(i).x * 2.4, z: far - 3 }, { time: 0.5, height: 1.5 })
        : hand.fly(0, { x: 0, z: 0, angle: random(-16, 16) }, { time: 0.6, height: 0.7 }))));
      hand.show(false);
      root.hidden = true;
      return hand.turn(0);
    },
  };
}
