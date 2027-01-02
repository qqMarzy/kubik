// Стол «Магната»: город, кубики, игроки в середине кольца и весь ход партии.
//
// Кнопок здесь нет: столом управляет тот, кто его открыл. Когда телефон один на всех, это screen.js, а на
// телевизоре — tv.js, и нажимают там на телефонах игроков. Что по правилам, решает game.js, а здесь каждое
// событие показывают на доске.

import { createHandful } from '../dice/handful.js';
import { FIGURES } from '../dice/shapes.js';
import { fairValue } from '../dice/throw.js';
import { CROWN } from '../art.js';
import { fx } from '../fx.js';
import { format, t } from '../lang.js';
import { HUES } from '../marathon/hues.js';
import { center, count, pop, soar, squeeze } from '../motion.js';
import { panAt, sound } from '../sound/sound.js';
import { createBoard } from './board.js';
import { CARD_TEXTS, pictureFor } from './cards.js';
import { CELLS, FOUNTAIN, LIFT } from './city.js';
import * as rules from './game.js';
import { lineOf, remember } from './news.js';
import { LESSONS, lessonOf } from './rulebook.js';
import { sign } from './signs.js';
import { coins, feeOf, homes, priceOf, ticket } from './ticket.js';
import { PLACE_NAMES } from './words.js';

const { BANK, POOL } = rules;
const TINY = 0.05; // такого размера кубик, когда ныряет в плитку игрока
const TIRED = 9000; // мс: дольше кубики в руке не трясут, даже если телефон пропал
const FIRST = 7, NEXT = 3.8; // секунд на первую ставку и после каждой
const PAIR = [0, 1];
const LESSON = 4200; // мс на карточку «что это за клетка»
const WHISPER = 4200; // мс: столько видно строчку о том, что сделали не в свой ход

const random = (a, b) => a + Math.random() * (b - a);
const pause = (ms) => new Promise((done) => setTimeout(done, ms));

/**
 * root — весь экран; places() — где что лежит: { field — место для доски, unit — ширина кубика, tilt, far, tall —
 * высокий ли экран }; pads — у каждого свой телефон, и до броска кубики не на столе, а там; onChange() — что-то
 * изменилось: пора обновить кнопки и сохранить.
 */
