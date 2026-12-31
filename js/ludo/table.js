// Стол Лудо: поле, кубик и весь ход партии.
//
// Кнопок здесь нет: столом управляет тот, кто его открыл. Когда телефон один на всех, это
// screen.js, а на телевизоре — tv.js, и нажимают там на телефонах игроков.

import { createHandful } from '../dice/handful.js';
import { fairValue } from '../dice/throw.js';
import { t } from '../lang.js';
import { fx } from '../fx.js';
import { center } from '../motion.js';
import { panAt, sound } from '../sound/sound.js';
import { createBoard } from './board.js';
import { housed, move, moves, newGame, pass, roll, skip, winner } from './game.js';

const TINY = 0.04; // такого размера кубик, когда ныряет в плитку игрока
const TIRED = 9000; // мс: дольше кубик в руке не трясут, даже если телефон пропал
const LOOK = 260; // мс, чтобы увидеть, что выпало, если ход всё равно один…
const STUCK = 850; // …и если ходить нечем
const FEAST = 1300; // столько на экране надпись «Ам!»
const DEEP = 1.55; // ширин кубика: между бортиками теснее кубик упрётся в них и ляжет криво

const random = (a, b) => a + Math.random() * (b - a);
const pause = (ms) => new Promise((done) => setTimeout(done, ms));

/**
 * root — весь экран; places() — где что лежит: { field — место для доски, unit — ширина
 * кубика, tilt, far, keys }; tray(i) — где бросает игрок i, прямоугольник на экране; seat(i) — его
 * плитка; pads — у каждого свой телефон, и до броска кубик не на столе, а там;
 * onChange() — что-то изменилось: пора обновить надписи и сохранить.
 */
