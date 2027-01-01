// Показ одной мини-игры на телевизоре: карточка с правилами, отсчёт и сама игра. Череду игр, очки и
// таблицы ведёт тот, кто показ заказал: марафон или вечер игр.

import { SHORTS, MINIS } from './list.js';
import { createScene } from './scene.js';
import { format, t } from '../lang.js';
import { power } from '../power.js';
import { safely } from '../safe.js';
import { CROWN, face, write } from '../art.js';
import { fx } from '../fx.js';
import { center, count, pop, squeeze } from '../motion.js';
import { standing } from './plan.js';
import { isKeys, tidy } from './press.js';
import { panAt, sound } from '../sound/sound.js';

const SPIN = 1500; // мс: столько мелькают названия, пока выбирается следующая игра
const TICK = 620; // мс на каждый шаг отсчёта «три, два, один»
const CALL = 4; // столько опоздавших называем по именам
const BOARD = 5600; // столько на экране таблица
const DROP = 0.05; // секунд: длиннее кадр не бывает, даже если телевизор задумался

export const pause = (ms) => new Promise((done) => setTimeout(done, ms));

/** Место игрока i, если очки у всех такие; у равных оно одно на всех. */
export const rankIn = (totals, i) => 1 + totals.filter((total) => total > totals[i]).length;

/**
 * changed() — разослать телефонам новое состояние; tell(телефон, записка) — шепнуть одному;
 * moods — музыка на каждом этапе, если нужна особенная.
 */
