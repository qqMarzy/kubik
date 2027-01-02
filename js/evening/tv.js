// Вечер игр на телевизоре: дорога, фигурки, кубик и карточки с сюрпризами. Правила — в game.js, а
// мини-игры показывает тот же показ, что и в марафоне, см. marathon/show.js.

import { createHandful } from '../dice/handful.js';
import { FIGURES } from '../dice/shapes.js';
import { fairValue } from '../dice/throw.js';
import { fx } from '../fx.js';
import { format, plural, t } from '../lang.js';
import { center, pop, quake, squeeze } from '../motion.js';
import { HUES } from '../marathon/hues.js';
import { MINIS, SHORTS, findMini } from '../marathon/list.js';
import { shuffle } from '../marathon/plan.js';
import { createShow, pause } from '../marathon/show.js';
import { steady } from '../power.js';
import { panAt, sound } from '../sound/sound.js';
import { CARD_TEXTS, COIN, pictureOf } from './cards.js';
import { DUEL, evening, newGame, rankOf, ranks, reach, rush, togo } from './game.js';
import { crowd, makeMap, pack, unpack } from './map.js';
import { createRoad, figure } from './road.js';
import { MEDAL_TEXTS, THEME_NAMES, planFor, statusOf } from './words.js';

const WAIT = { roll: 24, ask: 16, away: 4, cast: 30 }; // секунд: на бросок, на ответ, если телефон пропал и на выбор фигурок
const NUDGE = 11; // через столько секунд напоминаем, что пора бросать
const TIRED = 9000; // мс: дольше кубик не трясут, даже если телефон пропал
const PEEK = 4200; // столько видно всю карту, если её попросили посреди хода
const TINY = 0.04; // такой кубик, когда ныряет в плитку игрока
const WAYS = ['snow', 'yellow', 'pink']; // цвета стрелок на развилке: такие же и на телефоне
const HALT = {}; // стол убрали: дальше вечер не идёт

const random = (a, b) => a + Math.random() * (b - a);

