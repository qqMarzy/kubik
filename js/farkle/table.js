// Стол Фаркла: игроки по кругу, кубики и весь ход партии.
//
// Кнопок здесь нет: столом управляет тот, кто его открыл. Когда телефон один на всех,
// это screen.js, а на телевизоре — tv.js, и нажимают там на телефонах игроков.

import { HALF } from '../dice/physics.js';
import { createHandful } from '../dice/handful.js';
import { fairValue } from '../dice/throw.js';
import { smooth } from '../dice/math.js';
import { match } from '../dice/toss.js';
import { DICE, canRoll, canTake, diceLeft, endTurn, leaders, newGame, pickScore, pot, roll } from './game.js';
import { bustPhrase } from './words.js';
import { format, t } from '../lang.js';
import { CROWN } from '../art.js';
import { fx } from '../fx.js';
import { center, count, soar, squeeze } from '../motion.js';
import { panAt, sound } from '../sound/sound.js';

const ALL = Array.from({ length: DICE }, (_, i) => i);
const FAR = 20; // камера дальше, чем на главном экране: стол большой, а кубики маленькие
const TINY = 0.04; // такого размера кубик, когда ныряет в плитку игрока
const TENSE = [500, 1000]; // с какой ставки музыка напрягается, а с какой почти замолкает
const TIRED = 9000; // мс: дольше кубики в руке не трясут, даже если телефон пропал
const SPARK = 8, TAIL = 0.046; // из скольких звеньев огонёк, который бежит по кругу, и какую часть круга он занимает

const $ = (id) => document.getElementById(id);
const random = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);

/**
 * root — весь экран, ring — место для круга игроков, kept — для отложенных кубиков,
 * purse — откуда вылетают забранные очки; makeSeat(i) — плитка игрока: имя и очки;
 * biggest — предел ширины кубика в пикселях;
 * pads — у каждого свой телефон, и до броска кубики не на столе, а там;
 * onChange() — партия или замок изменились: пора обновить кнопки и сохранить.
 */