export function createShow({ view, calm, root, changed, tell, moods = {} }) {
  root.innerHTML = '<div class="scene"></div><div class="fuse away"><i></i></div><section class="card away"></section><ol class="folk"></ol>';
  const [stageRoot, fuse, card, folk] = root.children;

  let cast = []; // кто играет: [{ id, name, hue }], по порядку плиток
  let people = []; // кто в комнате и на связи ли
  let stage = 'rest'; // 'intro' — правила, 'count' — отсчёт, 'play' — игра; остальные этапы придумывает заказчик
  let life = 0; // меняется с каждым новым показом: старый дальше не идёт
  let now = null; // текущая мини-игра: { def, half, scene, players }
  let def = null; // и какая она: известна раньше, чем готова её сцена
  let ready = []; // кто уже нажал «Готов!»
  let spin = false; // названия ещё мелькают: телефонам рано знать, что выпало
  let hurry = null; // разбудить ожидание раньше времени
  let began = 0; // когда началась сама игра
  let step = Date.now() % 1e9; // номер этапа: нажатие годится, только если телефон видел именно его
  let beat = 0;
  let before = 0;

  const online = (id) => people.some((one) => one.id === id && one.on);

  function enter(next) {
    stage = next;
    root.dataset.stage = next;
    // Холст с кубиками лежит поверх всего: пока на экране карточка, он не должен её закрывать.
    document.body.classList.toggle('veiled', next === 'intro' || next === 'board');
    step++;
    const mood = { play: 2, over: 0 };
    sound.mood = next in moods ? moods[next] : next in mood ? mood[next] : 1;
  }

  // ---------- Плитки игроков ----------

  const names = () => Array.from(folk.children).forEach((seat) => squeeze(seat.children[0]));

  /** Кто за столом. */
  function seat(list) {
    cast = list;
    folk.innerHTML = cast.map(({ hue }) => `<li class="seat tile hue-${hue}"><b class="name"></b><span class="value"></span>${CROWN}</li>`).join('');
    folk.className = `folk of-${cast.length}`;
    cast.forEach(({ name }, i) => (folk.children[i].children[0].textContent = name));
    names();
  }

  /** Кто пропал со связи. value(i) — что написать на плитке; во время игры ими распоряжается она сама. */
  function label(value) {
    cast.forEach(({ id }, i) => {
      const tile = folk.children[i];
      tile.classList.toggle('lost', !online(id));
      if (stage === 'play') return;
      tile.dataset.mood = stage === 'intro' && ready.includes(i) ? 'done' : '';
      if (value) write(tile.children[1], value(i));
    });
  }

  /** Строка под правилами: что делать, а когда кто-то уже готов — кого ещё ждём. */
  function urge() {
    if (stage !== 'intro' || !card.classList.contains('open')) return;
    const late = cast.filter(({ id }, i) => online(id) && !ready.includes(i));
    card.children[3].textContent = ready.length && late.length && late.length <= CALL ? t('Ждём: {names}', { names: late.map(({ name }) => name).join(', ') }) : t('Жмите «Готов!» на телефонах');
  }

  // ---------- Показ ----------

  /** Подождать ms или пока кто-нибудь не поторопит. Без ms — только второе. */
  const linger = (ms) => new Promise((done) => {
    const timer = ms === undefined ? 0 : setTimeout(done, ms);
    hurry = () => {
      clearTimeout(timer);
      done();
    };
  });

  /** Сцена для мини-игры: она уже стоит за карточкой с правилами. */
  function setUp() {
    const players = cast.map(({ id, name, hue }, i) => ({ i, id, name, hue, on: online(id) }));
    let finish = () => {};
    const over = new Promise((done) => (finish = done));
    const scene = createScene({ view, calm, root: stageRoot, players, seats: folk, fuse, changed: () => stage === 'play' && changed(), tell: (i, note) => tell(cast[i].id, note), done: finish });
    stageRoot.className = `scene ${def.id}-tv`;
    now = { def, scene, players, over };
    now.half = def.tv(scene);
    if (now.half.layout) now.half.layout();
    if (now.half.frame) {
      before = performance.now();
      cancelAnimationFrame(beat);
      beat = requestAnimationFrame(frame);
    }
  }

  function frame(time) {
    if (!now || !now.half.frame) return;
    beat = requestAnimationFrame(frame);
    power.tick(time);
    const passed = Math.min(Math.max(0, time - before) / 1000, DROP);
    before = time;
    now.half.frame(passed, stage === 'play');
  }

  /** Убрать мини-игру со сцены. */
  function clear() {
    cancelAnimationFrame(beat);
    if (!now) return;
    // Мини-игра могла и сломаться: на сцене она остаться не должна.
    const { half, scene } = now;
    now = null;
    safely(() => half && half.stop && half.stop());
    safely(() => scene.close());
    stageRoot.className = 'scene';
  }

  /**
   * Рассказать правила мини-игры next. Они на экране, пока не нажмут «Готов!» все, кто на связи. kind — что написать над
   * названием; draw — помелькать другими названиями, будто её вытянули из мешка. Вернёт false, если показ за это время отменили.
   */
  async function introduce(next, { kind, draw = true }) {
    const me = ++life;
    if (hurry) hurry();
    clear();
    def = next;
    ready = [];
    spin = draw && !calm;
    enter('intro');
    label();
    card.className = 'card intro';
    card.innerHTML = '<p class="kind"></p><h1></h1><p class="rule"></p><p class="go"></p>';
    const [over, title, rule] = card.children;
    over.textContent = kind;
    pop(card, 380);
    changed();
    // Названия мелькают всё медленнее и останавливаются на том, что выпало.
    const others = MINIS.concat(SHORTS).filter(({ id, short }) => id !== def.id && Boolean(short) === Boolean(def.short));
    for (let spent = 0, gap = 70, k = Math.floor(Math.random() * 90); spin && others.length > 1 && spent < SPIN; spent += gap, gap *= 1.17, k++) {
      title.textContent = others[k % others.length].title();
      title.className = 'spin';
      squeeze(title);
      sound.tick(0.4);
      await pause(gap);
      if (me !== life) return false;
    }
    spin = false;
    changed();
    title.className = '';
    title.textContent = def.title();
    squeeze(title);
    pop(title);
    sound.next();
    rule.textContent = def.rule(cast.length);
    card.classList.add('open');
    urge();
    setUp();
    const read = linger();
    check(); // может быть, все уже нажали
    await read;
    if (me !== life) return false;
    hurry = null;
    await pause(ready.length ? 250 : 0);
    return me === life;
  }

  /** Отсчёт и сама игра. Вернёт места игроков или null, если показ отменили. */
  async function play() {
    const me = life;
    enter('count');
    card.classList.add('away'); // остальные классы нужны, пока карточка тает
    names();
    changed();
    if (def.count !== false) {
      const digits = document.createElement('div');
      digits.className = 'digits-in';
      root.append(digits);
      for (let n = 3; n > 0 && me === life; n--) {
        digits.innerHTML = face(n);
        pop(digits.children[0], 260);
        sound.tick(1, 3 - n);
        await pause(TICK);
      }
      digits.remove();
    } else await pause(500);
    if (me !== life) return null;
    enter('play');
    cast.forEach((one, i) => now.scene.seat(i, '', ''));
    label();
    if (def.count !== false) sound.go();
    began = Date.now();
    now.half.start();
    changed();
    const places = await now.over;
    if (me !== life) return null;
    await pause(def.rest === undefined ? 1100 : def.rest);
    return me === life ? places : null;
  }

  // ---------- После игры ----------

  /**
   * Таблица: сначала кто какое место занял и сколько за это получил, потом у кого сколько стало всего.
   * title и sum — заголовки, places и gains — места и прибавки, was и totals — счёт до и после, loud —
   * насколько громко радоваться.
   */
  async function board({ title: called, sum, places, gains, was, totals, loud }) {
    const me = life;
    enter('board');
    folk.childNodes.forEach((one) => (one.dataset.mood = ''));
    changed();
    card.className = 'card result open';
    card.innerHTML = `<h1></h1><ol>${cast.map(({ hue }) => `<li class="hue-${hue}"><i></i><b class="name"></b><em></em><span></span></li>`).join('')}</ol>`;
    const [title, list] = card.children, rows = Array.from(list.children);
    title.textContent = called;
    squeeze(title);
    list.className = `of-${rows.length}`;
    const put = (order, marks) => order.forEach((i, k) => {
      rows[i].style.transform = `translateY(${k * 100}%)`;
      rows[i].children[0].textContent = marks(i, k);
    });
    rows.forEach((row, i) => {
      row.style.height = `${100 / rows.length}%`;
      row.children[1].textContent = cast[i].name;
      squeeze(row.children[1]);
      row.children[2].textContent = !gains[i] ? '' : gains[i] > 0 ? `+${gains[i]}` : `−${-gains[i]}`;
      row.children[3].textContent = format(was[i]);
      row.classList.toggle('first', places[i] === 1);
    });
    const byPlace = cast.map((one, i) => i).sort((a, b) => (places[a] || 99) - (places[b] || 99) || was[b] - was[a]);
    put(byPlace, (i) => places[i] || '–');
    pop(card, 380);
    if (places.includes(1)) sound.gain(loud, 0.1);
    if (!calm) rows.forEach((row, i) => row.children[2].animate([{ transform: 'scale(0)' }, { transform: 'scale(1.3)', offset: 0.7 }, { transform: 'scale(1)' }], { duration: 420, delay: 250 + 110 * byPlace.indexOf(i), fill: 'backwards', easing: 'ease-out' }));
    await linger(BOARD * 0.45);
    if (me !== life) return;
    // Очки вливаются в общий счёт, и строчки меняются местами.
    title.textContent = sum;
    squeeze(title);
    rows.forEach((row, i) => {
      row.children[2].classList.add('off');
      row.classList.remove('first');
      count(row.children[3], was[i], totals[i], format);
    });
    await pause(calm ? 0 : 380);
    if (me !== life) return;
    const order = standing(totals), some = totals.some(Boolean); // очков ещё ни у кого нет — нет и первого
    put(order, (i) => (some ? rankIn(totals, i) : '–'));
    if (some) rows[order[0]].classList.add('first');
    label((i) => format(totals[i]));
    sound.whoosh(0.08);
    await linger(BOARD * 0.55);
    if (me === life) clear();
  }

  /** Конец: пьедестал и салют. print(очки) — как их написать, win — что написать наверху, deck(место, игрок) — чем украсить ступеньку. */
  function podium(totals, print, win = t('Победа!'), deck = () => {}) {
    const me = life;
    clear();
    enter('over');
    const order = standing(totals), rank = (i) => rankIn(totals, i), three = [1, 0, 2].filter((k) => order[k] !== undefined);
    card.className = 'card final open';
    card.innerHTML = `<h1></h1><div class="podium">${three.map((k) => `<div class="step at-${rank(order[k])} hue-${cast[order[k]].hue}"><b class="name"></b><span></span><i></i></div>`).join('')}</div>`;
    card.children[0].textContent = order.filter((i) => rank(i) === 1).length > 1 ? t('Победила дружба!') : win;
    squeeze(card.children[0]);
    three.forEach((k, at) => {
      const i = order[k], step = card.children[1].children[at], [name, total, block] = step.children;
      name.textContent = cast[i].name;
      squeeze(name);
      total.textContent = print(totals[i]);
      block.textContent = rank(i);
      deck(step, i);
      if (!calm) step.animate([{ transform: 'translateY(110%)' }, { transform: 'none' }], { duration: 700, delay: [900, 450, 0][k], fill: 'backwards', easing: 'cubic-bezier(0.2, 1.3, 0.4, 1)' });
    });
    cast.forEach((one, i) => {
      folk.children[i].dataset.mood = rank(i) === 1 ? 'lead' : '';
      write(folk.children[i].children[1], format(totals[i]));
    });
    changed();
    setTimeout(() => {
      if (me !== life) return;
      sound.win();
      fx.rain(5);
    }, calm ? 0 : 900);
  }

  /** Победитель коснулся своего телефона в точке (x, y): туда же летит ракета. */
  function salute({ id }, { x, y }) {
    const spot = (v, a, b) => a + (b - a) * Math.min(1, Math.max(0, Number(v) || 0));
    const from = center(folk.children[cast.findIndex((one) => one.id === id)].getBoundingClientRect());
    fx.rocket(from, { x: innerWidth * spot(x, 0.06, 0.94), y: innerHeight * spot(y, 0.08, 0.62) }, (at) => sound.firework(panAt(at)));
  }

  const reading = () => stage === 'intro' && card.classList.contains('open') && Boolean(hurry);

  /** Все, кто на связи, прочитали правила. */
  function check() {
    if (!reading()) return;
    const here = cast.map((one, i) => i).filter((i) => online(cast[i].id));
    if (here.length && here.every((i) => ready.includes(i))) hurry();
  }

  return {
    card, folk, seat, label, names, enter, linger, introduce, play, board, podium, salute, clear, online,

    get stage() {
      return stage;
    },
    get step() {
      return step;
    },
    /** Мини-игра, которую показываем. */
    get def() {
      return def;
    },
    /** Разбудить linger(). */
    hurry: () => hurry && hurry(),
    /** Ведущий решил не ждать тех, кто не отвечает. at — на каком этапе он нажал. */
    go: (at) => at === step && reading() && hurry(),

    people(list) {
      people = list;
      if (now) {
        now.players.forEach((one) => (one.on = online(one.id)));
        if (now.half.people) now.half.people();
      }
      urge();
      check();
    },

    /** Телефон что-то нажал. Вернёт, наше ли это нажатие. */
    act({ id }, what) {
      const i = cast.findIndex((one) => one.id === id);
      if (i < 0 || what.at !== step) return false;
      if (what.do === 'ready' && stage === 'intro') {
        if (ready.includes(i)) return true;
        ready.push(i);
        folk.children[i].dataset.mood = 'done';
        pop(folk.children[i], 240);
        sound.mark(true, ready.length);
        urge();
        changed();
        check();
        return true;
      }
      if (stage !== 'play' || !now || !now.half.act) return false;
      const press = tidy(what, began);
      if (press) safely(() => now.half.act(i, press));
      else console.warn('Нажатие не похоже на настоящее, см. press.js:', what);
      return true;
    },

    /** Куда игрок сдвинул палец: только для игр на ловкость. Впереди — номер игры: запоздавшее от прошлой не нужно. */
    keys({ id }, note) {
      const i = cast.findIndex((one) => one.id === id), [game, ...keys] = Array.isArray(note) ? note : [];
      if (i < 0 || game !== step % 1000 || !now || !now.half.keys || !isKeys(keys, now.def.letters)) return;
      safely(() => now.half.keys(i, keys));
    },

    /** Что о показе должны знать телефоны, см. levers.js. */
    state() {
      const playing = stage === 'play' && now, own = {};
      if (playing && now.half.own) cast.forEach(({ id }, i) => (own[id] = now.half.own(i)));
      return {
        step, stage, ready, spin: stage === 'intro' && spin,
        id: def ? def.id : '', ids: cast.map(({ id }) => id), names: cast.map(({ name }) => name), hues: cast.map(({ hue }) => hue),
        mini: playing && now.half.state ? now.half.state() : null, own,
      };
    },

    relabel() {
      if (stage === 'intro' && now) {
        card.children[1].textContent = def.title();
        card.children[2].textContent = def.rule(cast.length);
        urge();
      }
      if (now && now.half.relabel) now.half.relabel();
    },

    layout() {
      names();
      if (!now) return;
      now.scene.layout();
      if (now.half.layout) now.half.layout();
    },

    stop() {
      life++;
      if (hurry) hurry();
      hurry = null;
      clear();
      stage = 'rest';
      document.body.classList.remove('veiled');
      root.querySelectorAll('.digits-in').forEach((el) => el.remove());
      card.classList.add('away');
    },
  };
}