/** changed() — разослать телефонам новое состояние; tell(телефон, записка) — шепнуть одному. */
export function createEveningTv({ view, calm, root, changed, tell }) {
  root.classList.add('marathon-tv');
  const show = createShow({ view, calm, root, changed, tell, moods: { road: 1, cast: 0, medals: 0 } });
  const { card, folk, enter } = show, fuse = root.querySelector('.fuse');
  const road = createRoad({ view, calm, root, frame });
  const hand = createHandful(view, 2, { calm });
  const layer = document.createElement('div');
  layer.className = 'layer';
  layer.innerHTML = '<b class="steps away"></b><p class="status away"><b class="name"></b><span></span></p><section class="event away"><div class="art"></div><h2></h2><p></p></section><b class="twice away">×2</b>';
  root.insertBefore(layer, card);
  const [steps, status, event, twice] = layer.children;

  let game = null;
  let ids = [], names = [], hues = [], shapes = [];
  let people = []; // кто в комнате и на связи ли
  let size = 2; // какой вечер выбрал ведущий
  let life = 0; // меняется, когда вечер начинают заново или убирают
  let kept = null; // партия в начале хода: с неё и продолжать
  let packed = ''; // карта для телефонов
  let turn = -1; // чей ход; −1 — сейчас ничей
  let doing = ''; // 'look' — видно всю карту, 'fly' — камера в пути, 'ready' — ждём бросок, 'roll' — летит кубик, 'walk', 'ask', 'card'
  let dice = 1; // сколько кубиков бросают
  let rolled = [];
  let wanted = null; // чего ждём от телефона: { n, who, kind, data, until, answer }
  let asked = Date.now() % 1e6;
  let nudged = false;
  let shaking = null; // кубик трясут в телефоне: как это прекратить
  let peeking = null; // показываем всю карту по просьбе: куда вернуться
  let counted = 0; // сколько шагов осталось
  let cover = { half: 0, low: 0 }; // надпись наверху: половина её ширины и где она кончается
  let note = { n: 0, sums: [], why: '' }; // последняя раздача монет: её покажут и телефоны
  let result = { places: [], gains: [] };
  let idols = []; // картинки фигурок
  let marks = []; // стрелки и кружки на дороге
  let timers = [];

  const u = () => Math.min(innerHeight / 100, innerWidth / 177.8); // та же, что в css
  const online = (i) => show.online(ids[i]);
  const spotOf = (cell) => game.map.spots[cell];
  /** Круг ещё не последний: за финишем дорога продолжается. */
  const goesOn = (i) => game.men[i].lap < game.laps - 1;

  function frame() {
    const k = u();
    return { x: innerWidth / 2, y: 45 * k + (innerHeight - 100 * k) / 2, unit: 14.5 * k, rect: { left: innerWidth / 2 - 82 * k, top: 17 * k, width: 164 * k, height: innerHeight - 36 * k } };
  }

  // ---------- Плитки, надписи, метки ----------

  /** Фигурка игрока картинкой: size — ширина подставки в пикселях. */
  function portrait(i, size, hue = hues[i], shape = shapes[i]) {
    const { body } = view.portrait(figure(shape, hue), { unit: Math.round(size / 0.62), tilt: 44, far: 14 });
    const copy = document.createElement('canvas');
    copy.width = body.canvas.width;
    copy.height = body.canvas.height;
    steady(copy).drawImage(body.canvas, 0, 0);
    copy.style.width = `${body.width}px`;
    copy.style.height = `${body.height}px`;
    return copy;
  }

  function seatAll() {
    show.seat(ids.map((id, i) => ({ id, name: names[i], hue: hues[i] })));
    if (!idols.length && shapes.every(Boolean)) idols = ids.map((id, i) => portrait(i, 6 * u()));
    idols.forEach((idol, i) => {
      idol.className = 'idol';
      folk.children[i].append(idol);
    });
    showFolk();
  }

  /** Сколько у кого монет и что в карманах. */
  function showFolk() {
    show.label();
    twice.classList.toggle('away', !(game && game.phase === 'road' && rush(game)));
    if (!game || ['intro', 'count', 'play', 'board'].includes(show.stage) || folk.children.length !== ids.length) return;
    game.men.forEach((man, i) => {
      const seat = folk.children[i], text = `${COIN}<b>${format(man.coins)}</b>${man.two ? '<i class="pocket two"></i>' : ''}${man.charm ? '<i class="pocket charm"></i>' : ''}`;
      const value = seat.children[1];
      if (value.dataset.html !== text || value.dataset.wrote !== undefined) {
        value.innerHTML = value.dataset.html = text;
        delete value.dataset.wrote; // во время мини-игры плитками распоряжалась она
        value.querySelectorAll('.two').forEach((el) => (el.innerHTML = pictureOf('luck')));
        value.querySelectorAll('.charm').forEach((el) => (el.innerHTML = pictureOf('charm')));
      }
      seat.classList.toggle('going', i === turn && show.stage === 'road');
      if (game.laps < 2) return;
      // Какой у кого круг — на уголке плитки.
      const lap = seat.querySelector('.laps') || seat.appendChild(Object.assign(document.createElement('i'), { className: 'laps' })), now = `${man.lap + 1}/${game.laps}`;
      if (lap.textContent !== now) lap.textContent = now;
    });
  }

  /** Строка наверху: кто ходит и что делает. */
  function say(big, small = '', hue = '') {
    const [name, line] = status.children;
    status.className = `status${big ? '' : ' away'}${hue ? ` hue-${hue}` : ''}`;
    cover.low = 0;
    if (!big) return;
    if (name.textContent !== big) {
      name.textContent = big;
      pop(status, 260);
    }
    line.textContent = small;
    cover = { half: Math.max(name.offsetWidth, line.offsetWidth) / 2, low: status.offsetTop + status.offsetHeight };
    road.onLook();
  }

  /** Что происходит у того, чей ход. */
  function tellStatus() {
    if (!game || turn < 0 || !doing || show.stage !== 'road') return; // doing пуст — уже начинается мини-игра
    const kind = wanted ? wanted.kind : '';
    say(names[turn], !online(turn) && wanted ? t('Не в сети, ждём') : shaking ? t('Трясёт кубик…') : statusOf(doing, kind, dice), hues[turn]);
  }

  /** Вещь, которая лежит на дороге: html внутри, angle — поворот в радианах, over — видна поверх фишек. */
  function mark([x, y], name, html = '', angle = 0, over = false) {
    const el = document.createElement('i'), [left, top] = road.place(x, y);
    el.className = `mark ${name}`;
    el.style.cssText = `left:${left}px;top:${top}px;font-size:${road.step}px;transform:rotate(${angle}rad)`;
    el.innerHTML = html;
    (over ? road.signs : road.field).append(el);
    marks.push(el);
    return el;
  }

  function wipe() {
    marks.forEach((el) => el.remove());
    marks = [];
  }

  /** Надпись всплывает над фишкой или плиткой и тает. */
  function float({ x, y }, text, good) {
    const el = document.createElement('b');
    el.className = `float ${good ? 'good' : 'bad'}`;
    el.textContent = text;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    layer.append(el);
    timers.push(setTimeout(() => el.remove(), 1300));
  }

  /**
   * Счётчик шагов держится над фишкой. Когда видна вся карта, фишка бывает у самого верха, и он ушёл бы за надпись:
   * чем глубже он под ней, тем дальше отъезжает вбок, пока не выйдет из-под неё совсем.
   */
  road.onLook = () => {
    if (!counted || turn < 0 || !road.men()[turn]) return;
    const { x, y, up } = road.men()[turn], spot = road.spot(x, y, up + 1.45), k = u(), mid = innerWidth / 2;
    const off = Math.abs(spot.x - mid), deep = Math.max(0, cover.low - (spot.y - 9 * k)); // 9 — ширина счётчика
    const far = Math.max(off, Math.min(off + deep * 6, cover.half + 6 * k)), left = mid + (spot.x < mid ? -far : far);
    steps.style.transform = `translate(${left.toFixed(1)}px,${Math.max(spot.y, 10.5 * k).toFixed(1)}px)`;
  };

  function countDown(n) {
    counted = n;
    steps.classList.toggle('away', !n);
    if (!n) return;
    steps.textContent = n;
    road.onLook();
  }

  /** Где стоит фишка i на своей клетке, если там не одна. У кольца финиш — та же площадка, что и старт. */
  function standOf(i) {
    const { ring, length, kinds } = game.map, place = ({ at: cell }) => (ring && cell === length ? 0 : cell);
    const at = place(game.men[i]), here = game.men.map((man, k) => k).filter((k) => place(game.men[k]) === at), [dx, dy] = crowd(here.length, kinds[at])[here.indexOf(i)], [x, y] = spotOf(at);
    return [x + dx, y + dy];
  }

  /** Расступиться: все, кто стоит, занимают свои места. */
  const settle = (skip = -1) => Promise.all(game.men.map((man, i) => {
    const one = road.men()[i], [x, y] = standOf(i);
    return i === skip || Math.hypot(one.x - x, one.y - y) < 0.01 ? null : road.leap(i, [x, y], { time: 0.22, high: 0.12 });
  }));

  // ---------- Вопросы телефонам ----------

  function burn(seconds) {
    const [bar] = fuse.children;
    if (bar.getAnimations) bar.getAnimations().forEach((one) => one.cancel());
    if (burn.run) burn.run.cancel();
    burn.run = null;
    fuse.classList.toggle('away', !seconds);
    if (seconds) burn.run = bar.animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], { duration: seconds * 1000, fill: 'forwards' });
  }

  /** Дождаться ответа игрока who; null — не дождались. */
  function want(who, kind, seconds, data = {}) {
    return new Promise((done) => {
      const mine = (wanted = { n: ++asked, who, kind, data, until: Date.now() + seconds * 1000, answer: null, timer: 0 }), me = life;
      mine.answer = (value) => {
        if (wanted !== mine) return;
        clearTimeout(mine.timer);
        wanted = null;
        nudged = false;
        burn(0);
        if (me === life) done(value); // вечер убрали: стола уже нет, ходить дальше некому
      };
      hasten();
      tellStatus();
      changed();
    });
  }

  /** Сколько ещё ждать: тот, кто пропал со связи, всех не задерживает. */
  function hasten() {
    if (!wanted) return;
    const mine = wanted, late = online(mine.who) ? mine.until : Math.min(mine.until, Date.now() + WAIT.away * 1000);
    clearTimeout(mine.timer);
    mine.timer = setTimeout(() => {
      if (mine.kind === 'roll' && !nudged && online(mine.who) && mine.until - Date.now() > 1000) {
        // Пора бы и бросить: телефон вздрогнет, а сверху пойдёт полоска времени.
        nudged = true;
        burn((mine.until - Date.now()) / 1000);
        changed();
        hasten();
      } else mine.answer(null);
    }, Math.max(0, (mine.kind === 'roll' && !nudged && online(mine.who) ? Math.min(late, mine.until - (WAIT.roll - NUDGE) * 1000) : late) - Date.now()));
  }

  // ---------- Кубик ----------

  /** Место, куда падает кубик: справа от фишки, она посередине экрана. */
  function room() {
    const { x, y, unit } = frame(), a = view.spotAt(x + unit * 1.3, y - unit * 1.5), b = view.spotAt(x + unit * 5, y + unit * 1.7);
    return { x0: a.x, x1: b.x, z0: a.z, z1: b.z };
  }

  /** Плитка игрока: оттуда кубик вылетает и туда ныряет. */
  function mouth(i) {
    const { x, y } = center(folk.children[i].getBoundingClientRect());
    return Object.assign(view.spotAt(x, y), { size: TINY });
  }

  const which = () => Array.from({ length: dice }, (_, k) => k);

  /** Кубики в плитке игрока i, а лишний — далеко за краем стола. */
  function stow(i) {
    [0, 1].forEach((k) => hand.put(k, Object.assign({ value: 1 + Math.floor(random(0, 6)) }, k < dice ? mouth(i) : { x: 90, z: 90 })));
  }

  /** Где кубики, когда их трясут перед броском. */
  function palm() {
    const { x0, x1, z0, z1 } = room(), x = (x0 + x1) / 2, z = (z0 + z1) / 2;
    return dice > 1 ? [{ x: x - 0.7, z }, { x: x + 0.7, z }] : [{ x, z }];
  }

  /** Игрок трясёт кубик в телефоне — трясём и мы. */
  function hold(on) {
    if (!on || shaking) {
      if (shaking && !on) shaking();
      return;
    }
    if (doing !== 'ready' || peeking) return;
    const spots = palm();
    stow(turn);
    hand.show(true);
    hand.shake(which(), spots.map((spot) => Object.assign({ size: 1 }, spot)), { loud: true });
    const tired = setTimeout(() => shaking && shaking(), TIRED), who = turn, some = which();
    shaking = (thrown) => {
      clearTimeout(tired);
      shaking = null;
      if (!thrown) {
        some.forEach((k) => hand.fly(k, mouth(who), { time: 0.32, height: 1.2 }));
        timers.push(setTimeout(() => !shaking && doing === 'ready' && hand.show(false), 420));
      }
      tellStatus();
      changed();
    };
    tellStatus();
    changed();
  }

  // ---------- Вся карта по просьбе ----------

  async function peek() {
    if (peeking || shaking || !wanted || show.stage !== 'road' || road.busy) return;
    const back = (peeking = Object.assign({}, road.eye)), me = life;
    changed();
    sound.whoosh(0.08);
    await road.fly(road.far, 0.8);
    await pause(PEEK - 800);
    if (peeking === back && me === life) await unpeek();
  }

  async function unpeek() {
    const back = peeking;
    if (!back) return;
    peeking = null;
    changed();
    await road.fly(back, 0.6);
  }

  // ---------- Что показываем, пока идёт вечер: см. evening() в game.js ----------

  const stage = {
    minis: () => MINIS.map(({ id }) => id),
    shorts: () => SHORTS.map(({ id }) => id),
    idle: (i) => !online(i),

    keep() {
      kept = JSON.parse(JSON.stringify(Object.assign({}, game, { map: packed })));
      changed();
    },

    async round() {
      const fresh = game.round === 1 && game.turn === 0;
      onRoad();
      turn = -1;
      doing = 'look';
      showFolk();
      say(fresh ? t('Вечер игр') : t('Раунд {n}', { n: game.round }), fresh ? t('Кто соберёт больше всех монет?') : standings());
      changed();
      sound.whoosh(0.07);
      await road.fly(road.far);
      if (fresh) await arrive();
      await pause(fresh ? 1500 : 1900);
    },

    /** Кого нет на связи, того недолго ждём, а потом ходит следующий. */
    async away(i) {
      if (online(i)) return false;
      turn = i;
      doing = 'look';
      showFolk();
      say(names[i], t('Не в сети, ждём'), hues[i]);
      changed();
      for (let k = 0; k < 8; k++) {
        await pause((WAIT.away * 1000) / 8);
        if (online(i)) return false;
      }
      return true;
    },

    async begin(i) {
      onRoad();
      turn = i;
      doing = 'fly';
      sound.mood = game.men.some((man) => !man.place && togo(game, man) < 9) ? 2 : 1; // до финиша рукой подать — напряжённее
      dice = game.men[i].two ? 2 : 1;
      rolled = [];
      showFolk();
      tellStatus();
      changed();
      sound.next();
      const { x, y } = road.men()[i];
      await road.fly({ x, y });
      road.leap(i, [x, y], { time: 0.36, high: 0.5 });
    },

    async roll(i, n, why) {
      dice = n;
      doing = 'ready';
      rolled = [];
      showFolk();
      const spots = palm(), space = room();
      hand.show(false);
      stow(i);
      hand.plan(which(), space, spots); // заранее: на телевизоре это долго
      await want(i, 'roll', WAIT.roll, { why, dice: n });
      if (shaking) shaking(true);
      await unpeek();
      const values = which().map(() => fairValue());
      doing = 'roll';
      tellStatus();
      changed();
      hand.show(true);
      which().forEach((k) => hand.put(k, Object.assign({ size: 1, q: hand.turn(k) }, spots[k])));
      sound.whoosh(0.1, panAt(center(folk.children[i].getBoundingClientRect()).x));
      await hand.toss(which(), values, space, which().map(() => mouth(i)));
      rolled = values;
      changed();
      if (values.includes(6)) sound.six();
      await pause(why ? 700 : 260);
      const { x, y } = road.men()[i], over = road.spot(x, y, 1.4), to = why ? mouth(i) : Object.assign(view.spotAt(over.x, over.y), { size: TINY });
      which().forEach((k) => hand.fly(k, to, { time: 0.34, height: 1, twirl: 1 }));
      await pause(300);
      hand.show(false);
      view.draw({ dice: [] });
      if (!why) {
        doing = 'walk';
        countDown(values.reduce((sum, value) => sum + value, 0));
        pop(steps.firstChild ? steps : steps, 1);
        road.follow({ i });
      }
      return values;
    },

    async ask(i, question) {
      doing = 'ask';
      const { kind } = question;
      let data = {}, answers = 2;
      if (kind === 'fork') {
        const { ways, more } = question;
        answers = ways.length;
        data = { ways: ways.map(({ cell, lane }) => [cell, lane]), more };
        showWays(i, ways, more);
      } else if (kind === 'game') {
        answers = question.options.length;
        data = { options: question.options };
        offer(question.options);
      } else if (kind !== 'guess') {
        answers = question.rivals.length;
        data = { rivals: question.rivals };
        folk.childNodes.forEach((seat, k) => seat.classList.toggle('dull', k !== i && !question.rivals.includes(k)));
      }
      burn(WAIT.ask);
      const answer = await want(i, kind, WAIT.ask, data);
      await unpeek();
      wipe();
      hideEvent(kind !== 'guess' && kind !== 'victim');
      folk.childNodes.forEach((seat) => seat.classList.remove('dull'));
      doing = 'walk';
      tellStatus();
      if (kind === 'fork') road.follow({ i });
      changed();
      return Number.isInteger(answer) && answer >= 0 && answer < answers ? answer : kind === 'fork' ? 0 : Math.floor(random(0, answers));
    },

    async hop(i, more, back) {
      doing = 'walk';
      road.follow({ i });
      const { at } = game.men[i], [x, y] = spotOf(at), last = more === 0;
      settle(i);
      const total = rolled.reduce((sum, value) => sum + value, 0) || more + 1;
      await road.leap(i, last ? standOf(i) : [x, y], { time: 0.3 });
      if (counted) countDown(more);
      sound.step(back ? more : Math.max(1, total - more), total, panAt(road.spot(x, y).x));
    },

    async land(i) {
      countDown(0);
      changed();
      const { at } = game.men[i], kind = game.map.kinds[at], quiet = kind === 'plain' || kind === 'fork';
      const words = { again: () => t('Ещё бросок!'), ahead: () => t('Вперёд!'), behind: () => t('Назад!') }[kind];
      settle();
      if (!quiet) mark(spotOf(at), 'pulse');
      if (words) {
        const { x, y } = road.men()[i];
        float(road.spot(x, y, 1.5), words(), kind !== 'behind');
        if (kind === 'behind') sound.wrong();
        else sound.gain(200, 0);
      }
      await pause(quiet ? 420 : words ? 800 : 260);
      wipe();
    },

    async coins(list, why) {
      const real = list.filter(({ sum, saved }) => sum || saved);
      note = { n: note.n + 1, sums: ids.map((id, i) => (list.find((one) => one.i === i) || { sum: 0 }).sum), why };
      const text = why === 'bump' ? `${t('Тут занято! С соседей по 2 монеты')}${rush(game) ? ' · ×2' : ''}` : why === 'toll' ? t('Вход платный') : why === 'chest' ? (real[0].sum > 10 ? t('Сундук за первое место на финише!') : t('И снова финиш! Тоже с наградой')) : why === 'draw' ? t('Ничья: все при своих') : '';
      if (turn >= 0 && text) say(names[turn], text, hues[turn]);
      real.forEach(({ i, sum, saved }) => {
        const seat = folk.children[i], { x, y } = center(seat.getBoundingClientRect()), man = road.men()[i];
        const words = saved ? t('Клевер!') : sum > 0 ? `+${sum}` : `−${-sum}`;
        float({ x, y: y - 9 * u() }, words, saved || sum > 0);
        if (i === turn) {
          const spot = road.spot(man.x, man.y, 1.5);
          float(spot, words, saved || sum > 0);
          if (sum > 0) fx.pop(spot.x, spot.y, { count: 14, power: 0.35, life: 0.9 });
        }
        pop(seat.children[1], 300);
      });
      const best = Math.max(0, ...real.map(({ sum }) => sum));
      if (best) for (let k = 0; k < Math.min(5, best); k++) timers.push(setTimeout(() => sound.coin(0, k), k * 85));
      else if (real.some(({ sum }) => sum < 0)) sound.wrong();
      showFolk();
      changed();
      await pause(why === 'draw' || text ? 1500 : real.length > 1 ? 1200 : 900);
      hideEvent();
      tellStatus();
    },

    async card(i, id, other) {
      doing = 'card';
      changed();
      const words = CARD_TEXTS[id], [art, title, text] = event.children;
      art.innerHTML = pictureOf(id);
      title.textContent = words.title();
      text.textContent = words.text({ name: names[i], other: other === null ? '' : names[other] });
      event.className = `event${rush(game) ? ' double' : ''}`;
      squeeze(title);
      sound.card();
      if (!calm) event.animate([{ transform: 'perspective(900px) translateY(20%) rotateY(-90deg) scale(0.7)' }, { transform: 'perspective(900px) translateY(0) rotateY(8deg) scale(1.03)', offset: 0.7 }, { transform: 'perspective(900px) translateY(0) rotateY(0deg) scale(1)' }], { duration: 480, easing: 'ease-out' });
      event.dataset.id = id;
      changed();
      await pause(2300);
      if (!['guess', 'thief', 'saving'].includes(id)) hideEvent();
    },

    async item(i, id) {
      const { x, y } = center(folk.children[i].getBoundingClientRect());
      sound.gain(300, 0);
      showFolk();
      changed();
      fx.pop(x, y, { count: 12, power: 0.3, life: 0.9 });
      pop(folk.children[i].children[1], 320);
      await pause(900);
    },

    /** Фишки перелетают: издалека, чтобы было видно, кто куда. */
    async fly(list, id) {
      hideEvent();
      doing = 'look';
      changed();
      await road.fly(road.far);
      if (id === 'quake') {
        quake(road.box);
        sound.thud(1);
      } else sound.whoosh(0.16);
      await Promise.all(game.men.map((man, i) => {
        const [x, y] = standOf(i), moved = list.includes(i);
        return road.leap(i, [x, y], { time: moved ? 0.9 : 0.25, high: moved ? (id === 'quake' ? 0.6 : 2.6) : 0.1, spin: moved && id === 'swap' ? 1 : 0 });
      }));
      sound.land(0);
      await pause(700);
    },

    /** Круг позади: фишка на старте, и ход идёт дальше. first — раньше всех. */
    async lap(i, first) {
      const { x, y } = road.men()[i], over = road.spot(x, y, 1);
      say(names[i], first ? t('Круг позади — раньше всех!') : t('Круг позади!'), hues[i]);
      showFolk();
      changed();
      sound.gain(500, 0);
      fx.pop(over.x, over.y, { count: 34, power: 0.6 });
      await road.leap(i, [x, y], { time: 0.6, high: 1.1, spin: 1 });
      await pause(300);
    },

    /** Кто-то начал последний круг: дальше все монеты вдвойне. */
    async rush() {
      const who = turn, { x, y } = road.men()[who];
      turn = -1;
      doing = 'look';
      say(t('Пошёл последний круг!'), t('Теперь все монеты вдвойне'));
      showFolk();
      changed();
      sound.last();
      await road.fly(road.far);
      pop(twice, 420);
      await pause(2400);
      turn = who;
      doing = 'walk';
      showFolk();
      tellStatus();
      changed();
      await road.fly({ x, y });
    },

    async finish(i) {
      const [x, y] = spotOf(game.map.length), { x: sx, y: sy } = road.spot(x, y, 1);
      say(names[i], t('На финише!'), hues[i]);
      sound.win();
      fx.pop(sx, sy, { count: 60, power: 0.8 });
      fx.rain(2.2);
      road.leap(i, standOf(i), { time: 0.8, high: 1.4, spin: 1 });
      await pause(1500);
    },

    async contest(id, who, { why, by, short, double }) {
      const def = findMini(id), duel = why === 'duel';
      doing = '';
      hideEvent();
      say('');
      countDown(0);
      if (by !== null) {
        // Камера ныряет в клетку.
        const { x, y } = road.men()[by];
        sound.rise(0.3);
        road.fly({ x, y, zoom: 2.4 }, 0.5);
        await pause(260);
      }
      sound.whoosh(0.12);
      if (duel) show.seat(who.map((i) => ({ id: ids[i], name: names[i], hue: hues[i] })));
      root.classList.toggle('dueling', duel);
      hand.show(false);
      const fast = rush(game) && why !== 'last';
      const kind = duel ? t('Дуэль на {n} монет', { n: DUEL * (fast ? 2 : 1) }) : why === 'last' ? t('Последняя игра: монеты вдвойне!') : `${why === 'gather' || why === 'party' ? t('Общий сбор!') : t('Выбирает {name}', { name: names[by] })}${double ? ' · ×2' : ''}`;
      if (!(await show.introduce(def, { kind, draw: by === null }))) throw HALT;
      const places = await show.play();
      if (!places) throw HALT;
      if (duel) {
        show.clear();
        root.classList.remove('dueling');
        await back();
      }
      return places;
    },

    async prizes(id, places, done, before) {
      result = { places, gains: done.map(({ sum }) => sum) };
      await show.board({ title: findMini(id).title(), sum: t('Монеты'), places, gains: result.gains, was: before, totals: before.map((coins, i) => coins + result.gains[i]), loud: findMini(id).short ? 300 : 700 });
      result = { places: [], gains: [] };
      await back();
    },

    async last() {
      onRoad();
      turn = -1;
      doing = 'look';
      showFolk();
      say(t('Дорога пройдена!'), t('Осталась последняя игра: монеты вдвойне'));
      changed();
      sound.last();
      await road.fly(road.far);
      await pause(2600);
    },

    async medals(list) {
      onRoad();
      say('');
      enter('medals');
      changed();
      card.className = 'card awards open';
      card.innerHTML = `<h1></h1><ul>${list.map(() => '<li class="away"><i></i><p><b></b><span></span></p><em></em></li>').join('')}</ul>`;
      card.children[0].textContent = t('Награды вечера');
      const before = game.men.map(({ coins }, i) => coins - 5 * list.filter(({ who }) => who.includes(i)).length);
      const put = () => folk.childNodes.forEach((seat, i) => {
        const el = seat.querySelector('.value b');
        if (el) el.textContent = format(before[i]);
      });
      put();
      for (let k = 0; k < list.length; k++) {
        const { id, who, value } = list[k], row = card.children[1].children[k], [icon, text, prize] = row.children;
        await pause(k ? 1500 : 900);
        icon.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 2.4l2.9 6.2 6.8.8-5 4.6 1.3 6.7-6-3.3-6 3.3 1.3-6.7-5-4.6 6.8-.8z" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>';
        text.children[0].textContent = MEDAL_TEXTS[id].title();
        text.children[1].textContent = MEDAL_TEXTS[id].text(value);
        row.classList.remove('away');
        pop(row, 360);
        sound.tick(1, k);
        await pause(1100);
        prize.textContent = `${who.map((i) => names[i]).join(', ')} +5`;
        prize.className = `hue-${hues[who[0]]}`;
        squeeze(prize);
        pop(prize, 320);
        sound.gain(400, 0);
        who.forEach((i) => {
          before[i] += 5;
          const { x, y } = center(folk.children[i].getBoundingClientRect());
          float({ x, y: y - 9 * u() }, '+5', true);
          fx.pop(x, y, { count: 18, power: 0.4 });
        });
        put();
      }
      await pause(list.length ? 2400 : 300);
    },

    async over() {
      say('');
      root.classList.add('ended');
      const big = ranks(game).slice(0, 3);
      show.podium(game.men.map(({ coins }) => coins), (coins) => plural('{n} монета|{n} монеты|{n} монет', coins), t('Абсолютная победа!'), (step, i) => {
        const idol = portrait(i, (big.indexOf(i) === 0 ? 10 : 8.5) * u());
        idol.className = 'idol';
        step.prepend(idol);
      });
    },
  };

  /** Снова дорога: после мини-игры или в начале. */
  function onRoad() {
    if (show.stage === 'road') return;
    enter('road');
    card.classList.add('away'); // остальные классы нужны, пока карточка тает
    if (folk.children.length !== ids.length || !folk.querySelector('.idol')) seatAll();
    folk.childNodes.forEach((seat) => (seat.dataset.mood = ''));
    road.aim();
    road.wake();
  }

  /** Мини-игра кончилась: камера выныривает и показывает, кто где. */
  async function back() {
    onRoad();
    doing = 'look';
    showFolk();
    changed();
    road.stand(Object.assign({}, road.far, { zoom: road.far.zoom * 0.82 }));
    await road.fly(road.far, 0.7);
  }

  /** Кто впереди: для строки в начале круга. */
  function standings() {
    const [first] = ranks(game), best = game.men.map((man, i) => i).filter((i) => rankOf(game, i) === 1);
    return best.length > 1 ? '' : t('Впереди {name}: {coins}', { name: names[first], coins: plural('{n} монета|{n} монеты|{n} монет', game.men[first].coins) });
  }

  function hideEvent(all = true) {
    if (!all || event.classList.contains('away')) return;
    event.classList.add('away');
    event.dataset.id = '';
  }

  /** Развилка: стрелки по дорогам и кружки там, куда попадёшь. */
  function showWays(i, ways, more) {
    const here = spotOf(game.men[i].at), seen = [here];
    ways.forEach((way, k) => {
      const [x, y] = spotOf(way.cell), angle = Math.atan2(y - here[1], x - here[0]), cells = reach(game.map, game.men[i].at, more, way, goesOn(i)), goal = spotOf(cells[cells.length - 1]);
      mark([here[0] + 0.56 * Math.cos(angle), here[1] + 0.56 * Math.sin(angle)], `arrow ${WAYS[k]}`, '<svg viewBox="-50 -50 100 100"><path d="M-30-34 34 0l-64 34 14-34z"/></svg>', angle, true);
      mark(goal, `goal ${WAYS[k]}`, '', 0, true);
      seen.push(goal);
    });
    const xs = seen.map(([x]) => x), ys = seen.map(([, y]) => y), wide = Math.max(...xs) - Math.min(...xs), tall = Math.max(...ys) - Math.min(...ys);
    road.follow({ x: (Math.max(...xs) + Math.min(...xs)) / 2, y: (Math.max(...ys) + Math.min(...ys)) / 2, zoom: Math.min(1, 7.5 / (wide + 2), 3.6 / (tall + 1.6)) });
  }

  /** Три игры на выбор: на телевизоре их видят все. */
  function offer(options) {
    const [art, title, text] = event.children;
    art.innerHTML = '';
    title.textContent = t('Во что играем?');
    text.innerHTML = options.map((id) => `<b class="${findMini(id).short ? 'short' : ''}">${findMini(id).title()}</b>`).join('');
    event.className = 'event menu';
    event.dataset.id = 'game';
    pop(event, 320);
    sound.card();
  }

  /** Фигурки сыплются на старт. */
  async function arrive() {
    game.men.forEach((man, i) => road.put(i, standOf(i)));
    road.men().forEach((one) => (one.fade = 0));
    for (let i = 0; i < ids.length; i++) {
      const one = road.men()[i];
      road.animate(0.34, (k) => {
        one.fade = Math.min(1, k * 4);
        one.up = calm ? 0 : 5 * (1 - k * k);
        if (k === 1) sound.land(random(-0.3, 0.3));
      });
      await pause(calm ? 0 : 130);
    }
    await pause(420);
  }

  // ---------- Выбор фигурок ----------

  async function cast(me) {
    enter('cast');
    shapes = ids.map(() => '');
    idols = [];
    seatAll();
    folk.childNodes.forEach((seat) => (seat.children[1].textContent = ''));
    card.className = 'card casting open';
    card.innerHTML = `<h1></h1><div class="shelf">${FIGURES.map(() => '<div><i></i><b class="name"></b></div>').join('')}</div>`;
    card.children[0].textContent = t('Выбирайте фигурки на телефонах');
    squeeze(card.children[0]);
    FIGURES.forEach((shape, k) => card.children[1].children[k].children[0].append(portrait(0, 11 * u(), 'snow', shape)));
    pop(card, 380);
    changed();
    burn(WAIT.cast);
    await new Promise((done) => {
      const timer = setTimeout(done, WAIT.cast * 1000);
      cast.done = () => {
        clearTimeout(timer);
        done();
      };
    });
    cast.done = null;
    if (me !== life) throw HALT;
    burn(0);
    // Кто не выбрал, тому достанется любая из оставшихся.
    const left = shuffle(FIGURES.filter((shape) => !shapes.includes(shape)));
    shapes.forEach((shape, i) => !shape && take(i, left.pop()));
    changed();
    await pause(1300);
    if (me !== life) throw HALT;
  }

  function take(i, shape) {
    if (show.stage !== 'cast' || shapes[i] || shapes.includes(shape) || !FIGURES.includes(shape)) return;
    shapes[i] = shape;
    const place = card.children[1].children[FIGURES.indexOf(shape)];
    place.className = `hue-${hues[i]} taken`;
    place.children[0].textContent = '';
    place.children[0].append(portrait(i, 11 * u()));
    place.children[1].textContent = names[i];
    squeeze(place.children[1]);
    pop(place, 340);
    sound.mark(true, shapes.filter(Boolean).length);
    changed();
    if (cast.done && shapes.every((one, k) => one || !online(k))) cast.done();
  }

  // ---------- Вход, выход и телефоны ----------

  /** Начать или продолжить вечер. */
  async function run(saved) {
    const me = ++life;
    kept = saved || null; // до первого хода запись та же: и сейчас могут выключить
    root.classList.remove('ended', 'dueling');
    wipe();
    turn = -1;
    peeking = shaking = wanted = null;
    // Вечер убрали или начали заново: всё, что ещё шло, дальше не идёт.
    const mine = {};
    Object.keys(stage).forEach((name) => {
      const fn = stage[name];
      mine[name] = ['minis', 'shorts', 'idle', 'keep'].includes(name) ? fn : async (...args) => {
        if (me !== life) throw HALT;
        const out = await fn(...args);
        if (me !== life) throw HALT;
        return out;
      };
    });
    try {
      if (saved) game = Object.assign(JSON.parse(JSON.stringify(saved)), { map: unpack(saved.map) });
      else {
        game = null;
        packed = '';
        await cast(me);
        const { length, laps, ring } = planFor(ids.length, size);
        game = newGame(makeMap(length, ids.length, Math.random, ring), ids.length, laps);
      }
      packed = pack(game.map);
      idols = [];
      enter('road');
      card.classList.add('away');
      road.lay(game.map);
      road.cast(ids.map((id, i) => ({ shape: shapes[i], hue: hues[i], name: names[i] })));
      seatAll();
      game.men.forEach((man, i) => road.put(i, standOf(i)));
      road.stand(Object.assign({}, road.far, { zoom: road.far.zoom * 0.8 }));
      await evening(game, mine);
    } catch (error) {
      if (error !== HALT) throw error;
    }
  }

  return {
    start({ players, options, saved }) {
      view.draw({ dice: [] });
      size = options.length;
      ids = saved ? saved.ids : players.map(({ id }) => id);
      names = saved ? saved.names : players.map(({ name }) => name);
      shapes = saved ? saved.shapes : [];
      hues = ids.map((id, i) => HUES[i % HUES.length]);
      return run(saved && saved.game);
    },

    people(list) {
      people = list;
      show.people(list);
      if (!ids.length) return;
      showFolk();
      hasten();
      tellStatus();
      if (cast.done && shapes.every((one, k) => one || !online(k)) && shapes.some(Boolean)) cast.done();
    },

    act(person, what, leads) {
      const i = ids.indexOf(person.id);
      if (i < 0) return;
      if (what.do === 'figure') take(i, what.id);
      else if (what.do === 'go' && leads) show.go(what.at);
      else if (what.do === 'map') peek();
      else if (what.do === 'hold' && i === turn) hold(Boolean(what.on));
      else if (what.do === 'answer') {
        if (wanted && wanted.who === i && wanted.n === what.at) wanted.answer(what.k);
      } else if (what.do === 'again' && show.stage === 'over' && leads) {
        names = ids.map((id, k) => (people.find((one) => one.id === id) || { name: names[k] }).name);
        fx.clear();
        run();
      } else if (what.do === 'fire' && show.stage === 'over' && rankOf(game, i) === 1) show.salute(person, what);
      else show.act(person, what);
    },

    keys: show.keys,

    state() {
      if (!ids.length) return null;
      const men = game ? game.men : ids.map(() => ({ at: 0, lap: 0, coins: 0 }));
      return Object.assign(show.state(), {
        phase: show.stage === 'over' ? 'over' : 'play',
        places: result.places, gains: result.gains,
        party: {
          ids, names, hues, shapes,
          map: packed,
          at: men.map(({ at }) => at), lap: men.map(({ lap }) => lap), laps: game ? game.laps : 1, rush: Boolean(game && rush(game)), coins: men.map(({ coins }) => coins), pockets: men.map(({ two, charm }) => (two ? 2 : 0) + (charm ? 1 : 0)), ends: men.map(({ place }) => place || 0),
          round: game ? game.round : 0, turn, doing, dice, rolled, more: counted, hold: Boolean(shaking), nudged, peek: Boolean(peeking), note,
          card: event.classList.contains('away') ? '' : event.dataset.id,
          ask: wanted && Object.assign({ n: wanted.n, who: wanted.who, kind: wanted.kind, until: wanted.until }, wanted.data),
          medals: game ? game.medals : [],
        },
      });
    },

    save: () => ({ ids, names, shapes, game: kept }),

    relabel() {
      if (show.stage === 'cast') {
        card.children[0].textContent = t('Выбирайте фигурки на телефонах');
        squeeze(card.children[0]);
      }
      if (!game) return;
      road.fit();
      showFolk();
      show.relabel();
      tellStatus();
    },

    seat: (id) => Array.from(folk.children)[folk.children.length === ids.length ? ids.indexOf(id) : show.state().ids.indexOf(id)],
    /** Помидоры летят в того, чей ход, а потом — в того, кто впереди. */
    target: () => (game ? ids[turn >= 0 ? turn : ranks(game)[0]] : ''),

    layout() {
      show.layout();
      if (!game) return;
      road.fit();
      if (event.dataset.id) squeeze(event.children[1]);
      idols = [];
      if (show.stage === 'road') seatAll();
    },

    async stop(home) {
      life++;
      timers.forEach(clearTimeout);
      timers = [];
      if (cast.done) cast.done();
      if (wanted) wanted.answer(null);
      if (shaking) shaking(true);
      wipe();
      burn(0);
      say('');
      countDown(0);
      hideEvent();
      hand.show(false);
      road.stop();
      road.cast([]);
      show.stop();
      fx.clear();
      game = kept = null;
      packed = '';
      ids = [];
      idols = [];
      root.classList.remove('ended', 'dueling');
      view.draw({ dice: [] });
      return { q: null, aim: home };
    },
  };
}
