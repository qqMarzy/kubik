// Марафон на телевизоре: мини-игры и перебивки идут одна за другой в случайном порядке, очки
// копятся, а в конце — пьедестал. Сами мини-игры — в папке games, здесь только их череда.

import { HUES } from './hues.js';
import { MINIS, SHORTS, findMini } from './list.js';
import { makePlan, points, standing } from './plan.js';
import { createScene } from './scene.js';
import { format, plural, t } from '../lang.js';
import { CROWN, face } from '../art.js';
import { fx } from '../fx.js';
import { center, count, pop, squeeze } from '../motion.js';
import { panAt, sound } from '../sound/sound.js';

const SPIN = 1500; // мс: столько мелькают названия, пока выбирается следующая игра
const READ = [9000, 14000]; // столько ждём, пока прочитают правила: перебивки и мини-игры
const TICK = 620; // мс на каждый шаг отсчёта «три, два, один»
const BOARD = 5600; // столько на экране таблица
const DROP = 0.05; // секунд: длиннее кадр не бывает, даже если телевизор задумался

const pause = (ms) => new Promise((done) => setTimeout(done, ms));

/** changed() — разослать телефонам новое состояние; tell(телефон, записка) — шепнуть одному. */
export function createMarathonTv({ view, calm, root, changed, tell }) {
  root.innerHTML = '<div class="scene"></div><div class="fuse away"><i></i></div><section class="card away"></section><ol class="folk"></ol>';
  const [stageRoot, fuse, card, folk] = root.children;

  let party = null; // { ids, names, hues, plan, round, totals, wins }
  let people = []; // кто в комнате и на связи ли
  let stage = 'rest'; // 'intro' — правила, 'count' — отсчёт, 'play' — игра, 'board' — таблица, 'over' — конец
  let life = 0; // меняется, когда череда начинается заново: старая дальше не идёт
  let now = null; // текущая мини-игра: { def, half, scene, players }
  let ready = []; // кто уже нажал «Погнали!»
  let spin = false; // названия ещё мелькают: телефонам рано знать, что выпало
  let places = [];
  let gains = [];
  let hurry = null; // разбудить ожидание раньше времени
  let until = 0; // когда начнём, даже если нажали не все
  let step = Date.now() % 1e9;
  let beat = 0;
  let before = 0;

  const online = (id) => people.some((one) => one.id === id && one.on);
  const last = () => party.round === party.plan.length - 1;

  // ---------- Плитки игроков ----------

  function seatPlayers() {
    folk.innerHTML = party.ids.map((id, i) => `<li class="seat tile hue-${party.hues[i]}"><b class="name"></b><span class="value"></span>${CROWN}</li>`).join('');
    folk.className = `folk of-${party.ids.length}`;
    party.names.forEach((name, i) => (folk.children[i].children[0].textContent = name));
    names();
    showFolk();
  }

  const names = () => Array.from(folk.children).forEach((seat) => squeeze(seat.children[0]));

  /** Кто на связи и у кого сколько очков; во время игры плитками распоряжается она сама. */
  function showFolk(clean = false) {
    party.ids.forEach((id, i) => {
      const seat = folk.children[i];
      seat.classList.toggle('lost', !online(id));
      if (stage === 'play' && !clean) return;
      seat.dataset.mood = stage === 'intro' && ready.includes(i) ? 'done' : '';
      seat.children[1].textContent = format(party.totals[i]);
    });
  }

  // ---------- Череда ----------

  /** Подождать ms или пока кто-нибудь не поторопит. */
  const linger = (ms) => new Promise((done) => {
    const timer = setTimeout(done, ms);
    hurry = () => {
      clearTimeout(timer);
      done();
    };
  });

  async function run() {
    const me = ++life;
    while (me === life && party.round < party.plan.length) {
      await introduce(me);
      if (me !== life) return;
      await play(me);
      if (me !== life) return;
      await showBoard(me);
      if (me !== life) return;
      party.round++;
      changed();
    }
    if (me === life) celebrate(me);
  }

  function enter(next) {
    stage = next;
    root.dataset.stage = next;
    // Холст с кубиками лежит поверх всего: пока на экране карточка, он не должен её закрывать.
    document.body.classList.toggle('veiled', next === 'intro' || next === 'board');
    step++;
    sound.mood = next === 'play' ? 2 : next === 'over' ? 0 : 1;
  }

  /** Сцена для мини-игры def: она уже стоит за карточкой с правилами. */
  function setUp(def) {
    const players = party.ids.map((id, i) => ({ i, id, name: party.names[i], hue: party.hues[i], on: online(id) }));
    let finish = () => {};
    const over = new Promise((done) => (finish = done));
    const scene = createScene({ view, calm, root: stageRoot, players, seats: folk, fuse, changed: () => stage === 'play' && changed(), tell: (i, note) => tell(party.ids[i], note), done: finish });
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
    const passed = Math.min(Math.max(0, time - before) / 1000, DROP);
    before = time;
    now.half.frame(passed, stage === 'play');
  }

  function clearStage() {
    cancelAnimationFrame(beat);
    if (!now) return;
    if (now.half && now.half.stop) now.half.stop();
    now.scene.close();
    now = null;
    stageRoot.className = 'scene';
  }

  /** Какая игра следующая и как в неё играть. */
  async function introduce(me) {
    const def = findMini(party.plan[party.round]);
    clearStage();
    ready = [];
    spin = !calm;
    enter('intro');
    showFolk();
    const minis = party.plan.filter((id) => !findMini(id).short), at = party.plan.slice(0, party.round + 1).filter((id) => !findMini(id).short).length;
    card.className = 'card intro';
    card.innerHTML = '<p class="kind"></p><h1></h1><p class="rule"></p><p class="go"></p>';
    const [kind, title, rule, go] = card.children;
    kind.textContent = def.short ? t('Перебивка') : last() ? t('Последняя игра: очки вдвойне!') : t('Мини-игра {n} из {all}', { n: at, all: minis.length });
    pop(card, 380);
    until = Date.now() + SPIN + READ[def.short ? 0 : 1];
    changed();
    // Названия мелькают всё медленнее и останавливаются на том, что выпало.
    const others = MINIS.concat(SHORTS).filter(({ id, short }) => id !== def.id && Boolean(short) === Boolean(def.short));
    for (let spent = 0, gap = 70, k = Math.floor(Math.random() * 90); others.length > 1 && !calm && spent < SPIN; spent += gap, gap *= 1.17, k++) {
      title.textContent = others[k % others.length].title();
      title.className = 'spin';
      squeeze(title);
      sound.tick(0.4);
      await pause(gap);
      if (me !== life) return;
    }
    spin = false;
    changed();
    title.className = '';
    title.textContent = def.title();
    squeeze(title);
    pop(title);
    sound.next();
    rule.textContent = def.rule(party.ids.length);
    go.textContent = t('Жмите «Погнали!» на телефонах');
    card.classList.add('open');
    setUp(def);
    const read = linger(until - Date.now());
    check(); // может быть, все уже нажали
    await read;
    hurry = null;
    if (me !== life) return;
    await pause(ready.length ? 250 : 0);
  }

  async function play(me) {
    enter('count');
    card.className = 'card away';
    names();
    changed();
    if (now.def.count !== false) {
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
    if (me !== life) return;
    enter('play');
    party.ids.forEach((id, i) => now.scene.seat(i, '', ''));
    showFolk();
    if (now.def.count !== false) sound.go();
    now.half.start();
    changed();
    places = await now.over;
    if (me !== life) return;
    await pause(now.def.rest === undefined ? 1100 : now.def.rest);
  }

  /** Кто какое место занял, а потом — у кого теперь сколько очков. */
  async function showBoard(me) {
    const { short } = now.def, was = party.totals.slice();
    gains = places.map((place) => points(place, short, last()));
    party.totals = was.map((total, i) => total + gains[i]);
    places.forEach((place, i) => place === 1 && party.wins[i]++);
    enter('board');
    folk.childNodes.forEach((seat) => (seat.dataset.mood = ''));
    changed();
    card.className = 'card result open';
    card.innerHTML = `<h1></h1><ol>${party.ids.map((id, i) => `<li class="hue-${party.hues[i]}"><i></i><b class="name"></b><em></em><span></span></li>`).join('')}</ol>`;
    const [title, list] = card.children, rows = Array.from(list.children);
    title.textContent = now.def.title();
    squeeze(title);
    list.className = `of-${rows.length}`;
    const height = 100 / rows.length;
    const put = (order, marks) => order.forEach((i, k) => {
      rows[i].style.transform = `translateY(${k * 100}%)`;
      rows[i].children[0].textContent = marks(i, k);
    });
    rows.forEach((row, i) => {
      row.style.height = `${height}%`;
      row.children[1].textContent = party.names[i];
      squeeze(row.children[1]);
      row.children[2].textContent = gains[i] ? `+${gains[i]}` : '';
      row.children[3].textContent = format(was[i]);
      row.classList.toggle('first', places[i] === 1);
    });
    const byPlace = party.ids.map((id, i) => i).sort((a, b) => (places[a] || 99) - (places[b] || 99) || was[b] - was[a]);
    put(byPlace, (i) => places[i] || '–');
    pop(card, 380);
    if (places.includes(1)) sound.gain(short ? 300 : 700, 0.1);
    if (!calm) rows.forEach((row, i) => row.children[2].animate([{ transform: 'scale(0)' }, { transform: 'scale(1.3)', offset: 0.7 }, { transform: 'scale(1)' }], { duration: 420, delay: 250 + 110 * byPlace.indexOf(i), fill: 'backwards', easing: 'ease-out' }));
    await linger(BOARD * 0.45);
    if (me !== life) return;
    // Очки вливаются в общий счёт, и строчки меняются местами.
    title.textContent = t('Общий счёт');
    squeeze(title);
    rows.forEach((row, i) => {
      row.children[2].classList.add('off');
      row.classList.remove('first');
      count(row.children[3], was[i], party.totals[i], format);
    });
    await pause(calm ? 0 : 380);
    if (me !== life) return;
    const order = standing(party.totals);
    put(order, (i) => 1 + party.totals.filter((total) => total > party.totals[i]).length);
    rows[order[0]].classList.add('first');
    showFolk();
    sound.whoosh(0.08);
    await linger(BOARD * 0.55);
    hurry = null;
    if (me !== life) return;
    clearStage();
  }

  /** Конец: пьедестал и салют. */
  function celebrate(me) {
    clearStage();
    enter('over');
    const order = standing(party.totals), rank = (i) => 1 + party.totals.filter((total) => total > party.totals[i]).length;
    card.className = 'card final open';
    card.innerHTML = `<h1></h1><div class="podium">${[1, 0, 2].map((k) => (order[k] === undefined ? '' : `<div class="step at-${rank(order[k])} hue-${party.hues[order[k]]}"><b class="name"></b><span></span><i></i></div>`)).join('')}</div>`;
    const best = order.filter((i) => rank(i) === 1);
    card.children[0].textContent = best.length > 1 ? t('Победила дружба!') : t('Победа!');
    const steps = card.children[1].children;
    [1, 0, 2].filter((k) => order[k] !== undefined).forEach((k, at) => {
      const i = order[k], [name, total, block] = steps[at].children;
      name.textContent = party.names[i];
      squeeze(name);
      total.textContent = plural('{n} очко|{n} очка|{n} очков', party.totals[i]);
      block.textContent = rank(i);
      if (!calm) steps[at].animate([{ transform: 'translateY(110%)' }, { transform: 'none' }], { duration: 700, delay: [900, 450, 0][k], fill: 'backwards', easing: 'cubic-bezier(0.2, 1.3, 0.4, 1)' });
    });
    party.ids.forEach((id, i) => {
      folk.children[i].dataset.mood = rank(i) === 1 ? 'lead' : '';
      folk.children[i].children[1].textContent = format(party.totals[i]);
    });
    changed();
    setTimeout(() => {
      if (me !== life) return;
      sound.win();
      fx.rain(5);
    }, calm ? 0 : 900);
  }

  // ---------- Вход, выход и телефоны ----------

  function begin(ids, names, count) {
    party = {
      ids, names, hues: ids.map((id, i) => HUES[i % HUES.length]), count,
      plan: makePlan(count, MINIS.map(({ id }) => id), SHORTS.map(({ id }) => id)),
      round: 0, totals: ids.map(() => 0), wins: ids.map(() => 0),
    };
  }

  const rank = (i) => 1 + party.totals.filter((total) => total > party.totals[i]).length;

  return {
    /** Новый марафон или, если есть saved, продолжение с той же игры. */
    start({ players, options, saved }) {
      view.draw({ dice: [] });
      if (saved) party = JSON.parse(JSON.stringify(saved.party));
      else begin(players.map((one) => one.id), players.map((one) => one.name), options.rounds);
      party.plan = party.plan.map((id) => (findMini(id) ? id : MINIS[0].id)); // такой мини-игры больше нет
      seatPlayers();
      run();
    },

    people(list) {
      people = list;
      if (!party) return;
      showFolk();
      if (now) {
        now.players.forEach((one) => (one.on = online(one.id)));
        if (now.half.people) now.half.people();
      }
      check();
    },

    act({ id }, what, leads) {
      const i = party ? party.ids.indexOf(id) : -1;
      if (i < 0) return;
      if (what.do === 'ready' && stage === 'intro' && what.at === step && !ready.includes(i)) {
        ready.push(i);
        folk.children[i].dataset.mood = 'done';
        pop(folk.children[i], 240);
        sound.mark(true, ready.length);
        changed();
        check();
      } else if (what.do === 'other' && stage === 'intro' && leads && what.at === step) swap();
      else if (what.do === 'again' && stage === 'over' && leads) {
        begin(party.ids, party.ids.map((one, k) => (people.find((who) => who.id === one) || { name: party.names[k] }).name), party.count);
        seatPlayers();
        run();
      } else if (what.do === 'fire' && stage === 'over' && rank(i) === 1) salute(i, what);
      else if (stage === 'play' && what.at === step && now && now.half.act) now.half.act(i, what);
    },

    /** Куда игрок сдвинул палец: только для игр на ловкость. Впереди — номер игры: запоздавшее от прошлой не нужно. */
    keys({ id }, [game, ...keys]) {
      const i = party ? party.ids.indexOf(id) : -1;
      if (i >= 0 && game === step % 1000 && now && now.half.keys) now.half.keys(i, keys);
    },

    state() {
      if (!party) return null;
      const def = findMini(party.plan[Math.min(party.round, party.plan.length - 1)]);
      const playing = stage === 'play' && now;
      const own = {};
      if (playing && now.half.own) party.ids.forEach((id, i) => (own[id] = now.half.own(i)));
      return {
        step, stage, phase: stage === 'over' ? 'over' : 'play',
        ids: party.ids, names: party.names, hues: party.hues, totals: party.totals,
        id: def.id, short: Boolean(def.short), last: last(), ready, spin: stage === 'intro' && spin, until,
        places: stage === 'board' ? places : [], gains: stage === 'board' ? gains : [],
        mini: playing && now.half.state ? now.half.state() : null, own,
      };
    },

    save: () => ({ party }),

    relabel() {
      if (!party) return;
      showFolk();
      if (stage === 'intro' && now) {
        card.children[1].textContent = now.def.title();
        card.children[2].textContent = now.def.rule(party.ids.length);
      }
      if (now && now.half.relabel) now.half.relabel();
    },

    seat: (id) => (party ? folk.children[party.ids.indexOf(id)] : null),
    /** Помидоры летят в того, кто впереди. */
    target: () => (party ? party.ids[standing(party.totals)[0]] : ''),

    layout() {
      if (!party) return;
      names();
      if (!now) return;
      now.scene.layout();
      if (now.half.layout) now.half.layout();
    },

    async stop(home) {
      life++;
      if (hurry) hurry();
      clearStage();
      stage = 'rest';
      document.body.classList.remove('veiled');
      root.querySelectorAll('.digits-in').forEach((el) => el.remove());
      card.className = 'card away';
      fx.clear();
      party = null;
      view.draw({ dice: [] });
      return { q: null, aim: home };
    },
  };

  /** Все, кто на связи, прочитали правила. */
  function check() {
    if (stage !== 'intro' || !card.classList.contains('open') || !hurry) return;
    const here = party.ids.map((id, i) => i).filter((i) => online(party.ids[i]));
    if (here.length && here.every((i) => ready.includes(i))) hurry();
  }

  /** Ведущий не хочет эту игру: берём другую такого же вида. */
  function swap() {
    const id = party.plan[party.round], same = (findMini(id).short ? SHORTS : MINIS).filter((one) => one.id !== id);
    if (!same.length) return;
    const unseen = same.filter((one) => !party.plan.slice(0, party.round).includes(one.id));
    const from = unseen.length ? unseen : same;
    party.plan[party.round] = from[Math.floor(Math.random() * from.length)].id;
    if (hurry) hurry();
    run();
  }

  function salute(i, { x, y }) {
    const spot = (v, a, b) => a + (b - a) * Math.min(1, Math.max(0, Number(v) || 0));
    const to = { x: innerWidth * spot(x, 0.06, 0.94), y: innerHeight * spot(y, 0.08, 0.62) };
    fx.rocket(center(folk.children[i].getBoundingClientRect()), to, (at) => sound.firework(panAt(at)));
  }
}
