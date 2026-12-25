// Фаркл на телефоне-джойстике. Стол на телевизоре, а здесь — то, что в руках у
// игрока: в свой ход кубики прилетают в телефон, их можно потрясти пальцем и бросить вверх,
// на стол. Потом они возвращаются: те, что с очками, ложатся в ряд внизу, а остальные ждут
// под пальцем, чтобы полететь снова.
//
// В чужой ход телефон показывает кубики того, кто бросает (watch.js), и кто сколько уже
// прошёл до победы (race.js).

import { HALF } from '../dice/physics.js';
import { createHandful } from '../dice/handful.js';
import { match } from '../dice/toss.js';
import { CROWN } from '../art.js';
import { fx } from '../fx.js';
import { center, count, pop, quake, soar } from '../motion.js';
import { memory } from '../memory.js';
import { sound } from '../sound/sound.js';
import { shake } from '../party/shake.js';
import { DICE, diceLeft, leaders, pickScore, pot, rank } from './game.js';
import { risk } from './rules.js';
import { createRace } from './race.js';
import { createWatch } from './watch.js';
import { bustPhrase, bustsPhrase, dicePhrase, eventPhrase, fillKey, fillNote, goalPhrase, sumUp, winPhrase } from './words.js';
import { format, percent, t, translate } from '../lang.js';

const ALL = Array.from({ length: DICE }, (_, i) => i);
const SPECK = 0.01; // такой мелкий кубик на холсте не рисуется: его здесь нет
const PATIENCE = 2500; // столько ждём, что телевизор ответит на нажатие, потом показываем, как у него
const LOOK = 650; // мс, чтобы увидеть, что выпало, прежде чем кубики с очками уедут вниз
const GRACE = 450; // мс после прилёта, когда касание кубиков ещё не бросает: вдруг палец просто торопится
const HELD = 220; // держим кубики дольше — значит, трясём: пусть это видят все
const FLICK = 0.9; // пикселей в мс: быстрее вверх — это бросок, даже если палец ещё на экране
const SALUTE = 160; // мс между залпами победителя

const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const random = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);

/**
 * root — место на экране; act(нажатие) — отправить телевизору; cheers — ряд кнопок с
 * реакциями; headline(текст, важно) — строка наверху экрана.
 */
