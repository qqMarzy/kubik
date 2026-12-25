// Фаркл на телефоне-джойстике. Стол на телевизоре, а здесь — то, что в руках у
// игрока: в свой ход кубики прилетают в телефон, смахиваешь их вверх — и они летят
// на стол. Потом возвращаются: те, что с очками, ложатся в ряд внизу, а остальные ждут
// под пальцем, чтобы полететь снова.

import { HALF } from '../dice/physics.js';
import { createHandful } from '../dice/handful.js';
import { match } from '../dice/toss.js';
import { DICE, diceLeft, leaders, pickScore, pot } from './game.js';
import { dicePhrase, fillKey, fillNote, format, goalPhrase, sumUp } from './words.js';
import { memory } from '../memory.js';
import { sound } from '../sound/sound.js';

const ALL = Array.from({ length: DICE }, (_, i) => i);
const SPECK = 0.01; // такой мелкий кубик на холсте не рисуется: его здесь нет
const PATIENCE = 2500; // столько ждём, что телевизор ответит на нажатие, потом показываем, как у него
const LOOK = 650; // мс, чтобы увидеть, что выпало, прежде чем кубики с очками уедут вниз
const GRACE = 450; // мс после прилёта, когда касание кубиков ещё не бросает: вдруг палец просто торопится

const pause = (ms) => new Promise((done) => setTimeout(done, ms));

const random = (a, b) => a + Math.random() * (b - a);
const center = (rect) => ({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });

/**
 * root — место на экране; act(нажатие) — отправить телевизору;
 * headline(текст, важно) — строка наверху экрана.
 */