export function createTable({ view, calm, root, places, pads = false, onChange }) {
  const spoken = document.getElementById('spoken');
  const board = createBoard({ view, calm, root });
  const hand = createHandful(view, 2, { calm });
  const plaza = document.createElement('div');
  plaza.className = 'plaza';
  plaza.innerHTML = `
    <div class="news"><b><i></i></b><span></span></div>
    <div class="felt"><button class="call" aria-hidden="true" tabindex="-1"></button></div>
    <p class="wire away"></p>
    <ol class="rich"></ol>
    <div class="leaf away"></div>`;
  root.append(plaza);
  const [news, felt, wire, rich, paper] = plaza.children;

  let game = null; // null — партии ещё нет
  let shapes = []; // фигурка каждого игрока
  let seen = []; // сколько монет у каждого на экране: настоящие уже посчитаны, но ещё летят
  let locked = true; // что-то движется, нажимать нельзя
  let flying = false; // кубики в воздухе: что выпадет, решено, но говорить рано
  let life = 0; // меняется при уходе с экрана: старые анимации больше ничего не трогают
  let aim = null;
  let out = false; // лежат ли кубики на столе
  let shaking = null; // игрок трясёт кубики в своём телефоне: как это прекратить
  let unring = null; // убрать рамку с клетки
  let until = 0; // когда кончатся торги
  let hammer = 0; // и таймер, который их закончит
  let murmur = 0;
  let past = []; // последние события, см. news.js: о самом новом написано под кубиками
  let taught = new Set(); // про какие клетки уже рассказали в этой партии
  let running = null; // полоска времени на торгах

  const seat = (i) => rich.children[i];
  const nameOf = (i) => game.players[i].name;
  const tellAloud = (text) => (spoken.textContent = text);

  // ---------- Где что лежит ----------

  function layout() {
    const { field, unit, tilt, far, tall } = places();
    if (!field.width) return;
    aim = board.fit(field, { unit, tilt, far });
    const { left, top, width, height } = board.inner;
    Object.assign(plaza.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
    plaza.classList.toggle('tall', tall);
    // Все размеры внутри кольца — от него самого.
    root.style.setProperty('--k', `${(tall ? Math.min(width / 58, height / 116) : Math.min(height / 56, width / 128)).toFixed(3)}px`);
    root.style.setProperty('--die-width', `${unit}px`);
    names();
  }

  const names = () => Array.from(rich.children).forEach((one) => {
    if (one.children[0].tagName === 'B') squeeze(one.children[0]);
    if (one.classList.contains('gone')) squeeze(one.children[1]);
  });

  /** Бортики для кубиков: свободное место посередине. */
  function room() {
    const { left, top, width, height } = felt.getBoundingClientRect(), pad = aim.unit * 0.15;
    const [a, b, c, d] = [[left + pad, top + pad], [left + width - pad, top + pad], [left + pad, top + height - pad], [left + width - pad, top + height - pad]].map(([x, y]) => view.spotAt(x, y));
    const mid = (a.z + c.z) / 2, deep = Math.max((c.z - a.z) / 2 - 0.3, 1.25); // теснее кубики упрутся в бортики и лягут криво
    const middle = (Math.max(a.x, c.x) + Math.min(b.x, d.x)) / 2, half = Math.max(1.7, Math.min((Math.min(b.x, d.x) - Math.max(a.x, c.x)) / 2, 5));
    return { x0: middle - half, x1: middle + half, z0: mid - deep, z1: mid + deep };
  }

  /** Где кубики ждут броска. */
  function spots() {
    const { x0, x1, z0, z1 } = room(), x = (x0 + x1) / 2, z = (z0 + z1) / 2;
    return [{ x: x - 0.68, z: z + 0.12, size: 1, angle: -8 }, { x: x + 0.68, z: z - 0.12, size: 1, angle: 11 }];
  }

  /** Вход в телефон игрока i — его плитка: туда кубики ныряют, оттуда вылетают. */
  function mouth(i) {
    const { x, y } = center(seat(i).getBoundingClientRect());
    return Object.assign(view.spotAt(x, y), { size: TINY });
  }

  /** Экран изменился: всё на новые места, без анимации. */
  function relayout() {
    if (root.hidden) return;
    layout();
    if (!aim) return;
    if (out) spots().forEach((spot, k) => hand.put(k, Object.assign({ q: hand.turn(k) }, spot)));
    hand.redraw();
    onChange();
  }

  // ---------- Что на экране ----------

  /** Что написано на клетках доски. */
  const looks = () => CELLS.map((one, i) => {
    const owner = game ? game.own[i] : BANK, owned = owner >= 0;
    return {
      hue: owned ? HUES[owner] : '', pawned: owned && game.pawned[i], whole: owned && rules.whole(game, i), level: game ? game.level[i] : 0,
      text: priceOf(i, { owned, pool: game ? game.pool : 100, rent: owned && !game.pawned[i] ? feeOf(game, i) : 0 }),
    };
  });

  const refresh = () => board.show(looks());

  /** Строка наверху: кто ходит и что происходит. */
  function say(big, small = '', hue = '') {
    const [title, note] = news.children;
    news.className = `news${hue ? ` hue-${hue}` : ''}${big ? '' : ' away'}`;
    if (title.textContent !== big) {
      title.children[0].textContent = big;
      squeeze(title);
      if (big) pop(title, 260);
    }
    note.textContent = small;
  }

  /** Про того, чей ход. */
  const tell = (small) => say(nameOf(game.turn), small, HUES[game.turn]);

  /** Кому не хватает денег и сколько: из-за сюрприза должником бывает и тот, чей ход не сейчас. */
  function dun() {
    const { from, sum } = game.debt;
    say(nameOf(from), t('Нужно {sum}, не хватает {n}', { sum: format(sum), n: format(Math.max(0, sum - game.players[from].cash)) }), HUES[from]);
  }

  /** Строчка под кубиками: что случилось последним. Ход идёт дальше, а она остаётся — успеет прочесть и тот, кто отвлёкся. */
  function echo(text = past.length ? lineOf(past[past.length - 1], (i) => (game.players[i] || {}).name) : '') {
    clearTimeout(murmur);
    wire.textContent = text;
    wire.className = `wire${text ? '' : ' away'}`;
    squeeze(wire);
  }

  /** Запомнить, что случилось: вид записи — в news.js. */
  function note(one) {
    past = remember(past, one);
    echo();
  }

  /** Коротко о том, что в последние события не попадает. */
  function whisper(text) {
    echo(text);
    murmur = setTimeout(() => game && echo(), WHISPER);
  }

  /** Впервые за партию попали на такую клетку: коротко рассказываем, что она делает. */
  async function teach(cell, why) {
    const id = lessonOf(cell, why), me = life;
    if (taught.has(id)) return;
    taught.add(id);
    const { id: place } = CELLS[cell], text = LESSONS[id]();
    await stow(game.turn);
    if (me !== life) return;
    show('what is-lesson', `<i class="emblem">${sign(place)}</i><h2>${PLACE_NAMES[place]()}</h2><p>${text}</p>`);
    squeeze(paper.children[1]);
    sound.card();
    tellAloud(`${PLACE_NAMES[place]()}. ${text}`);
    await pause(LESSON);
    if (me === life) hide();
  }

  /** Обвести клетки; без них — убрать рамку. */
  function ring(cells, name) {
    if (unring) unring();
    unring = cells ? board.ring(cells, name) : null;
  }

  /** Карточка посередине. */
  function show(kind, html) {
    paper.className = `leaf is-${kind}`;
    paper.innerHTML = html;
    paper.querySelectorAll('.about b').forEach(squeeze);
    if (!calm) paper.animate([{ transform: 'translateY(12%) scale(0.8)', opacity: 0 }, { transform: 'translateY(-1%) scale(1.03)', opacity: 1, offset: 0.65 }, { transform: 'none', opacity: 1 }], { duration: 320, easing: 'ease-out' });
  }

  const hide = () => paper.classList.add('away');

  /** Монеты на плитке: число или слово вместо него. Пока число бежит, его не трогаем. */
  function purse(cash, word, sum) {
    if (word) {
      if (cash.textContent === word) return;
      cash.textContent = word;
      squeeze(cash);
      return;
    }
    if (!cash.children.length) {
      cash.style.fontSize = '';
      cash.innerHTML = coins(sum);
    }
    const number = cash.lastElementChild;
    if (!number.counting) number.textContent = format(sum);
  }

  /** Плитки игроков: имя, монеты, ключи от лифта. */
  function seatPlayers() {
    if (rich.children.length !== game.players.length || rich.dataset.setup) {
      delete rich.dataset.setup;
      rich.className = `rich of-${game.players.length}`;
      rich.innerHTML = game.players.map((one, i) => `<li class="magnate tile hue-${HUES[i]}"><b class="name"></b><span class="cash"></span><i class="things"></i>${CROWN}</li>`).join('');
    }
    game.players.forEach(({ name, keys, out: gone, stuck }, i) => {
      const [title, cash, pocket] = seat(i).children, over = game.phase === 'over';
      if (title.textContent !== name) {
        title.textContent = name;
        squeeze(title);
      }
      purse(cash, gone ? t('банкрот') : '', over ? rules.worth(game, i) : seen[i]);
      const things = `${keys ? sign('key').repeat(Math.min(keys, 2)) : ''}${stuck ? sign('lift') : ''}`;
      if (pocket.dataset.has !== things) pocket.innerHTML = pocket.dataset.has = things;
      seat(i).classList.toggle('turn', !over && i === game.turn);
      seat(i).classList.toggle('won', over && rules.ranks(game)[0] === i);
      seat(i).classList.toggle('gone', Boolean(gone));
    });
  }

  /** Над фигуркой того, кто сейчас решает, — имя, а остальные бледнее. На торгах и в конце все равны. */
  function spotlight() {
    const { phase, turn, debt } = game;
    board.spotlight(phase === 'over' || phase === 'lot' ? -1 : phase === 'debt' ? debt.from : turn);
  }

  function changed() {
    if (game) {
      seatPlayers();
      spotlight();
      sound.mood = game.phase === 'over' ? 0 : game.phase === 'lot' || game.phase === 'debt' ? 2 : 1;
    }
    onChange();
  }

  /** Монет на плитке стало больше или меньше. */
  function credit(i, sum) {
    const from = seen[i], el = seat(i).querySelector('.cash b');
    seen[i] += sum;
    if (el) count(el, from, seen[i], format);
    if (!calm) seat(i).animate([{ transform: 'none' }, { transform: `scale(${sum > 0 ? 1.08 : 0.94})`, offset: 0.4 }, { transform: 'none' }], { duration: 280, easing: 'ease-out' });
  }

  /** Монеты летят: from и to — игроки, банк или фонтан. */
  function transfer(from, to, sum) {
    const spotOf = (who) => {
      if (who >= 0) return center(seat(who).getBoundingClientRect());
      if (who === POOL) return board.middle(FOUNTAIN);
      return center(felt.getBoundingClientRect());
    };
    if (from >= 0) credit(from, -sum);
    const a = spotOf(from), b = spotOf(to);
    return new Promise((done) => soar(format(sum), a, b, 3 * board.cell * 0.2, () => {
      if (to >= 0) {
        credit(to, sum);
        sound.coin(panAt(b.x), sum > 200 ? 1 : 0);
      } else if (to === POOL) {
        sound.coin(panAt(b.x), -2);
        refresh();
      }
      done();
    }));
  }

  // ---------- Кубики ----------

  /** Кубики улетают в плитку игрока i. */
  function stow(i, time = 0.36) {
    if (!out) return Promise.resolve();
    out = false;
    const to = mouth(i), me = life;
    return Promise.all(PAIR.map((k) => hand.fly(k, to, { time, height: 1, twirl: 1, delay: k * 0.05 }))).then(() => {
      if (me === life && !out) {
        hand.show(false);
        gulp(i);
      }
    });
  }

  /** Плитка вздрагивает: кубики прилетели к игроку. */
  function gulp(i) {
    if (!calm && seat(i)) seat(i).animate([{ transform: 'scale(1)' }, { transform: 'scale(1.1)', offset: 0.4 }, { transform: 'scale(1)' }], { duration: 260, easing: 'ease-out' });
  }

  /** Кубики ждут броска: на общем телефоне — посередине стола, на приставке — в телефоне игрока. */
  async function serve(i) {
    const me = life;
    if (pads) {
      if (out) await stow(i, 0.46);
      else gulp(i);
    } else {
      const fresh = !out;
      hand.show(true);
      out = true;
      if (fresh) PAIR.forEach((k) => hand.put(k, Object.assign({ value: 1 + Math.floor(random(0, 6)) }, mouth(i))));
      await Promise.all(spots().map((spot, k) => hand.fly(k, spot, { time: fresh ? 0.5 : 0.34, height: fresh ? 1.4 : 0.8, twirl: fresh ? 1 : 0, delay: k * 0.05 })));
    }
    if (me === life) foresee();
  }

  /** Пока игрок не бросил, придумываем, как полетят кубики. */
  function foresee() {
    if (game && game.phase === 'ready' && aim) hand.plan(PAIR, room(), pads ? spots() : null);
  }

  /** point — где коснулись экрана: оттуда по столу разойдётся волна. */
  async function throwDice(point) {
    if (locked || !game || game.phase !== 'ready') return;
    letGo();
    const me = life, i = game.turn, values = PAIR.map(() => fairValue());
    locked = flying = true;
    if (point) {
      const spot = view.spotAt(point.x, point.y);
      hand.ripple(spot.x, spot.z);
    }
    // Числа уже известны и сохранены: перезагрузка страницы бросок не изменит.
    rules.roll(game, values);
    tell('');
    changed();
    hand.show(true);
    let from = null;
    if (pads) {
      from = PAIR.map(() => mouth(i));
      spots().forEach((spot, k) => hand.put(k, Object.assign({ q: hand.turn(k) }, spot)));
    }
    out = true;
    sound.whoosh(0.1, panAt(center(seat(i).getBoundingClientRect()).x));
    await hand.toss(PAIR, values, room(), from);
    if (me !== life) return;
    flying = false;
    tellAloud(t('Выпало {n}', { n: values.join(' + ') }));
    if (values[0] === values[1]) sound.six();
    changed();
    await pause(260);
    if (me === life) run();
  }

  // ---------- Ход партии ----------

  /** Показать всё, что накопилось в очереди, и дать следующему решать. */
  async function run() {
    const me = life;
    locked = true;
    changed();
    for (let event = rules.step(game); event; event = rules.step(game)) {
      changed();
      await play(event);
      if (me !== life) return;
      seen = game.players.map(({ cash }) => cash);
    }
    locked = false;
    decide();
    changed();
  }

  /** Очередь пуста: чего мы ждём и от кого. */
  function decide() {
    const { phase, turn } = game, man = game.players[turn];
    if (phase === 'ready') {
      hide();
      ring();
      tell(man.stuck ? t('В лифте! Двери откроет дубль') : pads ? t('Кубики в телефоне — бросай!') : t('Нажми, чтобы бросить'));
      serve(turn);
      tellAloud(t('Ходит {name}', { name: man.name }));
    } else if (phase === 'offer') offer();
    else if (phase === 'lot') openLot(FIRST);
    else if (phase === 'debt') {
      dun();
      sound.wrong();
    } else if (phase === 'over') finale();
  }

  /** Одно событие из game.js. */
  async function play(event) {
    const { do: what, i, cell, sum } = event, me = life;

    if (what === 'walk') {
      const all = Math.abs(event.n), long = all > 12;
      hide();
      ring();
      await board.walk(i, event.n, (k, at) => {
        const { x } = board.middle(at);
        if (!long || k % 2) sound.step(long ? k % 8 : k, all, panAt(x));
        if (at === 0 && event.n > 0) {
          tell(t('Старт: плюс {n}', { n: event.salary }));
          transfer(BANK, i, event.salary);
        }
      });
      refresh();
      await pause(180);
    } else if (what === 'land') {
      const { kind, price } = CELLS[cell];
      if (!price && kind !== 'trap') await teach(cell); // о лифте расскажем, когда приедем
      if (me !== life) return;
      if (kind === 'lift') tell(t('Лифт едет мимо'));
      else if (kind === 'start') tell(PLACE_NAMES.start());
      else if (CELLS[cell].price && game.own[cell] === i) tell(t('{place}: своё место', { place: PLACE_NAMES[CELLS[cell].id]() }));
      else if (CELLS[cell].price && game.pawned[cell]) tell(t('{place}: заложено, вход бесплатный', { place: PLACE_NAMES[CELLS[cell].id]() }));
      else return;
      await pause(620);
    } else if (what === 'offer') {
      await teach(cell);
      await pause(120);
    } else if (what === 'pay') await payment(event);
    else if (what === 'gain') {
      const fountain = event.from === POOL;
      if (fountain) {
        tell(t('Фонтан: все монеты твои!'));
        note({ k: 'pool', i: event.who[0], sum });
        fx.pop(board.middle(FOUNTAIN).x, board.middle(FOUNTAIN).y, { count: 40, power: 0.6 });
      }
      sound.gain(sum, 0);
      await Promise.all(event.who.map((k) => transfer(event.from, k, sum)));
      refresh();
      await pause(fountain ? 700 : 350);
      hide();
    } else if (what === 'card') {
      const { title, text } = CARD_TEXTS[event.id], words = { name: nameOf(i), other: event.other >= 0 ? nameOf(event.other) : '', sum: event.sum };
      await stow(i);
      show('what', `<i class="emblem">${pictureFor(event.id)}</i><h2>${title()}</h2><p></p>`);
      paper.children[2].textContent = text(words);
      squeeze(paper.children[1]);
      tell(PLACE_NAMES.what());
      note({ k: 'card', i, to: event.other, id: event.id, sum: event.sum });
      sound.card();
      tellAloud(`${title()}. ${text(words)}`);
      await pause(event.id === 'key' ? 2000 : 2300);
      if (event.id === 'key') hide();
    } else if (what === 'house') {
      refresh();
      raised(cell);
      await pause(900);
      hide();
    } else if (what === 'lift') {
      hide();
      ring([LIFT]);
      tell(event.why === 'doubles' ? t('Третий дубль подряд: лифт застрял!') : t('Лифт застрял!'));
      sound.fall(panAt(board.middle(LIFT).x));
      note({ k: 'lift', i });
      await board.fly(i, LIFT);
      await teach(LIFT, 'stuck');
      if (me !== life) return;
      await pause(500);
      ring();
    } else if (what === 'free') await freed(event);
    else if (what === 'stay') {
      tell(event.left > 1 ? t('Не дубль: двери закрыты') : t('Не дубль. На следующий ход лифт починят'));
      sound.wrong();
      await board.jump(i, 0.25);
      await pause(900);
    } else if (what === 'bought') {
      refresh();
      ring([cell], `hue-${HUES[i]}`);
      if (event.why === 'lot') say(nameOf(i), t('{place} за {n}', { place: PLACE_NAMES[CELLS[cell].id](), n: format(sum) }), HUES[i]);
      else tell(t('Куплено: {place}', { place: PLACE_NAMES[CELLS[cell].id]() }));
      note({ k: 'bought', i, cell, sum });
      burst(cell, 24, 0.45);
      sound.gain(300, 0);
      await transfer(i, BANK, sum);
      if (rules.whole(game, cell)) {
        whisper(t('Весь район! Теперь можно строить'));
        sound.hot();
        await pause(500);
      }
      await pause(420);
      ring();
    } else if (what === 'unsold') {
      tell(t('Никому не нужно'));
      note({ k: 'unsold', i, cell });
      await pause(700);
      ring();
    } else if (what === 'broke') {
      say(nameOf(i), t('Банкрот! Выбывает из игры'), HUES[i]);
      note({ k: 'broke', i });
      sound.bust();
      board.leave(i);
      refresh();
      await pause(1700);
    } else if (what === 'debt') hide();
    else if (what === 'turn') await handOver(event);
  }

  async function payment({ from, to, sum, each, why, cell }) {
    const me = life;
    if (why === 'rent') {
      await teach(cell, why);
      if (me !== life) return;
    }
    if (why === 'rent' || why === 'tax') note({ k: why, i: from, to, cell, sum }); // остальное платят из-за сюрприза, а он уже записан
    if (why === 'rent') {
      ring([cell], `hue-${HUES[to]}`);
      tell(t('{place}: плата {n}', { place: PLACE_NAMES[CELLS[cell].id](), n: format(sum) }));
      await pause(350);
      if (sum >= 500) sound.bust();
    } else if (why === 'tax') {
      tell(CELLS[cell].id === 'tax' ? t('Налог: {n} в фонтан', { n: sum }) : t('Не удержаться! Минус {n}', { n: sum }));
      sound.wrong();
      await pause(350);
    }
    sound.whoosh(0.07);
    if (to === 'all') await Promise.all(rules.alive(game).filter((k) => k !== from).map((k) => transfer(from, k, each)));
    else await transfer(from, to, sum);
    await pause(why === 'rent' ? 480 : 380);
    hide();
    ring();
  }

  async function freed({ i, why, sum = 0 }) {
    tell(why === 'double' ? t('Дубль! Двери открылись') : why === 'last' ? t('Лифт починили') : why === 'key' ? t('Ключ подошёл!') : t('Мастер открыл двери'));
    sound.six();
    board.jump(i, 0.8);
    if (sum) await transfer(i, POOL, sum);
    await pause(500);
  }

  /** Ход перешёл дальше: новый круг, подорожание или просто следующий. */
  async function handOver({ i, again, lap, rise }) {
    if (again) {
      tell(t('Дубль! Ещё бросок'));
      await pause(500);
      return;
    }
    refresh();
    if (lap) {
      const last = game.laps && lap === game.laps, left = game.laps ? t('Круг {n} из {all}', { n: lap, all: game.laps }) : '';
      if (last || rise || (game.laps && lap % 5 === 0)) {
        say(last ? t('Последний круг!') : rise ? t('Всё дорожает!') : left, rise ? t('Плата теперь ×{n}', { n: rise }) : last ? t('Потом посчитаем, кто богаче') : '');
        if (last) sound.last();
        else sound.alarm();
        await pause(1500);
      }
    }
    sound.next();
  }

  function offer() {
    const cell = game.players[game.turn].at, { price } = CELLS[cell];
    stow(game.turn);
    ring([cell]);
    show('offer', `${ticket(game, cell)}<p class="price">${coins(price)}</p>`);
    tell(t('Свободно! Берёшь?'));
  }

  // ---------- Торги ----------

  /** Кто впереди и сколько даёт. */
  function showBid() {
    const { cell, price, who } = game.lot, [, , sum, leader] = paper.children;
    sum.innerHTML = price ? coins(price) : t('Кто больше?');
    leader.innerHTML = '<b></b>';
    leader.children[0].textContent = who >= 0 ? nameOf(who) : '';
    leader.className = `leader${who >= 0 ? ` hue-${HUES[who]}` : ''}`;
    say(t('Торги!'), PLACE_NAMES[CELLS[cell].id]());
  }

  /** Торги идут, пока кто-нибудь перебивает: после каждой ставки — ещё time секунд. */
  function openLot(time) {
    const { cell } = game.lot, me = life;
    clearTimeout(hammer);
    until = Date.now() + time * 1000;
    if (!paper.classList.contains('is-lot')) {
      stow(game.turn);
      ring([cell]);
      show('lot', `${ticket(game, cell)}<div class="sand"><i></i></div><p class="price"></p><p class="leader"></p><div class="bids"></div>`);
      sound.alarm();
    }
    showBid();
    if (running) running.cancel();
    running = paper.children[1].children[0].animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], { duration: time * 1000, fill: 'forwards' });
    hammer = setTimeout(async () => {
      if (me !== life || !game || game.phase !== 'lot') return;
      const event = rules.sold(game);
      locked = true;
      hide();
      changed();
      await play(event);
      if (me === life) run();
    }, time * 1000);
  }

  // ---------- Решения ----------

  /** Ответ принят: показать, что вышло, и играть дальше. */
  async function answer(event) {
    if (!event) return;
    const me = life;
    locked = true;
    hide();
    changed();
    await play(event);
    if (me !== life) return;
    seen = game.players.map(({ cash }) => cash);
    if (game.phase === 'ready') {
      locked = false;
      decide();
      changed();
    } else run();
  }

  /** Хлопок над клеткой. Пока на общем телефоне открыты дела, города не видно, и хлопать там не над чем. */
  function burst(cell, count, power) {
    const { x, y } = board.middle(cell);
    if (!table.covered) fx.pop(x, y, { count, power, life: 1 });
    return panAt(x);
  }

  /** Дом построили или продали. */
  const raised = (cell) => sound.thud(0.5, burst(cell, 20, 0.4));

  const DEEDS = { build: rules.build, raze: rules.raze, pawn: rules.pawn, redeem: rules.redeem };

  /** Стройка и залог: можно в любой момент, хоть в чужой ход. */
  function manage(i, what, cell) {
    if (!game || !DEEDS[what]) return false;
    const before = game.players[i].cash;
    if (!DEEDS[what](game, i, cell)) return false;
    credit(i, game.players[i].cash - before);
    refresh();
    raised(cell);
    note({ k: what, i, cell, level: game.level[cell] });
    // Набралось на долг — можно расплатиться.
    if (!locked && game.phase === 'debt') decide();
    changed();
    return true;
  }

  /** Обмен состоялся: показать, кто что получил. */
  function swapped({ from, to, give, take, sum }) {
    seen = game.players.map(({ cash }) => cash);
    refresh();
    give.concat(take).forEach((cell) => burst(cell, 14, 0.35));
    sound.hot();
    note({ k: 'swap', i: from, to, sum: Math.abs(sum) });
    if (!locked && game.phase === 'debt') decide();
    changed();
  }

  // ---------- Кубики в руке ----------

  /** Кубики в телефоне трясут: плитка игрока дрожит, и слышно, как они стучат. */
  function hold(on) {
    if (Boolean(shaking) === on) return;
    if (!on) {
      letGo();
      changed();
      return;
    }
    if (locked || !game || game.phase !== 'ready') return;
    const tile = seat(game.turn), pan = panAt(center(tile.getBoundingClientRect()).x);
    const tilt = calm ? null : tile.animate([-1.6, 1.4, -1, 1.7, -1.6].map((angle, i) => ({ transform: `translateY(${i % 2 ? -3 : 1}%) rotate(${angle}deg)` })), { duration: 260, iterations: Infinity });
    const noise = setInterval(() => sound.rattle(random(0.2, 0.7), pan), 150), enough = setTimeout(() => hold(false), TIRED);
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

  // ---------- Конец ----------

  /** again — всё это уже показывали, сменился только язык. */
  function finale(again) {
    const me = life, order = rules.ranks(game), best = order[0];
    if (!again) stow(best);
    ring();
    refresh();
    say(nameOf(best), t('Победа!'), HUES[best]);
    news.classList.add('grand');
    show('over', `<ol${order.length < 5 ? ' class="few"' : ''}>${order.map((i) => `<li class="hue-${HUES[i]}"><b>${rules.rankOf(game, i)}</b><span class="name"></span><em>${game.players[i].out ? `<b>${t('банкрот')}</b>` : coins(rules.worth(game, i))}</em></li>`).join('')}</ol>`);
    order.forEach((i, k) => (paper.querySelectorAll('.name')[k].textContent = nameOf(i)));
    if (again) return;
    sound.win();
    fx.rain(pads ? 5 : 3.5);
    tellAloud(`${t('Победа!')} ${nameOf(best)}`);
    (async () => {
      for (let lap = 0; lap < 4 && me === life && game && game.phase === 'over'; lap++) {
        await board.jump(best, 0.9);
        await pause(260);
      }
    })();
  }

  // ---------- Партия ----------

  /** Поставить фигурки: в партии — где стоят, до неё — все на старте. */
  function cast(list = game.players) {
    board.cast(list.map((one, i) => ({ shape: shapes[i], hue: HUES[i], name: one.name, at: one.at || 0, gone: Boolean(one.out) })));
  }

  /** Начать всё заново от нынешнего положения: после открытия, новой партии или перезагрузки. */
  function resume() {
    clearTimeout(hammer);
    letGo();
    flying = false;
    out = false;
    hand.show(false);
    seen = game.players.map(({ cash }) => cash);
    past = [];
    taught = new Set(game.lap > 1 ? Object.keys(LESSONS) : []); // продолжаем партию: про клетки уже рассказывали
    echo();
    seatPlayers();
    layout();
    cast();
    refresh();
    hide();
    ring();
    if (game.phase === 'busy') run();
    else {
      locked = false;
      decide();
      changed();
    }
  }

  const table = {
    covered: false, // закрыт ли город другим экраном
    board, plaza, rich, paper, felt,
    get game() {
      return game;
    },
    get locked() {
      return locked;
    },
    get flying() {
      return flying;
    },
    get shaking() {
      return Boolean(shaking);
    },
    get shapes() {
      return shapes;
    },
    get seen() {
      return seen;
    },
    get until() {
      return until;
    },
    get past() {
      return past;
    },
    seat, relayout, hold, manage, say, whisper,
    hue: (i) => HUES[i],
    roll: throwDice,

    /** Купить место, на котором стоит фигурка. */
    buy: () => !locked && answer(rules.buy(game)),

    /** Не брать: место уходит на торги. */
    decline() {
      if (locked || !rules.decline(game)) return;
      hide();
      openLot(FIRST);
      changed();
    },

    /** Игрок i перебивает ставку. sum — сколько он видел на кнопке: не то — значит, его опередили. */
    bid(i, sum) {
      if (!game || game.phase !== 'lot' || !paper.classList.contains('is-lot')) return false; // продолжаем партию, а торги ещё не открылись
      if (sum !== rules.raiseOf(game.lot.price) || !rules.bid(game, i, sum)) return false;
      sound.rise(Math.min(1, sum / (CELLS[game.lot.cell].price * 1.4)), 0.16);
      pop(paper.children[2], 200);
      gulp(i);
      openLot(NEXT);
      changed();
      return true;
    },

    /** Выйти из лифта до броска. */
    unlock: (key) => !locked && answer(rules.leaveLift(game, key)),

    /** Расплатиться; auto — пусть стол сам заложит и продаст что нужно. */
    settle(auto) {
      if (locked || game.phase !== 'debt') return;
      if (auto) rules.raise(game, game.debt.from, game.debt.sum);
      if (!rules.settle(game)) return;
      seen = game.players.map(({ cash }) => cash);
      refresh();
      run();
    },
    quit: () => !locked && answer(rules.quit(game)),

    /** Предложить обмен. Вернёт его номер или null. */
    propose(deal) {
      const id = game ? rules.propose(game, deal) : null;
      if (id) {
        whisper(t('Предложение: {name} → {other}', { name: nameOf(deal.from), other: nameOf(deal.to) }));
        sound.next();
        changed();
      }
      return id;
    },
    accept(id) {
      const deal = game && rules.accept(game, id);
      if (deal) swapped(deal);
      else changed();
      return Boolean(deal);
    },
    refuse(id) {
      const deal = game && game.deals.find((one) => one.id === id);
      if (!deal || !rules.refuse(game, id)) return;
      whisper(t('{name}: обмена не будет', { name: nameOf(deal.to) }));
      changed();
    },

    /** Написать ещё раз, чего мы ждём: кто-то вернулся или сменился язык. */
    remind() {
      if (!game || locked) return;
      const { phase, turn } = game;
      if (phase === 'ready') tell(game.players[turn].stuck ? t('В лифте! Двери откроет дубль') : pads ? t('Кубики в телефоне — бросай!') : t('Нажми, чтобы бросить'));
      else if (phase === 'offer') tell(t('Свободно! Берёшь?'));
      else if (phase === 'debt') dun();
    },

    /** Сменился язык: всё на доске и на плитках пишем заново. */
    relabel() {
      relayout();
      if (!game) return;
      seatPlayers();
      echo();
      const old = paper.querySelector('.ticket');
      if (old && ['offer', 'lot'].includes(game.phase)) {
        old.outerHTML = ticket(game, game.lot ? game.lot.cell : game.players[game.turn].at);
        paper.querySelectorAll('.about b').forEach(squeeze);
        if (game.lot && paper.classList.contains('is-lot')) showBid();
      }
      if (game.phase === 'over' && !locked) finale(true);
      else table.remind();
    },

    /** Игрок пропал: решаем за него и отдаём ход дальше. */
    pass() {
      if (locked || !game) return;
      if (game.phase === 'ready') {
        rules.skip(game);
        run();
      } else if (game.phase === 'offer') table.decline();
      else if (game.phase === 'debt') {
        const { from, sum } = game.debt;
        if (rules.raise(game, from, sum)) table.settle();
        else table.quit();
      }
    },

    /**
     * Показать стол. saved — { game, shapes } или null, если партии ещё нет; from — большой кубик с другого экрана и
     * его камера.
     */
    async open(saved, from, count = 4) {
      const me = ++life;
      locked = true;
      game = saved ? saved.game : null;
      seen = game ? game.players.map(({ cash }) => cash) : []; // телефоны спросят раньше, чем загрузятся картинки
      shapes = (saved && saved.shapes) || FIGURES.slice();
      await board.ready();
      if (me !== life) return;
      if (game) seatPlayers();
      onChange();
      layout();
      cast(game ? game.players : Array.from({ length: count }, () => ({ at: 0 })));
      refresh();
      if (from && from.q) {
        // Большой кубик с главного экрана улетает на середину стола и исчезает.
        hand.show(true);
        hand.put(0, { x: 0, z: 0, q: from.q });
        hand.put(1, { x: 0, z: 0, size: TINY });
        hand.zoom(from.aim, aim, 0.5);
        await hand.fly(0, Object.assign({}, spots()[0], { size: TINY }), { time: 0.5, height: 1.4, twirl: 1 });
        if (me !== life) return;
        hand.show(false);
      }
      if (game) resume();
      else {
        locked = false;
        changed();
      }
    },

    /** Новая партия за тем же столом. */
    begin(names, options, own) {
      life++;
      fx.clear();
      shapes = own.slice();
      game = rules.newGame(names, options);
      resume();
      sound.next();
    },

    /** Партии ещё нет: показать, какие фигурки выбрали count игроков. */
    example(count, own) {
      shapes = own.slice();
      cast(Array.from({ length: count }, () => ({ at: 0 })));
      if (aim) names();
    },

    /** Партию закончили или бросили. */
    reset(count) {
      life++;
      clearTimeout(hammer);
      letGo();
      fx.clear();
      game = null;
      locked = false;
      out = flying = false;
      hand.show(false);
      hide();
      ring();
      past = [];
      echo('');
      say('');
      cast(Array.from({ length: count }, () => ({ at: 0 })));
      changed();
      layout();
      refresh();
    },

    /** Стол уходит с экрана. home — камера главного: туда вылетит большой кубик. */
    async close(home) {
      const me = ++life;
      clearTimeout(hammer);
      letGo();
      fx.clear();
      board.stop();
      ring();
      hand.show(true);
      const start = out ? {} : { x: 0, z: 0, size: TINY, value: 1 + Math.floor(random(0, 6)) };
      if (!out) hand.put(0, start);
      hand.put(1, { x: 0, z: 0, size: TINY });
      hand.zoom(aim || home, home, 0.6);
      await hand.fly(0, { x: 0, z: 0, angle: random(-16, 16), size: 1 }, { time: 0.6, height: 0.7 });
      out = false;
      if (me === life) hand.show(false); // стол могли тут же накрыть снова
      return hand.turn(0);
    },
    names,
  };
  return table;
}