export function createFarklePad({ view, calm, root, act, cheers, headline }) {
  root.innerHTML = `
    <div class="seat tile me"><b class="name"></b><span class="points"><b></b><i></i></span>${CROWN}</div>
    <div class="words"><h2></h2><p></p></div>
    <div class="tray"><button class="call" data-t-label aria-label="Бросить кубики" hidden></button></div>
    <div class="show"></div>
    <ol class="race"></ol>
    <div class="deeds"></div>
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
  translate(root);
  const [mine, words, tray, theirs, raceBox, deeds, panel] = root.children;
  const [title, note] = words.children;
  const score = mine.querySelector('.points b'), stake = mine.querySelector('.points i');
  const call = tray.children[0], kept = panel.querySelector('.kept'), tally = panel.querySelector('.tally');
  const [rollKey, takeKey] = panel.querySelectorAll('.key');
  const hand = createHandful(view, DICE, { calm });
  const watch = createWatch({ view, hand, box: theirs });
  const race = createRace(raceBox, { calm });
  const taught = memory.read('farkle-again');
  let hints = taught === null ? 3 : taught; // сколько ещё раз подсказать про касание кубиков

  let now = null; // последнее от телевизора: { play, me, host, people, waiting }
  let game = null; // положение на столе
  let scene = ''; // 'wait', 'hand', 'air', 'tray', 'took', 'bust' или 'over'
  let sent = null; // нажатие, на которое ещё нет ответа: { step, time }
  let held = []; // какие кубики отложены
  let thrown = []; // какие полетят, если бросить ещё
  let grip = null; // кубики под пальцем: { id, x, y, at, last, told, keep }
  let flight = 0; // меняется с каждой новой сценой: старые анимации дальше не идут
  let landing = false; // кубики ещё летят в телефон
  let settled = 0; // когда они легли
  let shownStep = 0;
  let aim = null;
  let won = false;
  let volley = 0; // когда был последний залп и какой он по счёту
  let shots = 0;

  // ---------- Где лежат кубики ----------

  function layout() {
    if (scene === 'wait') {
      if (theirs.clientWidth) view.aim((aim = watch.aim()));
      return;
    }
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
    lines.forEach((width, r) => {
      for (let c = 0; c < width; c++) {
        out.push({ x: (c - (width - 1) / 2) * 1.38, z: (r - (lines.length - 1) / 2) * 1.5, angle: random(-7, 7) });
      }
    });
    return out;
  }

  /** Кубики в руке перед броском: почти касаются друг друга. */
  const pile = (n) => rows(n).map(({ x, z }) => ({ x: x * 0.83, z: z * 0.76, angle: random(-3, 3) }));

  /** За верхним краем экрана — там, где телевизор. */
  const beyond = () => view.spotAt(aim.x, -140).z;

  /** Места отложенных кубиков, размер задаёт css; рядом — сколько они принесли. */
  function slots(number, sum) {
    if (kept.querySelectorAll('i').length !== number) kept.innerHTML = '<i></i>'.repeat(number) + (number ? '<b></b>' : '');
    if (number) kept.querySelector('b').textContent = format(sum);
    return Array.from(kept.querySelectorAll('i'), (slot) => {
      const rect = slot.getBoundingClientRect();
      const { x, y } = center(rect);
      const size = rect.width / 1.13 / aim.unit;
      const spot = view.spotAt(x, y, HALF * size);
      return Object.assign({ size: (size * aim.unit) / view.toScreen(spot.x, HALF * size, spot.z).size }, spot);
    });
  }

  /** Кубики which занимают места spots, пути не пересекаются. */
  function gather(which, spots, how) {
    const order = match(which.map((die) => hand.look(die)), spots);
    return Promise.all(which.map((die, i) => hand.fly(die, spots[order[i]], how)));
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

  /** Кубики прилетают сверху, от телевизора; числа — values или уже в spots. */
  function arrive(which, spots, values = []) {
    const far = beyond();
    which.forEach((die, i) => {
      hand.put(die, { x: spots[i].x * 1.3 + random(-0.3, 0.3), z: far - (i % 3) * 0.8, angle: random(-40, 40), value: spots[i].value || values[i] });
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
    grip = null;
    hand.show(true);

    if (next === 'hand') {
      landing = true;
      await empty();
      if (me !== flight) return;
      if (navigator.vibrate) navigator.vibrate(60);
      sound.next();
      thrown = ALL;
      show();
      layout();
      pop(title);
      await arrive(ALL, pile(DICE), ALL.map(() => 1 + Math.floor(random(0, 6))));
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
      else burn();
    } else if (next === 'wait') {
      landing = true;
      show();
      await empty();
      if (me !== flight) return;
      layout();
      thrown = ALL;
      await arrive(ALL, watch.deal(game));
      if (me !== flight) return;
      watch.show(now.play);
    } else if (next === 'over') {
      won = leaders(game).includes(place());
      show();
      await empty();
      if (me !== flight) return;
      if (won) celebrate(me);
    }
    if (me !== flight) return;
    landing = false;
    settled = performance.now();
    show();
    if (next === 'tray') pop(title);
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
    if (me !== flight || grip) return;
    unmark();
    shelve();
    gather(thrown, pile(thrown.length), { time: 0.4, height: 0.5 });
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

  /** Фаркл: кубики гаснут, экран вздрагивает, а очки осыпаются пеплом. */
  function burn() {
    thrown.concat(held).forEach((die) => hand.dim(die, true));
    if (navigator.vibrate) navigator.vibrate([70, 50, 130]);
    quake(root);
    const sum = kept.querySelector('b');
    if (sum && game.bank) {
      fx.ash(sum.getBoundingClientRect());
      count(sum, game.bank, 0, format, () => (sum.textContent = ''));
    }
    pop(title, 420);
  }

  /** Победа: конфетти, а кубики пляшут, пока не начнут новую партию. */
  async function celebrate(me) {
    layout();
    fx.rain(3.5, 40);
    if (navigator.vibrate) navigator.vibrate([60, 60, 60, 60, 200]);
    pop(title, 420);
    pop(mine, 420);
    thrown = ALL;
    const spots = pile(DICE).map((spot) => ({ x: spot.x * 1.1, z: spot.z * 1.12, angle: 0 }));
    await arrive(ALL, spots, ALL.map(() => 6));
    for (let lap = 0; me === flight && !calm; lap++) {
      await Promise.all(ALL.map((die) => hand.fly(die, spots[die], { delay: (die % 3) * 0.09 + (die > 2 ? 0.05 : 0), time: 0.5, height: 1.7, twirl: 1 })));
      if (me === flight) await pause(lap < 4 ? 1300 : 6000);
    }
  }

  // ---------- Надписи и кнопки ----------

  /** Крупная строка и под ней мелкая: текст или кусочки для fillNote. */
  function say(big, small = '') {
    if (title.textContent !== big) {
      title.textContent = big;
      // Длинное имя или длинное слово: строка мельчает, чтобы поместиться целиком.
      title.style.fontSize = '';
      const { clientWidth, scrollWidth } = title;
      if (scrollWidth > clientWidth) title.style.fontSize = `${Math.floor((parseFloat(getComputedStyle(title).fontSize) * clientWidth) / scrollWidth)}px`;
    }
    fillNote(note, Array.isArray(small) ? small : [small]);
  }

  /** Кнопка-невидимка над кубиками: до первого броска она во весь поднос, потом — только вокруг них. */
  function placeCall() {
    if (grip) return; // палец на ней
    const whole = scene === 'hand' || (scene === 'over' && won);
    call.hidden = landing || Boolean(sent) || !(whole || scene === 'tray');
    if (call.hidden) return;
    const box = tray.getBoundingClientRect();
    const spots = thrown.map((die) => {
      const { x, z } = hand.look(die);
      return view.toScreen(x, HALF, z);
    });
    const reach = aim.unit * 0.5 + 24;
    const xs = spots.map(({ x }) => x), ys = spots.map(({ y }) => y);
    const left = whole ? 0 : Math.max(0, Math.min(...xs) - reach - box.left);
    const top = whole ? 0 : Math.max(0, Math.min(...ys) - reach - box.top);
    const right = whole ? box.width : Math.min(box.width, Math.max(...xs) + reach - box.left);
    const bottom = whole ? box.height : Math.min(box.height, Math.max(...ys) + reach - box.top);
    call.style.cssText = `left:${left}px;top:${top}px;width:${right - left}px;height:${bottom - top}px`;
  }

  function show() {
    if (!now) return;
    const { play, host } = now;
    const me = place();
    const over = scene === 'over';
    const my = play.players[me] || { name: now.me.name, score: 0 };
    const ready = !landing && !sent;
    root.dataset.scene = scene;
    root.classList.toggle('won', over && won);

    headline(goalPhrase(play), play.last !== null && !over);
    mine.classList.toggle('turn', over ? won : me === play.turn);
    mine.classList.toggle('won', over && won);
    mine.children[0].textContent = my.name;
    if (!score.counting) score.textContent = format(my.score);
    const risked = scene === 'tray' ? pot(game) : scene === 'air' ? game.bank : 0;
    stake.textContent = risked ? `+${format(risked)}` : '';

    placeCall();
    fillNote(tally, []);
    fillKey(rollKey, '');
    fillKey(takeKey, '');
    // Реакции — когда смотришь на чужую игру, а победителю вместо них салют.
    const chatting = scene === 'wait' || (over && !won);
    if (chatting && cheers.parentNode !== panel) panel.insertBefore(cheers, panel.lastElementChild);
    cheers.hidden = !chatting;

    if (scene === 'hand') {
      if (!grip) say(t('Твой ход!'), shake.on ? t('Встряхни телефон или смахни кубики') : t('Смахни кубики вверх'));
      fillKey(rollKey, t('Бросить'), '', ready);
    } else if (scene === 'air') {
      say(t('Смотри на телевизор'));
    } else if (scene === 'tray') {
      const left = diceLeft(game), hot = left === DICE;
      if (!grip) say(landing ? '' : `+${format(pickScore(game).points)}`, landing ? '' : sumUp(game));
      if (!landing) showRisk(left, hot ? t('Сыграли все шесть: можно снова') : hints > 0 ? t('Коснись кубиков, чтобы бросить ещё') : '');
      fillKey(rollKey, hot ? t('Бросить снова') : t('Бросить ещё'), dicePhrase(left), ready);
      fillKey(takeKey, t('Забрать'), format(pot(game)), ready);
    } else if (scene === 'bust') {
      say(landing ? '' : t('Фаркл!'), landing ? '' : bustPhrase(play));
    } else if (over) {
      showResult(host);
    } else if (scene === 'wait') {
      showWait();
    }
  }

  /** Чем грозит следующий бросок: десять точек, закрашено столько, каков риск. */
  function showRisk(dice, hint) {
    const chance = risk(dice);
    const dots = Array.from({ length: 10 }, (_, i) => `<i${i < Math.round(chance * 10) ? ' class="on"' : ''}></i>`).join('');
    tally.innerHTML = `<span class="risk"><span></span><span class="dots">${dots}</span><b>${percent(chance)}</b></span>`;
    tally.querySelector('.risk span').textContent = t('Риск фаркла');
    if (!hint) return;
    const line = document.createElement('em');
    line.textContent = hint;
    tally.insertBefore(line, tally.firstChild);
  }

  /** Чужой ход: что происходит за столом и кто следующий. */
  function showWait() {
    const { people, play } = now;
    const { players, bank, phase, turn, ids, event, busy, hold, last, goal } = play;
    const me = place(), number = players.length;
    const online = (i) => Boolean((people.find((one) => one.id === ids[i]) || {}).on);
    const lost = !online(turn) && me !== turn;
    const after = (me - turn + number) % number;
    const risked = phase === 'choose' ? pot(play) : bank;
    const happening = {
      ready: hold ? t('Трясёт кубики…') : event ? eventPhrase(event, players) : after === 1 ? t('Следующий ход твой') : t('Берёт кубики'),
      fly: t('Бросок: {dice}', { dice: dicePhrase(DICE - play.kept.length) }),
      choose: hold ? t('Трясёт кубики…') : t('Забрать {points} или бросить ещё?', { points: format(risked) }),
      bust: `${t('Фаркл!')} ${bustPhrase(play)}`,
    };
    say(me === turn ? t('Твой ход!') : t('Ходит {name}', { name: players[turn].name }), lost ? t('Не в сети, ждём') : happening[phase]);
    if (!landing && aim) watch.show(play);

    // Очередь по кругу, начиная с того, кто бросает.
    const top = Math.max(goal, ...players.map((one) => one.score));
    race.show(Array.from({ length: number }, (_, k) => {
      const i = (turn + k) % number;
      return {
        i, name: players[i].name, score: players[i].score, stake: k || phase === 'bust' ? 0 : risked,
        active: !k, me: i === me, lost: !online(i),
        note: !k && phase === 'bust' && bank ? `−${format(bank)}` : i === me && after === 1 && last !== me ? t('следующий ход') : '',
      };
    }), top);
    if (lost && !busy) fillKey(rollKey, t('Передать ход дальше'), '', !sent);
  }

  function showResult(host) {
    const { people, play } = now;
    const { players, goal } = play;
    const me = place(), best = leaders(play), top = players[best[0]] ? players[best[0]].score : 0;
    const my = players[me] || { score: 0 };
    const second = Math.max(0, ...players.filter((_, i) => !best.includes(i)).map((one) => one.score));
    if (best.length > 1) say(t('Ничья!'), winPhrase(play, best));
    else if (won) say(t('Победа!'), t('Отрыв от второго места: {points}', { points: format(top - second) }));
    else say(t('{n}-е место', { n: rank(play, me) }), t('До победы не хватило {points}', { points: format(top - my.score) }));

    const order = players.map((_, i) => i).sort((a, b) => players[b].score - players[a].score);
    race.show(order.map((i) => ({ i, name: players[i].name, score: players[i].score, active: best.includes(i), me: i === me })), Math.max(goal, top));
    showDeeds(my);

    const hint = won ? [t('Касайся экрана: на телевизоре салют')] : [];
    if (host === now.me.id) {
      fillKey(rollKey, t('Ещё раз'));
      fillKey(takeKey, t('Сменить игроков'));
    } else {
      const leader = people.find((one) => one.id === host);
      if (leader) hint.push({ line: t('Дальше решает {name}', { name: leader.name }) });
    }
    fillNote(tally, hint);
  }

  /** Чем запомнится эта партия тебе. */
  function showDeeds({ best = 0, busts = 0, burnt = 0 }) {
    const cells = [[format(best), t('лучший ход')], [busts, bustsPhrase(busts)], [format(burnt), t('сгорело очков')]];
    deeds.innerHTML = cells.map(() => '<p><b></b><span></span></p>').join('');
    cells.forEach(([value, label], i) => {
      deeds.children[i].children[0].textContent = value;
      deeds.children[i].children[1].textContent = label;
    });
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
    grip = null;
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

  function takePoints() {
    if (sent || landing || scene !== 'tray') return;
    const points = pot(game), before = now.play.players[place()].score;
    const from = center(takeKey.getBoundingClientRect()), to = center(score.getBoundingClientRect());
    send({ do: 'take' });
    flight++;
    scene = 'took';
    empty();
    show();
    say(`+${format(points)}`, t('Очки твои'));
    score.counting = {}; // пока очки летят, счёт не меняется
    soar(`+${format(points)}`, from, to, aim.unit, () => {
      count(score, before, before + points, format);
      if (!calm) mine.animate([{ transform: 'scale(1.05)' }, { transform: 'scale(1.16)', offset: 0.35 }, { transform: 'scale(1.05)' }], 300);
      fx.pop(to.x, to.y, { count: Math.round(clamp(points / 45, 8, 30)), power: 0.42, life: 1.1 });
    });
  }

  rollKey.addEventListener('click', () => {
    if (scene === 'over') act({ do: 'again' });
    else if (scene === 'wait') send({ do: 'pass' });
    else rollDice();
  });
  takeKey.addEventListener('click', () => (scene === 'over' ? act({ do: 'lobby' }) : takePoints()));
  root.addEventListener('pointerdown', () => scene === 'bust' && !landing && act({ do: 'hurry' }));

  // ---------- Кубики под пальцем ----------

  /** Коснулись кубиков: они в руке, и их можно потрясти. */
  function grab(event) {
    if (scene === 'tray') {
      if (performance.now() - settled < GRACE) return;
      if (hints) memory.write('farkle-again', (hints = 0));
    }
    hold({ id: event.pointerId, x: event.clientX, y: event.clientY, last: event, keep: false, told: false });
    if (call.setPointerCapture) call.setPointerCapture(event.pointerId);
    const { id } = grip;
    setTimeout(() => grip && grip.id === id && boast(t('Отпустишь — полетят')), HELD);
  }

  /** Кубики поднялись со стола и трясутся; how — чем их держат. */
  function hold(how) {
    unmark();
    if (scene === 'tray') shelve();
    grip = how;
    const spots = pile(thrown.length).map(({ x, z }) => ({ x: x * 1.04, z: z * 1.15 }));
    const order = match(thrown.map((die) => hand.look(die)), spots);
    hand.shake(thrown, order.map((k) => spots[k]), { loud: true });
  }

  /** Трясём уже заметно долго: это видно и на телевизоре, и на других телефонах. */
  function boast(how) {
    grip.told = true;
    act({ do: 'hold', on: 1, light: 1 });
    say(t('Тряси!'), how);
  }

  /** Встряхнули сам телефон: кубики трясутся вместе с ним и вылетают, когда рука остановится. */
  const motion = {
    start() {
      if (grip || sent || landing || !(scene === 'hand' || scene === 'tray')) return false;
      if (scene === 'tray' && performance.now() - settled < GRACE * 2) return false; // дать разглядеть, что выпало
      hold({ id: 'phone' });
      boast(t('Остановишься — полетят'));
      return true;
    },
    force: (force) => grip && grip.id === 'phone' && hand.lead(0, 0, force),
    stop: () => grip && grip.id === 'phone' && rollDice(),
  };

  function drag(event) {
    if (!grip || event.pointerId !== grip.id) return;
    const { last } = grip;
    const time = Math.max(1, event.timeStamp - last.timeStamp);
    const speed = Math.hypot(event.clientX - last.clientX, event.clientY - last.clientY) / time;
    const from = view.spotAt(grip.x, grip.y), to = view.spotAt(event.clientX, event.clientY);
    const room = Math.max(0.3, innerWidth / aim.unit / 2 - 0.75 - Math.max(...thrown.map((die) => Math.abs(hand.look(die).x)))); // за край экрана не уходят
    hand.lead(clamp(to.x - from.x, -room, room), to.z - from.z, clamp(0.8 + speed * 0.9, 0.8, 2));
    if ((last.clientY - event.clientY) / time > FLICK && grip.y - event.clientY > 34) {
      rollDice();
      return;
    }
    grip.last = event;
    // Опустил кубики к кнопкам — значит, передумал.
    const keep = event.clientY > panel.getBoundingClientRect().top + 8;
    if (keep === grip.keep) return;
    grip.keep = keep;
    if (!grip.told && !keep) return;
    if (keep) say(t('Не бросать?'), t('Отпустишь — останутся'));
    else say(t('Тряси!'), t('Отпустишь — полетят'));
  }

  function release(event) {
    if (!grip || event.pointerId !== grip.id) return;
    if (event.type === 'pointerup' && !grip.keep) {
      rollDice();
      return;
    }
    const { told } = grip;
    grip = null;
    if (told) act({ do: 'hold', on: 0, light: 1 });
    gather(thrown, pile(thrown.length), { time: 0.35, height: 0.3 });
    show();
  }

  /** Победитель запускает салют: у себя и на телевизоре. */
  function salute({ clientX: x, clientY: y }) {
    if (Date.now() - volley < SALUTE) return;
    volley = Date.now();
    fx.pop(x, y, { count: 18, power: 0.5, life: 1.2 });
    sound.mark(true, 1 + (shots++ % 8));
    act({ do: 'fire', x: x / innerWidth, y: y / innerHeight, light: 1 });
  }

  call.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button || sent || landing || grip) return;
    if (scene === 'over') salute(event);
    else grab(event);
  });
  call.addEventListener('pointermove', drag);
  call.addEventListener('pointerup', release);
  call.addEventListener('pointercancel', release);
  // Клавиатура и экранный диктор.
  call.addEventListener('click', (event) => event.detail === 0 && rollDice());

  return {
    render,

    /** Телефон заговорил на другом языке. */
    relabel: show,

    /** Экран открыли. */
    start: () => shake.listen(motion),

    layout() {
      layout();
      if (!aim || !game || landing) return;
      if (scene === 'wait') {
        watch.place();
        return;
      }
      slots(held.length, scene === 'tray' ? pot(game) : game.bank).forEach((spot, i) => hand.put(held[i], Object.assign({ q: hand.turn(held[i]) }, spot)));
      if (scene === 'hand' || scene === 'tray') pile(thrown.length).forEach((spot, i) => hand.put(thrown[i], spot));
      else if (scene === 'bust') rows(thrown.length).forEach((spot, i) => hand.put(thrown[i], spot));
      show();
    },

    /** Экран закрывают: холст отдаём чистым. */
    stop() {
      shake.listen(null);
      flight++;
      scene = '';
      sent = grip = null;
      game = now = null;
      held = [];
      thrown = [];
      kept.innerHTML = '';
      score.counting = null;
      vanish();
      hand.show(false);
      fx.clear();
      view.draw({ dice: [] });
    },
  };
}
