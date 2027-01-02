// Вечер игр на телефоне: кубик под пальцем, развилки, выбор игры и соперника, а в чужой ход — карта, где
// видно всех. Мини-игры показывает marathon/levers.js.

import { face } from '../art.js';
import { createHandful } from '../dice/handful.js';
import { FIGURES } from '../dice/shapes.js';
import { fillKey, fillNote } from '../farkle/words.js';
import { fx } from '../fx.js';
import { format, plural, t, translate } from '../lang.js';
import { createLevers } from '../marathon/levers.js';
import { findMini } from '../marathon/list.js';
import { rankIn } from '../marathon/show.js';
import { center, pop, squeeze } from '../motion.js';
import { createFist } from '../party/fist.js';
import { shake } from '../party/shake.js';
import { sound } from '../sound/sound.js';
import { COIN, CARD_TEXTS, pictureOf } from './cards.js';
import { DUEL, prize, reach } from './game.js';
import { crowd, left, unpack } from './map.js';
import { cellOf, cellPicture, paintMap } from './paint.js';
import { figure } from './road.js';
import { THEME_HINTS, THEME_NAMES, statusOf } from './words.js';

const SALUTE = 160; // мс между залпами победителя
const PATIENCE = 2500; // столько ждём, что телевизор ответит на нажатие, потом показываем, как у него
const WAYS = ['snow', 'yellow', 'pink']; // цвета дорог на развилке: такие же, как стрелки на телевизоре
const EDGE = 1.5; // поля маленькой карты в шагах

const random = (a, b) => a + Math.random() * (b - a);
/** Число не отрывается от своих слов, когда строка переносится. */
const whole = (text) => text.replace(/ (?=\d)/g, '\u00a0').replace(/(\d) /g, '$1\u00a0');