export function createTable({ view, calm, root, ring, kept, purse, makeSeat, biggest, pads = false, onChange }) {
  ring.innerHTML = `
    <svg class="track" aria-hidden="true">
      <path class="line"/>
      <path class="arrows"/>
    </svg>
    <div class="spark" aria-hidden="true">${'<i></i>'.repeat(SPARK)}</div>
    <ol class="seats"></ol>
    <div class="middle"></div>
    <ol class="seats back"></ol>`;
  const [track, spark, above, middle, below] = ring.children;
  const stamp = $('stamp');
  const spoken = $('spoken');
  const hand = createHandful(view, DICE, { calm });

  let game = null; // null — партии ещё нет
  let event = null; // чем закончился прошлый ход: { who, what: 'take', 'bust' или 'skip', points }
  let held = []; // какие кубики отложены
  let thrown = []; // какие кубики лежат после броска, в том же порядке, что game.roll
  let locked = true; // кубики летят, нажимать нельзя
  let secret = false; // бросок ещё в воздухе: что выпадет, уже решено, но говорить рано
  let stale = false; // экран изменился, пока кубики летели: их нужно переставить
  let life = 0; // меняется при уходе с экрана: старые анимации больше ничего не трогают
  let skip = null; // касание во время «Фаркл!» пропускает паузу
  let aim = { x: 0, y: 0, unit: 60, far: FAR };
  let room = { x0: -3, x1: 3, z0: -3, z1: 3 };
  let table = { left: 0, right: 0, top: 0, bottom: 0 };
  let laps = [];
  let loop = null; // размеры линии вокруг стола
  let finale = false; // последний круг уже объявлен
  let shaking = null; // игрок трясёт кубики в своём телефоне: как это прекратить

  const nameOf = (i) => game.players[i].name;
  const say = (text) => (spoken.textContent = text);

  // ---------- Игроки по кругу ----------

  const seats = () => Array.from(above.children).concat(Array.from(below.children));
  const upper = (count) => Math.ceil(count / 2);

  function seatPlayers(count) {
    above.textContent = below.textContent = '';
    for (let i = 0; i < count; i++) {
      const seat = makeSeat(i);
      seat.insertAdjacentHTML('beforeend', CROWN);
      (i < upper(count) ? above : below).append(seat);
    }
  }

  /** Линия через всех игроков со стрелками: в какую сторону идёт ход. */
  function drawTrack() {
    const box = ring.getBoundingClientRect();
    const mid = (row) => center(row.getBoundingClientRect()).y - box.top;
    const edge = Math.max(11, aim.unit * 0.17), r = Math.max(28, aim.unit * 0.42), tip = Math.max(6, aim.unit * 0.09);
    const x0 = edge, x1 = box.width - edge, y0 = mid(above), y1 = mid(below);
    const arc = (x, y) => `A${r} ${r} 0 0 1 ${x} ${y}`;
    const line = `M${x0 + r} ${y0}H${x1 - r}${arc(x1, y0 + r)}V${y1 - r}${arc(x1 - r, y1)}H${x0 + r}${arc(x0, y1 - r)}V${y0 + r}${arc(x0 + r, y0)}Z`;
    const [path, arrows] = track.children;
    path.setAttribute('d', line);
    const my = (y0 + y1) / 2;
    arrows.setAttribute('d', `M${x1 - tip} ${my - tip * 0.67}l${tip} ${tip * 1.17} ${tip}-${tip * 1.17}M${x0 - tip} ${my + tip * 0.67}l${tip}-${tip * 1.17} ${tip} ${tip * 1.17}`);

    // Где на этой линии сидит каждый игрок, в тысячных долях круга.
    const width = x1 - x0 - 2 * r, height = y1 - y0 - 2 * r, bend = (Math.PI * r) / 2;
    const total = 2 * (width + height) + 4 * bend;
    loop = { x0, x1, y0, y1, r, width, height, bend, total };
    const top = upper(seats().length);
    laps = seats().map((seat, i) => {
      const x = center(seat.getBoundingClientRect()).x - box.left;
      const way = i < top ? x - x0 - r : width + 2 * bend + height + (x1 - r - x);
      return (((way / total) * 1000) + 1000) % 1000;
    });
  }

  /** Место на линии в way пикселях от её начала и поворот линии там, в радианах. */
  function along(way) {
    const { x0, x1, y0, y1, r, width, height, bend, total } = loop;
    const lap = Math.floor(way / total), quarter = Math.PI / 2;
    let left = way - lap * total;
    // Четыре стороны, и за каждой скруглённый угол.
    for (let side = 0; ; side++) {
      const long = side % 2 ? height : width, turn = lap * 4 * quarter + side * quarter;
      const sin = [0, 1, 0, -1][side], cos = [1, 0, -1, 0][side]; // куда смотрит эта сторона
      const cx = side === 0 || side === 1 ? x1 - r : x0 + r, cy = side === 1 || side === 2 ? y1 - r : y0 + r; // середина угла за ней
      if (left < long || (side === 3 && left >= long + bend)) return { x: cx + sin * r - cos * (long - left), y: cy - cos * r - sin * (long - left), turn };
      left -= long;
      if (left < bend) {
        const angle = left / r, a = side * quarter + angle;
        return { x: cx + Math.sin(a) * r, y: cy - Math.cos(a) * r, turn: turn + angle };
      }
      left -= bend;
    }
  }

  /**
   * Огонёк бежит по кругу от игрока a к игроку b. Он из звеньев, и каждое только едет и
   * поворачивается: так телевизору не приходится каждый кадр перерисовывать весь стол.
   */
  function runLap(a, b) {
    if (calm) return;
    const { total } = loop, link = (total * TAIL) / SPARK, frames = 20;
    const from = (laps[a] / 1000) * total, to = ((laps[b] > laps[a] ? laps[b] : laps[b] + 1000) / 1000) * total;
    Array.from(spark.children, (el, i) => {
      el.style.width = `${link * 1.5}px`;
      const back = (i - (SPARK - 1) / 2) * link;
      el.animate(Array.from({ length: frames + 1 }, (_, f) => {
        const k = f / frames, { x, y, turn } = along(from + (to - from) * smooth(k) + back + total);
        return { transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%) rotate(${turn.toFixed(3)}rad)`, opacity: Math.min(1, k * 5, (1 - k) * 5) };
      }), 750);
    });
  }

  /** Плитка вздрагивает: кубики прилетели к игроку в телефон. */
  function gulp(i) {
    if (calm) return;
    seats()[i].animate(
      [{ transform: 'scale(1.05)' }, { transform: 'scale(1.14)', offset: 0.4 }, { transform: 'scale(1.05)' }],
      { duration: 280, easing: 'ease-out' }
    );
  }

  /** Имена, очки и чей ход. */
  function showSeats() {
    const { phase, turn } = game;
    const over = phase === 'over';
    const best = leaders(game);
    const staked = phase === 'choose' && !locked ? pot(game) : game.bank;
    seats().forEach((seat, i) => {
      const [name, points] = seat.children;
      seat.classList.toggle('turn', over ? best.includes(i) : i === turn);
      seat.classList.toggle('won', over && best.includes(i));
      seat.setAttribute('aria-current', !over && i === turn ? 'step' : 'false');
      if ('value' in name) name.value = nameOf(i);
      else if (name.textContent !== nameOf(i)) {
        name.textContent = nameOf(i);
        squeeze(name);
      }
      if (!points.children[0].counting) points.children[0].textContent = format(game.players[i].score);
      points.children[1].textContent = i === turn && staked && !over ? `+${format(staked)}` : '';
    });
    middle.classList.toggle('off', phase === 'choose' || phase === 'bust' || (locked && phase === 'ready'));
  }

  // ---------- Стол ----------

  function layout() {
    const box = ring.getBoundingClientRect();
    if (!box.width) return;
    const left = box.left + 18, right = box.right - 18;
    const top = above.getBoundingClientRect().bottom + 8;
    const unit = clamp(Math.min((right - left) / 6.2, (below.getBoundingClientRect().top - 6 - top) / 6.4), 26, biggest);
    // На телевизоре места много: кубики не подкатываются вплотную к плиткам.
    const bottom = below.getBoundingClientRect().top - 6 - (pads ? unit * 0.35 : 0);
    table = { left, right, top, bottom };
    // На широком экране края далеко от стола: отходим дальше, чтобы кубики там не косило.
    const { width, height } = root.getBoundingClientRect();
    const far = Math.max(FAR, (Math.hypot(width, height) / unit) * (pads ? 1.9 : 1.3));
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
    if (!game) place(slots(DICE), ALL);
    else if (game.phase === 'over') place(spotsAt(leaders(game)[0] || 0), ALL);
    else if (game.phase === 'ready') place(homes(game.turn), ALL);
    else {
      place(slots(held.length), held);
      for (const die of thrown) {
        const { x, z } = hand.look(die);
        hand.put(die, { x: clamp(x, room.x0 + 0.6, room.x1 - 0.6), z: clamp(z, room.z0 + 0.6, room.z1 - 0.6), q: hand.turn(die) });
      }
    }
    hand.redraw();
    onChange();
  }

  const place = (spots, which) => which.forEach((die, i) => hand.put(die, Object.assign({ q: hand.turn(die) }, spots[i])));

  /** Шесть мест для кубиков перед игроком i: он бросает со своей стороны. */
  function spotsAt(i) {
    const seat = center(seats()[i].getBoundingClientRect());
    const { unit } = aim;
    const x = clamp(seat.x, table.left + unit * 1.85, table.right - unit * 1.85);
    const y = i < upper(seats().length) ? table.top + unit * 1.4 : table.bottom - unit * 1.5;
    const spot = view.spotAt(x, y, HALF);
    return ALL.map((k) => ({ x: spot.x + ((k % 3) - 1) * 1.17, z: spot.z + (Math.floor(k / 3) - 0.5) * 1.17 }));
  }

  /** Вход в телефон игрока i — его плитка: туда кубики ныряют, оттуда вылетают. */
  function mouth(i) {
    const seat = center(seats()[i].getBoundingClientRect());
    const spot = view.spotAt(seat.x, seat.y);
    return ALL.map((k) => ({ x: spot.x + ((k % 3) - 1) * 0.4, z: spot.z + (Math.floor(k / 3) - 0.5) * 0.3, size: TINY }));
  }

  /** Где кубики, пока игрок i не бросил. */
  const homes = (i) => (pads ? mouth(i) : spotsAt(i));

  /** Места в ряду отложенных кубиков; их размер задаёт css. */
  function slots(count) {
    if (kept.querySelectorAll('i').length !== count) {
      kept.innerHTML = '<i></i>'.repeat(count) + (game && count ? '<b></b>' : '');
    }
    const sum = kept.querySelector('b');
    if (sum) sum.textContent = format(game.bank);
    return Array.from(kept.querySelectorAll('i'), (slot) => {
      const rect = slot.getBoundingClientRect();
      const { x, y } = center(rect);
      const size = rect.width / 1.13 / aim.unit;
      const spot = view.spotAt(x, y, HALF * size);
      // Ближе к камере всё крупнее — делаем поправку, чтобы ряд был ровным.
      return Object.assign({ size: (size * aim.unit) / view.toScreen(spot.x, HALF * size, spot.z).size }, spot);
    });
  }

  /** Все кубики перелетают на места spots, пути не пересекаются. */
  function gather(spots, { time = 0.52, height = 1.6, stagger = 0.04, tilt = 4 } = {}) {
    const order = match(ALL.map((i) => hand.look(i)), spots);
    return Promise.all(ALL.map((i) => hand.fly(
      i,
      Object.assign({ size: 1, angle: random(-tilt, tilt) }, spots[order[i]]),
      { delay: i * stagger, time, height }
    )));
  }

  function shelve(which) {
    const spots = slots(held.length);
    return Promise.all(held.map((die, i) => {
      const fresh = which.includes(die);
      return hand.fly(die, Object.assign({ angle: 0 }, spots[i]), { time: fresh ? 0.42 : 0.3, height: fresh ? 1.3 : 0.1 });
    }));
  }

  function unmark() {
    for (const i of ALL) {
      hand.mark(i, false);
      hand.dim(i, false);
    }
  }

  /** Надпись в середине отодвигается от кубиков, что лежат перед игроком i. */
  function title(big, small, i) {
    middle.textContent = '';
    const h2 = document.createElement('h2'), p = document.createElement('p');
    h2.textContent = big;
    p.textContent = small;
    middle.append(h2, p);
    const away = pads && game.phase !== 'over' ? 0 : i < upper(seats().length) ? 0.6 : -0.6;
    root.style.setProperty('--aside', `calc(var(--die-width) * ${away})`);
  }

  // ---------- Ход партии ----------

  /** Сыграли все шесть: можно бросить их снова. */
  const cleared = () => canTake(game) && diceLeft(game) === DICE;

  /** Музыка следит за игрой: чем больше на кону, тем напряжённее. */
  function feel() {
    if (!game || game.phase === 'over') {
      sound.mood = 0;
      return;
    }
    const stake = game.phase === 'choose' && !secret ? pot(game) : game.bank;
    sound.mood = stake >= TENSE[1] ? 3 : stake >= TENSE[0] || game.last !== null ? 2 : 1;
  }

  /** Плитки и рамки вокруг кубиков с очками — здесь, остальное — дело хозяина стола. */
  function changed() {
    feel();
    if (game) {
      showSeats();
      if (!locked && game.phase === 'choose') {
        thrown.forEach((die, i) => {
          hand.mark(die, game.picked[i]);
          hand.dim(die, pads && !shaking && !game.picked[i]); // издалека так виднее, а в руках эти кубики ещё полетят
        });
      }
    }
    onChange();
  }

  /** Кубики улеглись: можно нажимать. */
  function unlock() {
    locked = false;
    secret = false;
    if (stale) relayout();
    changed();
    foresee();
  }

  /** Пока игрок думает, придумываем, как полетят его кубики. */
  function foresee() {
    if (!game || !canRoll(game)) return;
    if (game.phase === 'ready') hand.plan(ALL, room, pads ? spotsAt(game.turn) : null);
    else if (!cleared()) hand.plan(thrown.filter((_, i) => !game.picked[i]), room);
  }

  function clear() {
    held = [];
    thrown = [];
    kept.innerHTML = '';
  }

  async function begin(names, goal, first) {
    const me = life;
    game = newGame(names, goal, first);
    event = null;
    finale = false;
    locked = true;
    clear();
    unmark();
    changed();
    layout();
    sound.whoosh(0.12);
    await gather(homes(game.turn));
    if (me !== life) return;
    if (pads) gulp(game.turn);
    sound.next();
    unlock();
    say(t('Ходит {name}', { name: nameOf(game.turn) }));
  }

  /** point — где коснулись экрана: оттуда по столу разойдётся волна. */
  async function rollDice(point) {
    if (locked || !game || !canRoll(game)) return;
    letGo(true);
    const me = life;
    const first = game.phase === 'ready';
    const count = diceLeft(game);
    const again = first || count === DICE;
    const picked = first ? [] : thrown.filter((_, i) => game.picked[i]);
    const flying = again ? ALL : thrown.filter((_, i) => !game.picked[i]);
    const values = Array.from({ length: count }, fairValue);

    locked = true;
    secret = true;
    event = null;
    if (point) {
      const spot = view.spotAt(point.x, point.y);
      hand.ripple(spot.x, spot.z);
    }
    // Число уже известно и сохранено: перезагрузка страницы бросок не изменит.
    roll(game, values);
    unmark();
    held = again ? [] : held.concat(picked);
    thrown = flying;
    changed();
    let out = null;
    if (first && pads) {
      out = mouth(game.turn);
      place(spotsAt(game.turn).map((spot) => Object.assign({ size: 1 }, spot)), ALL);
    } else if (!first && again) {
      kept.innerHTML = '';
      const landing = gather(spotsAt(game.turn), { time: 0.4, stagger: 0.02 });
      hand.plan(ALL, room);
      await landing;
      if (me !== life) return;
    } else if (held.length) shelve(picked);
    sound.whoosh(0.07 + 0.015 * flying.length, panAt(center(seats()[game.turn].getBoundingClientRect()).x));
    await hand.toss(flying, values, room, out);
    if (me !== life) return;
    if (game.phase === 'bust') {
      bust();
      return;
    }
    unlock();
    if (cleared()) sound.hot();
    say(`${t('Выпало {n}', { n: values.join(', ') })}. +${format(pickScore(game).points)}`);
  }

  async function takePoints() {
    if (locked || !game || !canTake(game)) return;
    const who = game.turn, points = pot(game), before = game.players[who].score;
    locked = true;
    sound.gain(points);
    flyPoints(points, who, before);
    endTurn(game);
    event = { who, what: 'take', points };
    await passTurn(who);
  }

  async function bust() {
    const me = life, who = game.turn, lost = game.bank;
    secret = false;
    thrown.forEach((die) => hand.dim(die, true));
    say(`${t('Фаркл!')} ${bustPhrase(game)}`);
    sound.bust();
    if (lost) fx.ash(purse.getBoundingClientRect());
    showStamp(t('Фаркл!'), bustPhrase(game));
    onChange();
    await new Promise((done) => {
      skip = done;
      setTimeout(done, pads ? 2300 : 1700);
    });
    skip = null;
    if (me !== life) return;
    stamp.hidden = true;
    endTurn(game);
    event = { who, what: 'bust' };
    await passTurn(who);
  }

  /** Игрок пропал: что было на кону, записываем ему, и ход уходит дальше. */
  async function pass() {
    if (locked || !game || (game.phase !== 'ready' && game.phase !== 'choose')) return;
    if (game.phase === 'choose') {
      await takePoints();
      return;
    }
    const who = game.turn;
    locked = true;
    endTurn(game);
    event = { who, what: 'skip' };
    await passTurn(who);
  }

  /** Ход уходит дальше по кругу, и кубики вместе с ним. */
  async function passTurn(who) {
    const me = life;
    letGo();
    unmark();
    clear();
    const over = game.phase === 'over';
    const opening = !finale && game.last !== null && !over;
    finale = game.last !== null;
    changed();
    const next = over ? leaders(game)[0] || 0 : game.turn;
    sound.whoosh(0.11);
    runLap(who, next);
    await gather(over ? spotsAt(next) : homes(next), { time: 0.6, height: 2 });
    if (me !== life) return;
    if (pads && !over) gulp(next);
    if (over) sound.win();
    else if (opening) sound.last();
    else sound.next();
    unlock();
    say(over ? middle.textContent : t('Ходит {name}', { name: nameOf(game.turn) }));
    if (over && !calm) {
      fx.rain(pads ? 5 : 3.5);
      cheer(spotsAt(next));
    }
  }

  /** Победа: кубики перед победителем дважды подпрыгивают волной. */
  async function cheer(spots) {
    const me = life, order = match(ALL.map((i) => hand.look(i)), spots);
    for (let lap = 0; lap < 2; lap++) {
      if (me !== life || !game || game.phase !== 'over' || locked) return;
      await Promise.all(ALL.map((i) => hand.fly(i, spots[order[i]], { delay: order[i] * 0.07, time: 0.5, height: 2.2, twirl: 1 })));
    }
  }

  function showStamp(big, small) {
    const [b, span] = stamp.children;
    b.textContent = big;
    span.textContent = small;
    stamp.style.left = `${(table.left + table.right) / 2}px`;
    stamp.style.top = `${(table.top + table.bottom) / 2}px`;
    stamp.hidden = false;
    b.animate(
      [
        { transform: 'scale(1.9) rotate(-5deg)', opacity: 0 },
        { transform: 'scale(0.94) rotate(-5deg)', opacity: 1, offset: 0.6 },
        { transform: 'scale(1) rotate(-5deg)', opacity: 1 },
      ],
      { duration: calm ? 1 : 300, easing: 'ease-out', fill: 'forwards' }
    );
  }

  /** Очки летят на плитку игрока, и счёт на ней подрастает. */
  function flyPoints(points, who, before) {
    const score = seats()[who].children[1].children[0];
    score.counting = {}; // пока очки летят, счёт не меняется
    soar(`+${format(points)}`, center(purse.getBoundingClientRect()), center(score.getBoundingClientRect()), aim.unit * 0.6, () => {
      count(score, before, before + points, format);
    });
  }

  /**
   * Кубики в телефоне трясут: плитка игрока дрожит, и слышно, как они стучат. А те, что
   * лежат на столе и полетят снова, подпрыгивают.
   */
  function hold(on) {
    if (Boolean(shaking) === on) return;
    if (!on) {
      letGo();
      changed();
      return;
    }
    const loose = game.phase !== 'choose' ? [] : cleared() ? thrown : thrown.filter((_, i) => !game.picked[i]);
    hand.shake(loose, loose.map((die) => hand.look(die)));
    const seat = seats()[game.turn];
    const pan = panAt(center(seat.getBoundingClientRect()).x);
    const tilt = calm ? null : seat.animate(
      [-1.6, 1.4, -1, 1.7, -1.6].map((angle, i) => ({ transform: `scale(1.05) translateY(${i % 2 ? -3 : 1}%) rotate(${angle}deg)` })),
      { duration: 260, iterations: Infinity }
    );
    const noise = setInterval(() => sound.rattle(random(0.2, 0.9), pan), 85);
    const enough = setTimeout(() => hold(false), TIRED);
    shaking = () => {
      if (tilt) tilt.cancel();
      clearInterval(noise);
      clearTimeout(enough);
      return loose;
    };
    changed();
  }

  /** Больше не трясут. rolled — потому что бросили, а не передумали. */
  function letGo(rolled = false) {
    if (!shaking) return;
    const loose = shaking();
    shaking = null;
    if (!rolled) hand.drop(loose);
  }

  // ---------- Вход и выход ----------

  /** Разложить кубики сохранённой партии. */
  function restore() {
    const { phase, turn } = game;
    if (phase === 'over') return spotsAt(leaders(game)[0] || 0);
    if (phase === 'ready') return homes(turn);
    held = ALL.slice(0, game.kept.length);
    thrown = ALL.slice(held.length);
    const spots = slots(held.length);
    const span = Math.min(room.x1 - room.x0, 5.4) / 3;
    const cz = (room.z0 + room.z1) / 2;
    thrown.forEach((_, i) => spots.push({
      x: ((i % 3) - 1) * span + random(-0.15, 0.15),
      z: cz + (Math.floor(i / 3) - (thrown.length > 3 ? 0.5 : 0)) * 1.9 + random(-0.2, 0.2),
      angle: random(-30, 30),
    }));
    return spots;
  }

  return {
    get game() {
      return game;
    },
    get event() {
      return event;
    },
    get locked() {
      return locked;
    },
    get secret() {
      return secret;
    },
    middle,
    hand,
    relayout,
    seatPlayers(count) {
      seatPlayers(count);
      layout();
    },
    title,
    begin,
    roll: rollDice,
    take: takePoints,
    pass,

    /** Попал ли палец по кубикам, которые лежат после броска. */
    touched: (x, y) => hand.near(x, y, thrown) >= 0,

    /** Трясёт ли игрок кубики у себя в телефоне. */
    hold,
    get shaking() {
      return Boolean(shaking);
    },

    /** Плитка игрока i. */
    seat: (i) => seats()[i],

    /** Не ждать, пока надпись «Фаркл!» исчезнет сама. */
    hurry: () => skip && skip(),

    /** Партия закончилась или её бросили: на столе снова только места игроков. */
    reset(count) {
      game = null;
      event = null;
      clear();
      unmark();
      seatPlayers(count);
      changed();
      layout();
      gather(slots(DICE), { height: 1, tilt: 0 });
      unlock();
    },

    /**
     * Показать стол. saved — { game, event } или null, если партии ещё нет, тогда
     * count — сколько мест; from — большой кубик с другого экрана и его камера.
     */
    async open(saved, count, from) {
      const me = ++life;
      game = saved ? saved.game : null;
      event = (saved && saved.event) || null;
      finale = Boolean(game) && game.last !== null;
      locked = true;
      clear();
      seatPlayers(game ? game.players.length : count);
      changed();
      layout();

      const spots = game ? restore() : slots(DICE);
      changed();
      unmark();
      // Большой кубик становится одним из шести, остальные влетают сверху.
      const far = view.spotAt(aim.x, -90).z - 2;
      const values = game && game.phase !== 'ready' && game.phase !== 'over' ? game.kept.concat(game.roll) : ALL.map(fairValue);
      ALL.forEach((i) => hand.put(i, { x: spots[i].x * 1.5, z: far - (i % 3), value: values[i], angle: random(-40, 40) }));
      const guest = from && from.q && !held.length && !thrown.length;
      if (guest) hand.put(0, { x: 0, z: 0, q: from.q });
      hand.show(true);
      if (from) hand.zoom(from.aim, aim, 0.75);
      // Прежде чем нырнуть в телефон, кубики собираются посреди стола: пусть все увидят.
      const parade = pads && game && game.phase === 'ready';
      const cx = (room.x0 + room.x1) / 2, cz = (room.z0 + room.z1) / 2;
      const stops = parade ? ALL.map((k) => ({ x: cx + ((k % 3) - 1) * 1.3, z: cz + (Math.floor(k / 3) - 0.5) * 1.3 })) : spots;
      await Promise.all(ALL.map((i) => hand.fly(
        i,
        Object.assign({ size: 1, angle: 0 }, stops[i]),
        { delay: guest && !i ? 0 : 0.1 + i * 0.06, time: 0.6, height: guest && !i ? 0.6 : 1.4 }
      )));
      if (me !== life) return;
      if (parade) {
        await gather(spots, { time: 0.6, height: 2 });
        if (me !== life) return;
      }
      if (game && game.phase === 'bust') {
        bust();
        return;
      }
      if (game && game.phase === 'ready' && pads) gulp(game.turn);
      unlock();
    },

    /** Кубики разлетаются, один возвращается на главный экран. home — его камера. */
    async close(home) {
      const me = ++life;
      letGo();
      fx.clear();
      if (skip) skip();
      stamp.hidden = true;
      unmark();
      const far = view.spotAt(aim.x, -90).z - 3;
      hand.zoom(aim, home, 0.6);
      await Promise.all(ALL.map((i) => (i
        ? hand.fly(i, { x: hand.look(i).x * 2.4, z: far - 3 }, { time: 0.5, height: 1.5 })
        : hand.fly(0, { x: 0, z: 0, angle: random(-16, 16) }, { time: 0.6, height: 0.7 }))));
      if (me === life) hand.show(false); // стол могли тут же накрыть снова
      return hand.turn(0);
    },
  };
}