export function createTable({ view, calm, root, places, tray, seat, pads = false, onChange }) {
  const spoken = document.getElementById('spoken');
  const stamp = document.getElementById('stamp');
  const board = createBoard({ view, calm, root });
  const { crew } = board;
  const hand = createHandful(view, 1, { calm, crew });

  let game = null; // null — партии ещё нет
  let crowd = 4; // на сколько игроков доска
  let last = null; // последний ход, см. move() в game.js, и какой он по счёту: { n, … }
  let locked = true; // кубик или фишка в пути, нажимать нельзя
  let secret = false; // кубик ещё в воздухе: что выпадет, уже решено, но говорить рано
  let walking = false; // фишка идёт: ход уже записан, но на глазах он ещё не закончился
  let life = 0; // меняется при уходе с экрана: старые анимации больше ничего не трогают
  let aim = null;
  let room = { x0: -2, x1: 2, z0: -2, z1: 2 };
  let shaking = null; // игрок трясёт кубик в своём телефоне: как это прекратить
  let stamped = 0;

  const say = (text) => (spoken.textContent = text);

  // ---------- Где что лежит ----------

  function layout() {
    const { field, unit, tilt, far, keys } = places();
    if (!field.width) return;
    if (game) crowd = game.players.length;
    board.lay(crowd);
    aim = board.fit(field, { unit, tilt, far, keys });
    root.style.setProperty('--die-width', `${unit}px`);
    if (game) room = roomOf(game.turn);
  }

  /** Бортики для кубика: место, где бросает игрок i. */
  function roomOf(i) {
    const { left, top, width, height } = tray(i);
    const [a, b] = [view.spotAt(left, top), view.spotAt(left + width, top)];
    const [c, d] = [view.spotAt(left, top + height), view.spotAt(left + width, top + height)];
    const far = a.z + 0.45, more = Math.max(0, DEEP - (c.z - far)); // дальний край ближе: там кубик закрывал бы плитки
    const back = pads ? 0.4 : 1; // места мало — прибавляем его больше к ближнему краю, а когда там кнопка — только к дальнему
    // Сбоку от доски кубик виден чуть наискось, и верх его ближе к краю экрана, чем низ.
    const [e, f] = [view.spotAt(left, top + height, 1), view.spotAt(left + width, top + height, 1)];
    return { x0: Math.max(a.x, c.x, e.x), x1: Math.min(b.x, d.x, f.x), z0: far - more * back, z1: c.z + more * (1 - back) };
  }

  /** Середина места, где бросают. */
  const middleOf = ({ x0, x1, z0, z1 }) => ({ x: (x0 + x1) / 2, z: (z0 + z1) / 2 });

  /** Вход в телефон игрока i — его плитка: туда кубик ныряет, оттуда вылетает. */
  function mouth(i) {
    const { x, y } = center(seat(i).getBoundingClientRect());
    return Object.assign(view.spotAt(x, y), { size: TINY });
  }

  /** Где кубик, пока игрок i не бросил. Партии ещё нет — посередине доски. */
  const homeOf = (i) => (!game ? { x: 0, z: 0, size: (board.cell / aim.unit) * 0.95 } : pads ? mouth(i) : middleOf(roomOf(i)));

  /** Экран изменился: всё на новые места, без анимации. Летел кубик — сразу лежит тем числом, что выпало. */
  function relayout() {
    if (root.hidden) return;
    const { x, z, value } = hand.look(0), turned = hand.moving ? { value } : { q: hand.turn(0) };
    layout();
    if (!game || game.phase === 'ready' || game.phase === 'over') hand.put(0, Object.assign(turned, homeOf(game ? game.turn : 0)));
    else {
      const { x0, x1, z0, z1 } = room;
      const into = (v, a, b) => Math.min(Math.max(v, Math.min(a, b)), Math.max(a, b));
      hand.put(0, Object.assign(turned, { x: into(x, x0 + 0.6, x1 - 0.6), z: into(z, z0 + 0.6, z1 - 0.6) }));
    }
    hand.redraw();
    onChange();
  }

  // ---------- Ход партии ----------

  /** Музыка следит за игрой: у кого-то дома уже почти все фишки — напряжённее. */
  function feel() {
    if (!game || game.phase === 'over') sound.mood = 0;
    else sound.mood = game.players.some((one, i) => one.pieces.length > 1 && housed(game, i) === one.pieces.length - 1) ? 2 : 1;
  }

  function changed() {
    feel();
    onChange();
  }

  function unlock() {
    locked = secret = false;
    changed();
    foresee();
  }

  /** Пока игрок не бросил, придумываем, как полетит кубик. */
  function foresee() {
    if (!game || game.phase !== 'ready') return;
    room = roomOf(game.turn);
    hand.plan([0], room, pads ? [middleOf(room)] : null);
  }

  /** point — где коснулись экрана: оттуда по столу разойдётся волна. */
  async function rollDie(point) {
    if (locked || !game || game.phase !== 'ready') return;
    letGo(true);
    const me = life, who = game.turn, value = fairValue();
    locked = secret = true;
    if (point) {
      const spot = view.spotAt(point.x, point.y);
      hand.ripple(spot.x, spot.z);
    }
    // Число уже известно и сохранено: перезагрузка страницы бросок не изменит.
    roll(game, value);
    changed();
    let out = null;
    if (pads) {
      out = [mouth(who)];
      hand.put(0, Object.assign({ size: 1, q: hand.turn(0) }, middleOf(room)));
    }
    sound.whoosh(0.1, panAt(center(tray(who)).x));
    await hand.toss([0], [value], room, out);
    if (me !== life) return;
    secret = false;
    say(t('Выпало {n}', { n: value }));
    if (value === 6) sound.six();
    decide();
  }

  /** Кубик лёг: ходить нечем, ход один или есть из чего выбрать. */
  async function decide() {
    const me = life;
    if (game.phase === 'stuck') {
      changed();
      await pause(STUCK);
      if (me !== life) return;
      const who = game.turn;
      skip(game);
      hop(who);
      return;
    }
    const list = moves(game);
    if (list.length === 1) {
      changed();
      await pause(LOOK);
      if (me === life) go(list[0].piece);
      return;
    }
    board.offer(game.players, game.turn, list);
    unlock();
  }

  /** Пойти фишкой piece. */
  function choose(piece) {
    if (locked || !game || game.phase !== 'choose' || !moves(game).some((one) => one.piece === piece)) return;
    go(piece);
  }

  async function go(piece) {
    const me = life, who = game.turn;
    locked = walking = true;
    board.offer();
    last = Object.assign({ n: (last ? last.n : 0) + 1 }, move(game, piece));
    changed();
    await board.walk(game.players, last, {
      step: (n, of) => sound.step(n, of, panAt(board.toScreen([5, 5]).x)),
      hit(at) {
        const [other] = last.eaten;
        sound.eat(panAt(at.x));
        fx.pop(at.x, at.y, { count: 22, power: 0.5, life: 1.1 });
        feast(t('{name}: фишка на старт', { name: game.players[other].name }));
      },
      home(at) {
        sound.gain(500, 0);
        fx.pop(at.x, at.y, { count: 30, power: 0.55 });
      },
    });
    if (me !== life) return;
    walking = false;
    board.place(game.players);
    if (game.phase === 'over') finale();
    else hop(who);
  }

  /** Теперь бросает тот, чей ход: кубик перелетает к нему. */
  async function hop(who) {
    const me = life, next = game.turn;
    room = roomOf(next);
    changed();
    if (next !== who) sound.next();
    if (pads) {
      sound.whoosh(0.07, panAt(center(seat(next).getBoundingClientRect()).x));
      await hand.fly(0, Object.assign({ angle: random(-20, 20) }, homeOf(next)), { time: next === who ? 0.34 : 0.46, height: 1.8, twirl: 1 });
      if (me !== life) return;
      gulp(next);
    }
    unlock();
    say(t('Ходит {name}', { name: game.players[next].name }));
  }

  /** Плитка вздрагивает: кубик прилетел к игроку в телефон. */
  function gulp(i) {
    if (calm) return;
    seat(i).animate([{ transform: 'scale(1.05)' }, { transform: 'scale(1.14)', offset: 0.4 }, { transform: 'scale(1.05)' }], { duration: 260, easing: 'ease-out' });
  }

  /** Игрок пропал: ход уходит дальше, а начатый ход доделываем за него. */
  function giveUp() {
    if (locked || !game) return;
    if (game.phase === 'choose') go(moves(game)[0].piece);
    else if (game.phase === 'ready') {
      const who = game.turn;
      locked = true;
      pass(game);
      hop(who);
    }
  }

  async function finale() {
    const me = life, who = winner(game);
    sound.win();
    fx.rain(pads ? 5 : 3.5);
    unlock();
    say(`${t('Победа!')} ${game.players[who].name}`);
    for (let lap = 0; lap < 3 && me === life && game && game.phase === 'over'; lap++) {
      await board.dance(who);
      await pause(250);
    }
  }

  /** «Ам!» посередине доски: фишку съели. */
  function feast(small) {
    const mine = ++stamped, [b, span] = stamp.children, { x, y } = board.toScreen([5, 5]);
    b.textContent = t('Ам!');
    span.textContent = small;
    stamp.style.left = `${x}px`;
    stamp.style.top = `${y}px`;
    stamp.hidden = false;
    b.animate(
      [{ transform: 'scale(1.9) rotate(-5deg)', opacity: 0 }, { transform: 'scale(0.94) rotate(-5deg)', opacity: 1, offset: 0.6 }, { transform: 'scale(1) rotate(-5deg)', opacity: 1 }],
      { duration: calm ? 1 : 260, easing: 'ease-out', fill: 'forwards' }
    );
    setTimeout(() => mine === stamped && (stamp.hidden = true), FEAST);
  }

  // ---------- Кубик в руке ----------

  /** Кубик в телефоне трясут: плитка игрока дрожит, и слышно, как он стучит. */
  function hold(on) {
    if (Boolean(shaking) === on) return;
    if (!on) {
      letGo();
      changed();
      return;
    }
    if (locked || !game || game.phase !== 'ready') return;
    const tile = seat(game.turn), pan = panAt(center(tile.getBoundingClientRect()).x);
    const tilt = calm ? null : tile.animate(
      [-1.6, 1.4, -1, 1.7, -1.6].map((angle, i) => ({ transform: `scale(1.05) translateY(${i % 2 ? -3 : 1}%) rotate(${angle}deg)` })),
      { duration: 260, iterations: Infinity }
    );
    const noise = setInterval(() => sound.rattle(random(0.2, 0.7), pan), 150);
    const enough = setTimeout(() => hold(false), TIRED);
    shaking = () => {
      if (tilt) tilt.cancel();
      clearInterval(noise);
      clearTimeout(enough);
    };
    changed();
  }

  function letGo() {
    if (!shaking) return;
    shaking();
    shaking = null;
  }

  // ---------- Партия ----------

  /**
   * Показать стол. saved — { game, last } или null, если партии ещё нет: тогда на поле стоят
   * для примера фишки players; from — большой кубик с другого экрана и его камера.
   */
  async function open(saved, from, players = []) {
    const me = ++life;
    game = saved ? saved.game : null;
    if (!game) crowd = players.length;
    last = (saved && saved.last) || null;
    locked = true;
    secret = walking = false;
    stamp.hidden = true;
    board.offer();
    onChange(); // плитки игроков встают по местам, и от них считается остальное
    layout();
    board.place(game ? game.players : players);
    changed();
    const lying = game && (game.phase === 'choose' || game.phase === 'stuck');
    const spot = Object.assign({ size: 1 }, lying ? middleOf(room) : homeOf(game ? game.turn : 0));
    const guest = from && from.q;
    if (guest) hand.put(0, { x: 0, z: 0, q: from.q });
    else hand.put(0, { x: spot.x, z: view.spotAt(aim.x, -90).z - 2, value: 6 });
    crew.show(false);
    hand.show(true);
    if (from) hand.zoom(from.aim, aim, 0.6);
    await hand.fly(0, Object.assign({ angle: random(-14, 14), value: lying ? game.roll : 0 }, spot), { time: 0.6, height: 1.6, twirl: guest ? 0 : 1 });
    if (me !== life) return;
    await crew.drop({ step: (n) => n % 2 && sound.land(random(-0.3, 0.3)) });
    if (me !== life) return;
    if (pads && game && game.phase === 'ready') gulp(game.turn);
    if (lying) decide();
    else unlock();
  }

  return {
    board,
    get game() {
      return game;
    },
    get last() {
      return last;
    },
    get locked() {
      return locked;
    },

    /** Чей ход, пока он не закончился у всех на глазах. */
    get turn() {
      return walking ? last.who : game.turn;
    },

    /** Что происходит: фазы из game.js, а ещё 'fly' — летит кубик и 'walk' — идёт фишка. */
    get phase() {
      return secret ? 'fly' : walking ? 'walk' : game.phase;
    },
    get shaking() {
      return Boolean(shaking);
    },
    relayout,
    roll: rollDie,
    choose,
    pass: giveUp,
    hold,
    open,

    /** Какими фишками сейчас можно пойти: [{ piece, to }]. */
    get offered() {
      return !locked && game && game.phase === 'choose' ? moves(game) : [];
    },

    /** Новая партия за тем же столом. */
    begin(names, count, first) {
      game = newGame(names, count, first);
      last = null;
      return this.restart();
    },

    /** Расставить фишки заново и отдать кубик первому. */
    async restart() {
      const me = ++life;
      letGo();
      fx.clear();
      stamp.hidden = true;
      locked = true;
      secret = walking = false;
      board.offer();
      changed();
      layout();
      board.place(game.players);
      crew.drop({ step: (n) => n % 2 && sound.land(random(-0.3, 0.3)) });
      await hand.fly(0, Object.assign({ size: 1 }, homeOf(game.turn)), { time: 0.5, height: 1.6, twirl: 1 });
      if (me !== life) return;
      if (pads) gulp(game.turn);
      sound.next();
      unlock();
    },

    /** Партии ещё нет: показать на поле фишки players, как они встанут. */
    example(players) {
      crowd = players.length;
      layout();
      board.place(players);
      crew.drop();
    },

    /** Партию закончили или бросили: на поле снова только пример. */
    reset(players) {
      const me = ++life;
      letGo();
      game = last = null;
      crowd = players.length;
      locked = secret = walking = false;
      stamp.hidden = true;
      board.offer();
      changed();
      layout();
      board.place(players);
      hand.fly(0, homeOf(0), { time: 0.4, height: 1 }).then(() => me === life && changed());
    },

    /** Кубик улетает на главный экран. home — его камера. */
    async close(home) {
      const me = ++life;
      letGo();
      fx.clear();
      stamp.hidden = true;
      board.offer();
      crew.show(false);
      hand.zoom(aim, home, 0.6);
      await hand.fly(0, { x: 0, z: 0, angle: random(-16, 16) }, { time: 0.6, height: 0.7 });
      if (me === life) hand.show(false); // стол могли тут же накрыть снова
      return hand.turn(0);
    },
  };
}