/** Всё как у других джойстиков, см. README. */
export function createEveningPad(kit) {
  const { view, calm, root, act, headline } = kit;
  root.classList.add('marathon-pad');
  const levers = createLevers(kit);
  const { title, zone, panel, tally, mainKey, moreKey, say, chat } = levers;
  const mine = document.createElement('div'), palm = document.createElement('div');
  mine.className = 'seat tile me';
  mine.innerHTML = '<i class="idol"></i><b class="name"></b><span class="value"></span>';
  palm.className = 'palm'; // не tray: так называют своё место под кубики сами мини-игры
  palm.innerHTML = '<ol class="strip"></ol><button class="call" data-t-label aria-label="Бросить кубик"></button>';
  translate(palm);
  root.insertBefore(palm, panel);
  root.insertBefore(mine, panel);
  const [ahead, call] = palm.children;
  const hand = createHandful(view, 2, { calm });

  let now = null; // последнее от телевизора: { play, me, host, people }
  let map = null; // карта и строка, из которой она распакована
  let packed = '';
  let scene = ''; // что показано
  let drawn = ''; // и для какого вопроса
  let sent = null; // на что уже ответили: { n, time }
  let landing = false; // кубик ещё летит в руку
  let flight = 0;
  let heard = -1; // какая раздача монет была последней
  let aim = null;
  let dots = []; // фишки на маленькой карте
  let worn = ''; // какая фигурка нарисована на своей плитке
  let volley = 0;
  let shots = 0;

  const me = () => now.play.party.ids.indexOf(now.me.id);

  // ---------- Что показать ----------

  function sceneOf({ stage, party }) {
    const i = me(), { ask, turn, doing } = party;
    if (stage === 'cast') return 'cast';
    if (stage === 'over') return 'over';
    if (stage === 'board') return 'board';
    if (ask && ask.who === i) return ask.kind === 'roll' ? 'hand' : ask.kind;
    return turn === i && doing === 'roll' ? 'air' : 'wait';
  }

  function render(next) {
    now = next;
    const { play } = now, { party } = play, i = me();
    if (i < 0) return;
    root.className = root.className.replace(/ ?hue-\w+/g, '') + ` hue-${party.hues[i]}`;
    mine.className = `seat tile me hue-${party.hues[i]}`;
    if (party.map !== packed) {
      packed = party.map;
      map = packed ? unpack(packed) : null;
      drawn = '';
    }
    headline(party.laps > 1 && play.stage !== 'over' ? `${t('Твой круг: {n} из {all}', { n: party.lap[i] + 1, all: party.laps })}${party.rush ? ' · ×2' : ''}` : t('Вечер игр'));
    // Идёт мини-игра: прячем всё своё раньше, чем она начнёт мерить место под рычаги.
    const busy = ['intro', 'count', 'play'].includes(play.stage);
    if (busy) put('');
    levers.render(next);
    listen(party, i);
    if (play.stage !== 'over') root.classList.remove('won');
    if (busy) return;
    // Телевизор ещё не ответил на наше нажатие: здесь уже новее, чем у него.
    if (sent && party.ask && party.ask.n === sent.n && Date.now() - sent.time < PATIENCE) return;
    sent = null;
    const following = sceneOf(play);
    if (following !== scene) put(following);
    show();
  }

  /** Монет стало больше или меньше: телефон это покажет и вздрогнет. */
  function listen({ note, coins, names, hues, shapes, pockets }, i) {
    if (heard < 0) heard = note.n;
    const value = `${COIN}<b>${format(coins[i])}</b><em>${coins.length > 1 && now.play.stage !== 'cast' ? t('{n}-е место', { n: rankIn(coins, i) }) : ''}</em>${pockets[i] > 1 ? '<i class="pocket two"></i>' : ''}${pockets[i] % 2 ? '<i class="pocket charm"></i>' : ''}`;
    const [idol, name, box] = mine.children;
    if (box.dataset.html !== value) {
      box.innerHTML = box.dataset.html = value;
      box.querySelectorAll('.two').forEach((el) => (el.innerHTML = pictureOf('luck')));
      box.querySelectorAll('.charm').forEach((el) => (el.innerHTML = pictureOf('charm')));
    }
    if (name.textContent !== names[i]) {
      name.textContent = names[i];
      squeeze(name);
    }
    if (worn !== `${shapes[i]}-${hues[i]}`) {
      worn = `${shapes[i]}-${hues[i]}`;
      idol.textContent = '';
      if (shapes[i]) idol.append(portrait(shapes[i], hues[i], 34));
    }
    if (note.n === heard) return;
    heard = note.n;
    const sum = note.sums[i];
    if (!sum || now.play.stage !== 'road') return;
    const el = document.createElement('b');
    el.className = `float ${sum > 0 ? 'good' : 'bad'}`;
    el.textContent = sum > 0 ? `+${sum}` : `−${-sum}`;
    mine.append(el);
    setTimeout(() => el.remove(), 1300);
    pop(box, 300);
    if (sum > 0) sound.coin();
    if (navigator.vibrate) navigator.vibrate(sum > 0 ? 30 : [60, 50, 90]);
  }

  /** Фигурка картинкой: size — ширина подставки в пикселях. */
  function portrait(shape, hue, size) {
    const { body } = view.portrait(figure(shape, hue), { unit: Math.round(size / 0.62), tilt: 44, far: 14 }), copy = document.createElement('canvas');
    copy.width = body.canvas.width;
    copy.height = body.canvas.height;
    copy.getContext('2d').drawImage(body.canvas, 0, 0);
    copy.style.width = `${body.width}px`;
    copy.style.height = `${body.height}px`;
    return copy;
  }

  /** Сменить сцену. */
  function put(next) {
    if (scene === next && root.dataset.scene === next) return;
    const before = scene, my = ++flight;
    scene = next;
    drawn = '';
    root.dataset.scene = next;
    landing = false;
    fist.open();
    zone.className = 'zone';
    zone.textContent = '';
    if (next === 'hand') {
      layout();
      landing = true;
      hand.show(true);
      if (navigator.vibrate) navigator.vibrate(60);
      sound.next();
      pop(title);
      const some = dice();
      [0, 1].forEach((k) => hand.put(k, { x: random(-1, 1), z: some.includes(k) ? beyond() : 60, value: 1 + Math.floor(random(0, 6)), angle: random(-60, 60) }));
      Promise.all(some.map((k) => hand.fly(k, Object.assign({ angle: random(-9, 9) }, spots()[k]), { time: 0.5, height: 1.6, twirl: 1, delay: k * 0.07 }))).then(() => {
        if (my !== flight) return;
        landing = false;
        show();
      });
    } else if (before === 'hand' && next !== 'air') hand.show(false);
    if (!['hand', 'air'].includes(next)) {
      hand.show(false);
      view.draw({ dice: [] });
    }
  }

  function show() {
    if (!now || !scene) return;
    const { play, host, people } = now, { party } = play, i = me(), { ask, turn, doing, names } = party, rate = party.rush ? 2 : 1, twice = party.rush ? ' · ×2' : '';
    const key = `${scene}${ask ? ask.n : ''}${play.step}`, fresh = key !== drawn;
    drawn = key;
    fillKey(mainKey, '');
    fillKey(moreKey, '');
    fillNote(tally, []);
    chat(scene === 'wait' || scene === 'board' || (scene === 'over' && !root.classList.contains('won')));

    if (scene === 'cast') showCast(fresh);
    else if (scene === 'hand') {
      const why = ask.why;
      if (!fist.held) say(why ? CARD_TEXTS[why].title() : t('Твой ход!'), party.dice > 1 ? t('Кубиков два! Смахни их вверх') : shake.on ? t('Встряхни телефон или смахни кубик') : t('Смахни кубик вверх'));
      if (fresh) showAhead(why ? [] : reach(map, party.at[i], 6 * party.dice, null, goesOn(party, i)));
      if (party.nudged && navigator.vibrate) navigator.vibrate([80, 60, 80]);
      call.hidden = landing || Boolean(sent);
      fillKey(mainKey, t('Бросить'), '', !landing && !sent);
      fillKey(moreKey, t('Вся карта'), '', !party.peek);
    } else if (scene === 'air') say(t('Смотри на телевизор'));
    else if (scene === 'fork') {
      say(t('Развилка!'), t('Осталось шагов: {n}', { n: ask.more }));
      if (fresh) showFork(ask, party.at[i], party.coins[i], goesOn(party, i));
      fillKey(moreKey, t('Вся карта'), '', !party.peek);
    } else if (scene === 'game') {
      say(t('Во что играем?'), t('Выбираешь за всех'));
      if (fresh) choose(ask.options.map((id) => {
        const def = findMini(id), n = names.length, top = prize(1, n, def.short, party.rush), low = prize(n, n, def.short, party.rush);
        return { html: `<b>${def.title()}</b><span>${def.short ? t('Перебивка') : t('Мини-игра')}: +${top}…${low < 0 ? `−${-low}` : low}</span>` };
      }));
    } else if (scene === 'rival' || scene === 'victim') {
      say(scene === 'rival' ? t('Дуэль! С кем?') : t('У кого стащить?'), scene === 'rival' ? t('Кто проиграет, отдаст {n} монет', { n: DUEL * rate }) : `${t('Кот унесёт 4 монеты')}${twice}`);
      if (fresh) choose(ask.rivals.map((k) => ({ html: `<b class="name"></b><span>${COIN}<em>${format(party.coins[k])}</em></span>`, name: names[k], hue: party.hues[k] })), ask.rivals.length > 4 ? 'two' : '');
    } else if (scene === 'guess') {
      say(t('Чёт или нечет?'), `${t('Угадаешь — плюс 6 монет, а нет — минус 3')}${twice}`);
      if (fresh) choose([{ html: `<b>${t('Нечет')}</b><span class="faces">${[1, 3, 5].map(face).join('')}</span>` }, { html: `<b>${t('Чёт')}</b><span class="faces">${[2, 4, 6].map(face).join('')}</span>` }]);
    } else if (scene === 'board') {
      const place = play.places[i], gain = play.gains[i], def = findMini(play.id);
      headline(def.title());
      if (fresh) {
        if (place === 1) sound.gain(400, 0);
        if (navigator.vibrate) navigator.vibrate(place === 1 ? [40, 60, 40, 60, 120] : 30);
        pop(title, 380);
      }
      say(place ? t('{n}-е место', { n: place }) : def.title(), gain ? `${gain > 0 ? `+${gain}` : `−${-gain}`} ${plural('монета|монеты|монет', Math.abs(gain))}` : t('Все при своих'));
    } else if (scene === 'over') showOver(fresh, i, leads(host), people);
    else showWait(fresh, { party, i, ask, turn, doing, names });
  }

  const leads = (host) => host === now.me.id;
  /** Круг ещё не последний: за финишем дорога продолжается. */
  const goesOn = ({ lap, laps }, i) => lap[i] < laps - 1;

  // ---------- Чужой ход: карта ----------

  function showWait(fresh, { party, i, ask, turn, doing, names }) {
    const after = turn >= 0 && now.play.stage === 'road' && next(party, turn) === i;
    if (now.play.stage === 'medals') say(t('Награды вечера'), t('Смотри на телевизор'));
    else if (turn < 0) say(party.round > 1 ? t('Раунд {n}', { n: party.round }) : t('Вечер игр'), t('Смотри на телевизор'));
    else if (turn === i) say(party.rolled.length ? t('Выпало {n}', { n: party.rolled.join(' + ') }) : t('Твой ход!'), party.card in CARD_TEXTS ? CARD_TEXTS[party.card].title() : t('Смотри на телевизор'));
    else {
      const status = party.hold ? t('Трясёт кубик…') : ask ? (ask.kind === 'roll' ? t('Берёт кубик') : statusOf(doing, ask.kind, party.dice)) : party.card in CARD_TEXTS ? CARD_TEXTS[party.card].title() : '';
      say(t('Ходит {name}', { name: names[turn] }), after && !status ? t('Следующий ход твой') : status);
    }
    if (!map) {
      zone.textContent = '';
      return;
    }
    if (!zone.querySelector('.little')) drawLittle();
    const wide = zone.querySelector('.widen');
    wide.disabled = !(now.play.stage === 'road' && ask && !party.peek && !party.hold);
    const place = (k) => (map.ring && party.at[k] === map.length ? 0 : party.at[k]); // у кольца финиш там же, где старт
    dots.forEach((dot, k) => {
      const at = place(k), [x, y] = map.spots[at], same = names.map((name, j) => j).filter((j) => place(j) === at), [dx, dy] = crowd(same.length, map.kinds[at])[same.indexOf(k)], { step } = drawLittle;
      dot.style.transform = `translate(${((x + dx + map.width / 2 + EDGE) * step).toFixed(1)}px, ${((y + dy + map.height / 2 + EDGE) * step).toFixed(1)}px)`;
      dot.className = `dot hue-${party.hues[k]}${k === turn ? ' turn' : ''}${k === i ? ' mine' : ''}`;
      dot.style.zIndex = k === turn ? 3 : k === i ? 2 : 1;
    });
  }

  /** Кто ходит после turn: дошедшие до финиша больше не ходят. */
  function next({ ids, ends }, turn) {
    for (let k = 1; k < ids.length; k++) if (!ends[(turn + k) % ids.length]) return (turn + k) % ids.length;
    return -1;
  }

  /** Маленькая карта: рисуем один раз, а дальше двигаем только фишки. */
  function drawLittle() {
    const signs = [['game', t('Мини-игра')], ['duel', t('Дуэль')], ['what', t('Сюрприз')], ['again', t('Ещё бросок')], ['ahead', t('Вперёд')], ['behind', t('Назад')]];
    zone.innerHTML = `<div class="little"><canvas></canvas></div><ul class="legend">${signs.map(([, name]) => `<li><span>${name}</span></li>`).join('')}</ul><button class="widen">${t('Показать карту на телевизоре')}</button>`;
    signs.forEach(([kind], k) => zone.children[1].children[k].prepend(cellPicture({ kind, n: 2 }, 22)));
    const [box, legend, wider] = zone.children, [canvas] = box.children, rect = zone.getBoundingClientRect(), left = wider.getBoundingClientRect().height + 8;
    legend.hidden = rect.height < 330;
    rect.height -= left + (legend.hidden ? 0 : legend.getBoundingClientRect().height + 8);
    const wide = map.width + 2 * EDGE, tall = map.height + 2 * EDGE, step = Math.min(rect.width / wide, rect.height / tall) || 10, ratio = Math.min(window.devicePixelRatio || 1, 3);
    drawLittle.step = step;
    Object.assign(box.style, { width: `${wide * step}px`, height: `${tall * step}px`, fontSize: `${step}px` });
    canvas.width = Math.round(wide * step * ratio);
    canvas.height = Math.round(tall * step * ratio);
    const pen = canvas.getContext('2d');
    pen.setTransform(step * ratio, 0, 0, step * ratio, canvas.width / 2, canvas.height / 2);
    paintMap(pen, map, { words: false, fine: step * ratio > 22 });
    dots = now.play.party.ids.map(() => {
      const dot = document.createElement('i');
      box.append(dot);
      return dot;
    });
  }

  // ---------- Вопросы ----------

  /** Кнопки на выбор: list — [{ html, name, hue, off }]. */
  function choose(list, more = '') {
    zone.innerHTML = `<div class="options ${more}">${list.map(({ html, off }, k) => `<button class="key" data-k="${k}"${off ? ' disabled' : ''}>${html}</button>`).join('')}</div>`;
    list.forEach(({ name, hue }, k) => {
      const key = zone.querySelectorAll('.key')[k];
      if (hue) key.className = `key hue hue-${hue}`;
      if (name) key.querySelector('.name').textContent = name;
    });
    zone.querySelectorAll('.key > b').forEach(squeeze);
  }

  function showFork({ ways, more }, at, coins, on) {
    choose(ways.map(([cell, lane], k) => {
      const road = map.lanes[lane], entry = lane >= 0 && road.from === at, toll = entry ? road.toll : 0;
      const price = toll && (coins < toll ? t('Нужно {n} монеты', { n: toll }) : t('Вход: {n} монеты', { n: toll }));
      const hint = !entry ? (on ? t('До конца круга: {n}', { n: left(map, cell) + 1 }) : t('До финиша: {n}', { n: left(map, cell) + 1 })) : [price || THEME_HINTS[road.theme](), road.more < 0 ? t('короче на {n}', { n: -road.more }) : road.more > 0 ? t('длиннее на {n}', { n: road.more }) : ''].filter(Boolean).map(whole).join(' · ');
      return { off: coins < toll, html: `<i class="turnoff ${WAYS[k]}"></i><b>${lane >= 0 ? THEME_NAMES[road.theme]() : t('Главная дорога')}</b><span>${hint}</span><em></em>` };
    }), 'roads');
    const here = map.spots[at];
    ways.forEach(([cell, lane], k) => {
      const key = zone.querySelectorAll('.key')[k], [x, y] = map.spots[cell], cells = reach(map, at, more, { cell, lane }, on);
      const angle = Math.atan2(y - here[1], x - here[0]);
      key.querySelector('.turnoff').innerHTML = `<svg viewBox="-50 -50 100 100" style="transform:rotate(${angle}rad)"><path d="M-30-34 34 0l-64 34 14-34z"/></svg>`;
      key.querySelector('em').append(cellPicture(cellOf(map, cells[cells.length - 1]), 38));
    });
  }

  /** Что ждёт впереди: на сколько выпадет, туда и попадёшь. */
  function showAhead(cells) {
    ahead.textContent = '';
    ahead.classList.toggle('two', cells.length > 6);
    let split = false;
    cells.forEach((cell, k) => {
      const li = document.createElement('li');
      li.innerHTML = `<b>${k + 1}</b>`;
      li.prepend(cellPicture(cellOf(map, cell), cells.length > 6 ? 34 : 42));
      li.classList.toggle('maybe', split); // за развилкой может быть и по-другому
      split = split || map.kinds[cell] === 'fork';
      ahead.append(li);
    });
  }

  function answer(k) {
    const { ask } = now.play.party;
    if (sent || !ask || ask.who !== me()) return;
    sent = { n: ask.n, time: Date.now() };
    act({ do: 'answer', at: ask.n, k });
    sound.key();
  }

  zone.addEventListener('click', (event) => {
    if (event.target.closest('.widen')) act({ do: 'map', light: 1 });
    const key = event.target.closest('.key');
    if (!key || !now) return;
    if (scene === 'cast') {
      act({ do: 'figure', id: key.dataset.id });
      sound.key();
      return;
    }
    if (!['fork', 'game', 'rival', 'victim', 'guess'].includes(scene) || sent) return;
    answer(Number(key.dataset.k));
    zone.querySelectorAll('.key').forEach((one) => one.setAttribute('aria-pressed', String(one === key)));
    zone.classList.add('chosen');
  });

  // ---------- Выбор фигурки ----------

  function showCast(fresh) {
    const { shapes, hues, names } = now.play.party, i = me(), done = shapes[i];
    say(done ? t('Отличный выбор!') : t('Выбери фигурку'), done ? t('Ждём остальных') : t('Она пойдёт по карте вместо тебя'));
    if (fresh || !zone.querySelector('.figures')) {
      zone.innerHTML = `<div class="figures">${FIGURES.map((shape) => `<button class="key" data-id="${shape}"><i></i><b class="name"></b></button>`).join('')}</div>`;
      FIGURES.forEach((shape, k) => zone.querySelectorAll('.key i')[k].append(portrait(shape, hues[i], 58)));
    }
    zone.querySelectorAll('.key').forEach((key, k) => {
      const who = shapes.indexOf(FIGURES[k]);
      key.disabled = Boolean(done) || who >= 0;
      key.setAttribute('aria-pressed', String(who === i));
      key.classList.toggle('taken', who >= 0 && who !== i);
      const label = key.children[1], name = who >= 0 ? names[who] : '';
      if (label.textContent === name) return;
      label.textContent = name;
      squeeze(label);
    });
  }

  // ---------- Конец ----------

  function showOver(fresh, i, host, people) {
    const { coins, names } = now.play.party, place = rankIn(coins, i), best = place === 1;
    if (fresh) {
      root.classList.toggle('won', best);
      pop(title, 420);
      if (best) fx.rain(3.5, 40);
      zone.innerHTML = `<div class="hero"></div><p class="sum"><b>${format(coins[i])}</b><span>${plural('монета|монеты|монет', coins[i])}</span></p>`;
    }
    const first = names[coins.indexOf(Math.max(...coins))];
    say(best ? t('Победа!') : t('{n}-е место', { n: place }), best ? t('Касайся экрана: на телевизоре салют') : t('Первое место: {name}', { name: first }));
    chat(!best);
    if (host) {
      fillKey(mainKey, t('Ещё раз'));
      fillKey(moreKey, t('Сменить игроков'));
    } else {
      const leader = people.find((one) => one.id === now.host);
      if (leader) fillNote(tally, [t('Дальше решает {name}', { name: leader.name })]);
    }
    if (!fresh) return;
    // Своя фигурка над числом — если над ним хватает места.
    const { shapes, hues } = now.play.party, room = zone.clientHeight / 2 - 90;
    if (shapes[i] && room > 90) zone.children[0].append(portrait(shapes[i], hues[i], Math.min(100, room / 1.9)));
  }

  zone.addEventListener('pointerdown', ({ clientX: x, clientY: y }) => {
    if (!now || scene !== 'over' || !root.classList.contains('won') || Date.now() - volley < SALUTE) return;
    volley = Date.now();
    fx.pop(x, y, { count: 18, power: 0.5, life: 1.2 });
    sound.mark(true, 1 + (shots++ % 8));
    act({ do: 'fire', x: x / innerWidth, y: y / innerHeight, light: 1 });
  });

  // ---------- Кубик ----------

  const dice = () => (now && now.play.party.dice > 1 ? [0, 1] : [0]);

  function layout() {
    const rect = call.getBoundingClientRect();
    if (!rect.height) return;
    const unit = Math.min(rect.height / 2.7, rect.width / 4.4, 96), { x, y } = center(rect);
    aim = { x, y: y + unit * 0.25, unit, far: 11 };
    view.aim(aim);
    root.style.setProperty('--die-width', `${unit}px`);
  }

  /** Где кубики лежат, пока их не взяли. */
  const spots = () => (dice().length > 1 ? [{ x: -0.68, z: 0.1, size: 1 }, { x: 0.68, z: -0.1, size: 1 }] : [{ x: 0, z: 0, size: 1.15 }]);
  /** За верхним краем экрана — там, где телевизор. */
  const beyond = () => view.spotAt(aim ? aim.x : 0, -140).z;

  function roll() {
    if (sent || landing || scene !== 'hand') return;
    const some = dice();
    fist.open();
    answer(1);
    flight++;
    scene = 'air';
    root.dataset.scene = 'air';
    sound.whoosh(0.12);
    some.forEach((k) => hand.fly(k, { x: random(-0.6, 0.6), z: beyond() - 2, size: 1.2 }, { time: 0.36, height: 1.4, twirl: 1 }));
    ahead.textContent = '';
    call.hidden = true;
    fillKey(mainKey, '');
    fillKey(moreKey, '');
    say(t('Смотри на телевизор'));
  }

  const fist = createFist({
    view, hand, call, act, say,
    low: () => mine.getBoundingClientRect().top - 4,
    words: { fly: () => t('Отпустишь — полетит'), stay: () => t('Отпустишь — останется'), stop: () => t('Остановишься — полетит') },
    may: () => !sent && !landing && scene === 'hand',
    take: () => ({ dice: dice(), spots: spots() }),
    roll,
    back() {
      dice().forEach((k) => hand.fly(k, spots()[k], { time: 0.3, height: 0.3 }));
      show();
    },
  });

  mainKey.addEventListener('click', () => {
    if (scene === 'hand') roll();
    else if (scene === 'over') act({ do: 'again' });
  });
  moreKey.addEventListener('click', () => act({ do: scene === 'over' ? 'lobby' : 'map', light: scene === 'over' ? undefined : 1 }));
  // Палец, который ведут от самого края экрана, айфон принимает за «назад» и уводит со страницы.
  root.addEventListener('touchstart', (event) => {
    if (now && now.play.stage === 'play' && !event.target.closest('button')) event.preventDefault();
  }, { passive: false });

  return {
    render,
    relabel() {
      drawn = '';
      if (scene === 'wait') zone.textContent = ''; // подписи под картой тоже переведутся
      if (now) render(now);
    },
    start() {
      levers.start();
      shake.listen(fist.motion);
    },
    tell: levers.tell,
    layout() {
      levers.layout();
      if (!now) return;
      if (scene === 'wait') {
        zone.textContent = '';
        show();
      } else if (scene === 'hand') {
        layout();
        dice().forEach((k) => hand.put(k, Object.assign({ q: hand.turn(k) }, spots()[k])));
      }
    },
    stop() {
      shake.listen(null);
      flight++;
      hand.show(false);
      fist.open();
      now = map = null;
      packed = scene = drawn = worn = '';
      heard = -1;
      sent = null;
      levers.stop();
      fx.clear();
    },
  };
}