export function createFarklePad({ view, calm, root, act, headline }) {
  root.innerHTML = `
    <div class="seat tile me"><b class="name"></b><span class="points"><b></b><i></i></span></div>
    <div class="tray"><button class="call" aria-label="Бросить кубики" hidden></button></div>
    <div class="words"><h2></h2><p></p></div>
    <ol class="queue"></ol>
    <footer class="panel">
      <div class="info">
        <div class="kept"></div>
        <p class="tally"></p>
      </div>
      <div class="actions">
        <button class="key white"><b></b><span></span></button>
        <button class="key citron take"><b></b><span></span></button>
      </div>
    </footer>`;
  const [mine, tray, words, queue, panel] = root.children;
  const $ = (selector) => root.querySelector(selector);
  const call = $('.call'), kept = $('.kept'), tally = $('.tally');
  const [rollKey, takeKey] = panel.querySelectorAll('.key');
  const hand = createHandful(view, DICE, { calm });
  const taught = memory.read('farkle-again');
  let hints = taught === null ? 3 : taught; // сколько ещё раз подсказать про касание кубиков

  let now = null; // последнее от телевизора: { play, me, host, people, waiting }
  let game = null; // положение на столе
  let scene = ''; // 'wait', 'hand', 'air', 'tray', 'took', 'bust' или 'over'
  let sent = null; // нажатие, на которое ещё нет ответа: { step, time }
  let held = []; // какие кубики отложены
  let thrown = []; // какие полетят, если бросить ещё
  let flight = 0; // меняется с каждой новой сценой: старые анимации дальше не идут
  let landing = false; // кубики ещё летят в телефон
  let settled = 0; // когда они легли
  let shownStep = 0;
  let aim = null;

  // ---------- Где лежат кубики ----------

  function layout() {
    const box = tray.getBoundingClientRect();
    if (!box.width) return;
    const unit = Math.min(box.width / 4.4, box.height / 3.1, 108);
    aim = { x: box.left + box.width / 2, y: box.top + box.height / 2 + unit * 0.12, unit, far: 20 };
    view.aim(aim);
    root.style.setProperty('--die-width', `${unit}px`);
  }

  /** n кубиков ровными рядами посреди телефона, самое большее по три. */
  function rows(n) {
    const lines = n > 3 ? [Math.ceil(n / 2), Math.floor(n / 2)] : [n];
    const out = [];
    lines.forEach((count, r) => {
      for (let c = 0; c < count; c++) {
        out.push({ x: (c - (count - 1) / 2) * 1.38, z: (r - (lines.length - 1) / 2) * 1.5, angle: random(-7, 7) });
      }
    });
    return out;
  }

  /** Кубики в руке перед броском: почти касаются друг друга. */
  const pile = (n) => rows(n).map(({ x, z }) => ({ x: x * 0.83, z: z * 0.76, angle: random(-3, 3) }));

  /** За верхним краем экрана — там, где телевизор. */
  const beyond = () => view.spotAt(aim.x, -140).z;

  /** Места отложенных кубиков, размер задаёт css; рядом — сколько они принесли. */
  function slots(count, sum) {
    if (kept.querySelectorAll('i').length !== count) kept.innerHTML = '<i></i>'.repeat(count) + (count ? '<b></b>' : '');
    if (count) kept.querySelector('b').textContent = format(sum);
    return Array.from(kept.querySelectorAll('i'), (slot) => {
      const rect = slot.getBoundingClientRect();
      const { x, y } = center(rect);
      const size = rect.width / 1.13 / aim.unit;
      const spot = view.spotAt(x, y, HALF * size);
      return Object.assign({ size: (size * aim.unit) / view.toScreen(spot.x, HALF * size, spot.z).size }, spot);
    });
  }

  // ---------- Полёты ----------

  /** Кубиков в телефоне нет. */
  const vanish = () => ALL.forEach((i) => hand.put(i, { x: 0, z: 0, size: SPECK }));

  function unmark() {
    ALL.forEach((i) => {
      hand.mark(i, false);
      hand.dim(i, false);
    });
  }

  /** Кубики прилетают сверху, от телевизора. */
  function arrive(which, spots, values) {
    const far = beyond();
    which.forEach((die, i) => {
      hand.put(die, { x: spots[i].x * 1.3 + random(-0.3, 0.3), z: far - (i % 3) * 0.8, angle: random(-40, 40), value: values[i] });
    });
    return Promise.all(which.map((die, i) => hand.fly(die, spots[i], { delay: i * 0.05, time: 0.5, height: 1.5, twirl: 1 })));
  }

  /** И улетают обратно вверх. */
  function depart(which) {
    const far = beyond();
    sound.whoosh(0.1 + 0.015 * which.length);
    return Promise.all(which.map((die, i) => {
      const { x } = hand.look(die);
      return hand.fly(die, { x: x * 0.55 + random(-0.2, 0.2), z: far - 1.5, size: 1.1 }, { delay: i * 0.03, time: 0.34, height: 1.2, twirl: 1 });
    }));
  }

  /** Убрать с холста всё, что лежит: сразу или улетев вверх. */
  function empty() {
    unmark();
    const lying = held.concat(thrown);
    held = [];
    thrown = [];
    kept.innerHTML = '';
    return lying.length ? depart(lying) : Promise.resolve();
  }

  // ---------- Сцены ----------

  const place = () => now.play.ids.indexOf(now.me.id);

  function sceneOf(play) {
    if (play.phase === 'over') return 'over';
    if (play.turn !== place()) return 'wait';
    if (play.phase === 'fly') return 'air';
    if (play.phase === 'ready') return play.busy ? 'wait' : 'hand';
    return play.phase === 'bust' ? 'bust' : 'tray';
  }

  /** Пришло состояние от телевизора. */
  function render(next) {
    now = next;
    const { play, waiting } = next;
    // Телевизор ещё не ответил на наше нажатие: здесь уже новее, чем у него.
    if (sent && play.step === sent.step && (waiting || Date.now() - sent.time < PATIENCE)) return;
    sent = null;
    const fresh = play.step !== shownStep;
    const following = sceneOf(play);
    if (!fresh && following === scene && landing) return;
    shownStep = play.step;
    game = Object.assign({}, play);
    if (following !== scene || (fresh && following === 'tray')) enter(following);
    else show();
  }

  async function enter(next) {
    const me = ++flight;
    const before = scene;
    scene = next;
    landing = false;
    hand.show(true);

    if (next === 'hand') {
      await empty();
      if (me !== flight) return;
      if (navigator.vibrate) navigator.vibrate(60);
      sound.next();
      thrown = ALL;
      landing = true;
      show();
      layout();
      await arrive(ALL, pile(DICE), ALL.map(() => 1 + Math.floor(Math.random() * 6)));
    } else if (next === 'tray' || next === 'bust') {
      landing = true;
      show();
      layout();
      if (held.length !== game.kept.length || thrown.length !== game.roll.length || before === 'hand') {
        // Не было здесь этих кубиков (страницу открыли заново): раскладываем с нуля.
        held = ALL.slice(0, game.kept.length);
        thrown = ALL.slice(held.length);
        const spots = slots(held.length, game.bank);
        held.forEach((die, i) => hand.put(die, Object.assign({ value: game.kept[i] }, spots[i])));
      }
      unmark();
      await arrive(thrown, rows(thrown.length), game.roll);
      if (me !== flight) return;
      if (next === 'tray') sortOut(me);
      else thrown.forEach((die) => hand.dim(die, true));
    } else if (next !== 'air') {
      show();
      await empty();
    }
    if (me !== flight) return;
    landing = false;
    settled = performance.now();
    show();
  }

  /** Кубики с очками обводим, а потом они уезжают в ряд внизу, остальные собираются под палец. */
  async function sortOut(me) {
    const scored = thrown.filter((_, i) => game.picked[i]);
    const rest = thrown.filter((_, i) => !game.picked[i]);
    scored.forEach((die) => hand.mark(die, true));
    // Сыграли все шесть — в руку возвращаются все.
    held = rest.length ? held.concat(scored) : [];
    thrown = rest.length ? rest : ALL;
    await pause(calm ? 0 : LOOK);
    if (me !== flight) return;
    unmark();
    shelve();
    const spots = pile(thrown.length), order = match(thrown.map((die) => hand.look(die)), spots);
    thrown.forEach((die, i) => hand.fly(die, spots[order[i]], { time: 0.4, height: 0.5 }));
    show();
  }

  /** Отложенные кубики — на свои места внизу. */
  function shelve() {
    const spots = slots(held.length, pot(game));
    held.forEach((die, i) => {
      const { x, z } = hand.look(die);
      const near = Math.hypot(x - spots[i].x, z - spots[i].z) < 0.7;
      hand.fly(die, Object.assign({ angle: 0 }, spots[i]), { time: 0.36, height: near ? 0.1 : 0.9 });
    });
  }

  /** Кнопка-невидимка над кубиками: до первого броска она во весь поднос, потом — только вокруг них. */
  function placeCall() {
    const first = scene === 'hand';
    call.hidden = landing || Boolean(sent) || !(first || scene === 'tray');
    if (call.hidden) return;
    const box = tray.getBoundingClientRect();
    const spots = thrown.map((die) => {
      const { x, z } = hand.look(die);
      return view.toScreen(x, HALF, z);
    });
    const reach = aim.unit * 0.5 + 24;
    const xs = spots.map(({ x }) => x), ys = spots.map(({ y }) => y);
    const left = first ? 0 : Math.max(0, Math.min(...xs) - reach - box.left);
    const top = first ? 0 : Math.max(0, Math.min(...ys) - reach - box.top);
    const right = first ? box.width : Math.min(box.width, Math.max(...xs) + reach - box.left);
    const bottom = first ? box.height : Math.min(box.height, Math.max(...ys) + reach - box.top);
    call.style.cssText = `left:${left}px;top:${top}px;width:${right - left}px;height:${bottom - top}px`;
  }

  // ---------- Надписи и кнопки ----------

  function say(title, small = '') {
    words.children[0].textContent = title;
    words.children[1].textContent = small;
  }

  function show() {
    if (!now) return;
    const { play, host, people } = now;
    const me = place();
    const { players, turn, ids } = play;
    const over = scene === 'over';
    const my = players[me] || { name: now.me.name, score: 0 };
    const ready = !landing && !sent;
    root.dataset.scene = scene;

    headline(goalPhrase(play), play.last !== null && !over);
    mine.classList.toggle('turn', over ? leaders(play).includes(me) : me === turn);
    mine.children[0].textContent = my.name;
    mine.children[1].children[0].textContent = format(my.score);
    const staked = scene === 'tray' ? pot(game) : play.bank;
    mine.children[1].children[1].textContent = me === turn && staked && !over ? `+${format(staked)}` : '';

    placeCall();
    fillNote(tally, []);
    fillKey(rollKey, '');
    fillKey(takeKey, '');
    queue.textContent = '';

    if (scene === 'hand') {
      say('Твой ход!', 'Смахни кубики вверх');
      fillKey(rollKey, 'Бросить', '', ready);
    } else if (scene === 'air') {
      say('Смотри на телевизор');
    } else if (scene === 'took') {
      return;
    } else if (scene === 'tray') {
      const { points } = pickScore(game);
      const left = diceLeft(game), hot = left === DICE;
      say(landing ? '' : `+${format(points)}`, landing ? '' : sumUp(game).map((part) => (Array.isArray(part) ? part[0] : part)).join(''));
      if (hot && !landing) fillNote(tally, ['Сыграли все шесть: можно снова']);
      else if (hints > 0 && !landing) fillNote(tally, ['Коснись кубиков, чтобы бросить ещё']);
      fillKey(rollKey, hot ? 'Бросить снова' : 'Бросить ещё', dicePhrase(left), ready);
      fillKey(takeKey, 'Забрать', format(pot(game)), ready);
    } else if (scene === 'bust') {
      say(landing ? '' : 'Фаркл!', landing ? '' : play.bank ? `сгорело ${format(play.bank)}` : 'ни одного кубика с очками');
    } else if (over) {
      showResult(host);
    } else {
      showQueue(people, me, turn, ids);
    }
  }

  /** Строка списка: имя, что на кону и счёт. */
  function row({ name, score }, { extra = '', active = false, me = false, lost = false }) {
    const li = document.createElement('li');
    li.className = `row${active ? ' active' : ''}${me ? ' me' : ''}${lost ? ' lost' : ''}`;
    li.innerHTML = '<span></span><i></i><b></b>';
    li.children[0].textContent = name;
    li.children[1].textContent = extra;
    li.children[2].textContent = format(score);
    queue.append(li);
  }

  /** Чужой ход: очередь по кругу, начиная с того, кто бросает. */
  function showQueue(people, me, turn, ids) {
    const { players, bank, phase, news, busy } = now.play;
    const count = players.length;
    const online = (i) => Boolean((people.find((one) => one.id === ids[i]) || {}).on);
    const lost = !online(turn) && me !== turn;
    const staked = phase === 'choose' ? pot(now.play) : bank;
    const after = (me - turn + count) % count;
    say(me === turn ? 'Твой ход!' : `Ходит ${players[turn].name}`, lost ? 'не в сети' : after === 1 ? 'Следующий ход твой' : news.map((part) => (Array.isArray(part) ? part[0] : part)).join(''));
    for (let k = 0; k < count; k++) {
      const i = (turn + k) % count;
      row(players[i], { active: !k, me: i === me, lost: !online(i), extra: !k && staked ? `+${format(staked)}` : '' });
    }
    if (lost && !busy) fillKey(rollKey, 'Передать ход дальше', '', !sent);
  }

  function showResult(host) {
    const { players } = now.play;
    const me = place();
    const best = leaders(now.play);
    const won = best.includes(me);
    say(best.length > 1 ? 'Ничья!' : won ? 'Победа!' : `Победа: ${players[best[0]].name}`, won && best.length === 1 ? 'Поздравляю!' : '');
    const order = players.map((_, i) => i).sort((a, b) => players[b].score - players[a].score);
    order.forEach((i) => row(players[i], { active: best.includes(i), me: i === me }));
    if (host === now.me.id) {
      fillKey(rollKey, 'Ещё раз');
      fillKey(takeKey, 'Сменить игроков');
    } else {
      const leader = now.people.find((one) => one.id === host);
      fillNote(tally, [leader ? `Дальше решает ${leader.name}` : '']);
    }
  }

  vanish();

  // ---------- Нажатия ----------

  const send = (what) => {
    sent = { step: now.play.step, time: Date.now() };
    act(Object.assign({ at: now.play.step }, what));
  };

  function rollDice() {
    if (sent || landing || !(scene === 'hand' || scene === 'tray')) return;
    const first = scene === 'hand';
    send({ do: 'roll' });
    flight++;
    scene = 'air';
    unmark();
    if (!first) {
      if (hints) memory.write('farkle-again', --hints);
      shelve();
      game.bank = pot(game);
    }
    depart(thrown);
    show();
  }

  /** Коснулись самих кубиков. */
  function touchDice() {
    if (scene === 'tray') {
      if (performance.now() - settled < GRACE) return;
      if (hints) memory.write('farkle-again', (hints = 0));
    }
    rollDice();
  }

  function takePoints() {
    if (sent || landing || scene !== 'tray') return;
    const points = pot(game);
    send({ do: 'take' });
    flight++;
    scene = 'took';
    empty();
    show();
    say(`+${format(points)}`, 'Очки твои');
  }

  rollKey.addEventListener('click', () => {
    if (scene === 'over') act({ do: 'again' });
    else if (scene === 'wait') send({ do: 'pass' });
    else rollDice();
  });
  takeKey.addEventListener('click', () => (scene === 'over' ? act({ do: 'lobby' }) : takePoints()));
  // Смахнуть или просто коснуться — кубики улетают, как только палец их задел.
  call.addEventListener('pointerdown', (event) => event.isPrimary && event.button === 0 && touchDice());
  call.addEventListener('click', (event) => event.detail === 0 && rollDice());
  root.addEventListener('pointerdown', () => scene === 'bust' && !landing && act({ do: 'hurry' }));

  return {
    render,

    layout() {
      layout();
      if (!aim || !game || landing) return;
      slots(held.length, scene === 'tray' ? pot(game) : game.bank).forEach((spot, i) => hand.put(held[i], Object.assign({ q: hand.turn(held[i]) }, spot)));
      if (scene === 'hand' || scene === 'tray') pile(thrown.length).forEach((spot, i) => hand.put(thrown[i], spot));
      else if (scene === 'bust') rows(thrown.length).forEach((spot, i) => hand.put(thrown[i], spot));
      show();
    },

    /** Экран закрывают: холст отдаём чистым. */
    stop() {
      flight++;
      scene = '';
      sent = null;
      game = now = null;
      held = [];
      thrown = [];
      kept.innerHTML = '';
      vanish();
      hand.show(false);
      view.draw({ dice: [] });
    },
  };
}
