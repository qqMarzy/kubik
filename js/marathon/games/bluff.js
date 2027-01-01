// Мини-игра «Блеф»: свои кубики видишь только ты. По кругу поднимают ставку, пока кто-то не скажет «Не верю!»

import { createHandful } from '../../dice/handful.js';
import { fairValue } from '../../dice/throw.js';
import { createWheel } from '../keys.js';
import { ranking } from '../plan.js';
import { face } from '../../art.js';
import { plural, t } from '../../lang.js';

const DICE = 3; // кубиков у каждого
const THINK = 14; // секунд на ход
const LIMIT = 115; // секунд: после этого новый круг не начинаем

/** Сколько раз можно ошибиться: чем больше игроков, тем короче. */
const livesFor = (n) => (n < 3 ? 3 : n < 5 ? 2 : 1);
/** Поднята ли ставка: больше кубиков или столько же, но число старше. */
const higher = (many, value, bid) => !bid || many > bid[0] || (many === bid[0] && value > bid[1]);

export const bluff = {
  id: 'bluff',
  count: false,
  title: () => t('Блеф'),
  rule: () => t('У каждого под стаканом три кубика. По кругу говорят, сколько на столе, скажем, пятёрок, — каждый раз больше. Не веришь — открываем'),
  how: () => t('Свои кубики видишь только ты. Поднимай ставку или скажи «Не верю!». Кто ошибся, теряет жизнь'),
  more: () => [
    t('Ставка «четыре пятёрки» значит: у всех вместе под стаканами не меньше четырёх пятёрок.'),
    t('Следующий поднимает ставку: больше кубиков или столько же, но число старше.'),
    t('Сказали «Не верю!» — все открываются. Пятёрок хватает — ошибся тот, кто не поверил, а не хватает — тот, кто ставил.'),
  ],

  tv(scene) {
    const { players, n } = scene;
    const W = 14, D = 7.6, SIZE = n > 6 ? 1.05 : 1.25;
    const plane = scene.plane({ w: W, d: D, edge: 0.2, high: 1.3, rect: () => scene.field({ side: 8, top: 5, bottom: 14 }) });
    plane.draw(() => plane.slab(3));
    const seats = players.map((one, i) => {
      const a = Math.PI / 2 + (i / n) * 2 * Math.PI, x = W / 2 + (W / 2 - 1.35) * Math.cos(a), z = D / 2 + (D / 2 - 0.95) * Math.sin(a);
      const tray = plane.card(x - 1.15, z - 0.36, x + 1.15, z + 0.36, '', 110);
      tray.className = 'laid dice3';
      const man = plane.figure([{ shape: 'cup', color: one.hue, size: SIZE }], one.name);
      man.el.classList.add('named');
      man.put(x, z);
      // Открытый стакан встаёт рядом со своими кубиками, а не поверх ставки.
      const side = Math.abs(Math.cos(a)) < 0.5 ? [1.75, 0] : z > D / 2 + 0.3 ? [1.75 * Math.sign(Math.cos(a)), 0] : [0, -1.15];
      return { i, x, z, side, tray, man, up: 0, want: 0, shake: 0 };
    });
    const box = scene.add('<div class="wager"><p></p><div><span></span></div><strong></strong></div>');
    const [note, { firstElementChild: sum }, verdict] = box.children;

    const lives = players.map(() => livesFor(n)), wins = players.map(() => 0), score = players.map(() => 0);
    let values = players.map(() => []);
    let bid = null; // [сколько, какое число, чья ставка]
    let turn = -1;
    let stage = 'wait';
    let round = 0;
    let order = 0;
    let began = 0;

    const alive = () => players.filter(({ i }) => lives[i]).map(({ i }) => i);
    const total = () => alive().length * DICE;
    const next = (i) => {
      for (let k = 1; k <= n; k++) if (lives[(i + k) % n]) return (i + k) % n;
      return i;
    };
    const show = () => players.forEach(({ i }) => scene.seat(i, lives[i] ? '●'.repeat(lives[i]) : '–', !lives[i] ? 'out' : stage === 'bid' && i === turn ? 'done' : ''));
    const label = ([many, value]) => `<b>${many}</b><i>×</i>${face(value)}`;

    function place() {
      const { x, y } = plane.spot(W / 2, D / 2);
      box.style.transform = `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px)`;
    }
    place();

    function deal(from) {
      round++;
      stage = 'shake';
      bid = null;
      turn = from;
      values = players.map(({ i }) => (lives[i] ? Array.from({ length: DICE }, fairValue) : []));
      seats.forEach((seat) => {
        seat.want = 0;
        seat.shake = lives[seat.i] ? 1 : 0;
        seat.tray.classList.remove('shown');
      });
      box.className = 'wager';
      verdict.textContent = '';
      sum.innerHTML = '';
      note.textContent = t('На столе {list}', { list: plural('{n} кубик|{n} кубика|{n} кубиков', total()) });
      show();
      [0, 170, 340, 510, 680].forEach((ms) => scene.after(ms, () => scene.sound.rattle(0.8)));
      scene.changed();
      scene.after(1000, () => {
        scene.sound.thud(0.8);
        stage = 'bid';
        ask();
      });
    }

    function ask() {
      show();
      if (!bid) note.textContent = t('Начинает {name}', { name: players[turn].name });
      scene.timer(THINK, move);
      scene.changed();
      absent();
    }

    /** Вместо того, кто задумался или отключился: не верим ставке, а если её ещё нет — ставим самую скромную. */
    const move = () => (bid ? doubt() : raise(Math.max(1, Math.floor(total() / 6)), values[turn][0]));

    /** Чья очередь, того нет на связи: ждать его незачем. */
    function absent() {
      const who = turn, now = round;
      if (stage === 'bid' && !players[who].on) scene.after(1200, () => stage === 'bid' && turn === who && round === now && !players[who].on && move());
    }

    function raise(many, value) {
      bid = [many, value, turn];
      sum.innerHTML = label(bid);
      note.textContent = t('Ставка: {name}', { name: players[turn].name });
      scene.pop(sum, 260);
      scene.sound.rise(Math.min(1, many / total()), 0.2);
      turn = next(turn);
      ask();
    }

    async function doubt() {
      if (stage !== 'bid' || !bid) return;
      stage = 'open';
      scene.calmFuse();
      show();
      scene.changed();
      const [many, value, by] = bid, who = turn;
      note.textContent = t('{name}: «Не верю!»', { name: players[who].name });
      scene.sound.alarm();
      await scene.wait(1000);
      seats.forEach((seat, k) => lives[seat.i] && scene.after(k * 90, () => {
        seat.want = 1;
        // Кубики кладём на стол только сейчас: страницу основного телевизора видят и остальные экраны, см. party/mirror.js.
        seat.tray.firstElementChild.innerHTML = values[seat.i].map((v) => `<i>${face(v)}</i>`).join('');
        seat.tray.classList.add('shown');
        scene.sound.whoosh(0.07);
      }));
      await scene.wait(900 + n * 90);
      // Считаем подходящие по одному.
      let count = 0;
      sum.innerHTML = `<b>0</b><i>×</i>${face(value)}`;
      const good = [];
      seats.forEach((seat) => values[seat.i].forEach((v, k) => v === value && good.push(seat.tray.querySelectorAll('i')[k])));
      for (const el of good) {
        el.classList.add('good');
        sum.firstElementChild.textContent = ++count;
        scene.sound.step(count % 9, 9);
        await scene.wait(Math.min(360, 2400 / good.length));
      }
      await scene.wait(350);
      const fair = count >= many, loser = fair ? who : by, winner = fair ? by : who;
      lives[loser]--;
      wins[winner]++;
      if (!lives[loser]) score[loser] = ++order;
      verdict.textContent = fair ? t('Правда!') : t('Блеф!');
      box.className = `wager ${fair ? 'fair' : 'lie'}`;
      note.textContent = t('{name}: минус жизнь', { name: players[loser].name });
      show();
      scene.seat(winner, undefined, 'lead');
      scene.tell(loser, { hit: 1 });
      if (fair) scene.sound.bust();
      else scene.sound.gain(500, 0);
      scene.changed();
      await scene.wait(2600);
      if (alive().length <= 1 || (Date.now() - began) / 1000 > LIMIT) over();
      else deal(lives[loser] ? loser : next(loser));
    }

    function over() {
      stage = 'over';
      players.forEach(({ i }) => (score[i] = (lives[i] ? 1000 + lives[i] * 100 : score[i] * 10) + Math.min(9, wins[i])));
      const top = Math.max(...score);
      players.forEach(({ i }) => score[i] === top && scene.seat(i, undefined, 'lead'));
      scene.sound.six();
      scene.after(1300, () => scene.finish(ranking(score)));
    }

    return {
      start() {
        began = Date.now();
        deal(scene.int(0, n - 1));
      },
      act(i, { do: what, many, value }) {
        if (stage !== 'bid' || i !== turn) return;
        if (what === 'doubt') doubt();
        else if (what === 'raise' && many >= 1 && many <= total() && value >= 1 && value <= 6 && higher(many, value, bid)) raise(Math.round(many), Math.round(value));
      },
      frame(passed) {
        seats.forEach((seat) => {
          seat.up += (seat.want - seat.up) * Math.min(1, passed * 9);
          seat.shake = Math.max(0, seat.shake - passed);
          const wave = seat.shake > 0.05 ? Math.sin(seat.shake * 42) * Math.min(1, seat.shake * 3) : 0;
          seat.man.put(seat.x + wave * 0.12 + seat.side[0] * seat.up, seat.z + seat.side[1] * seat.up, 3.2 * seat.up * (1 - seat.up), { turn: wave * 0.12, fade: lives[seat.i] || seat.want ? 1 : 0.25 });
        });
      },
      people: absent,
      layout: place,
      state: () => ({ round, stage, turn, bid, lives, total: total() }),
      own: (i) => ({ dice: values[i] }),
    };
  },

  pad(key) {
    const { view, calm } = key;
    key.root.innerHTML = `<div class="tray"></div>
      <div class="now"></div>
      <div class="offer"><div class="wheelbox"></div><div class="pip-keys">${[1, 2, 3, 4, 5, 6].map((v) => `<button class="key" data-value="${v}" aria-label="${v}">${face(v)}</button>`).join('')}</div>
      <div class="answers"><button class="key white bidkey"><b>${t('Ставлю')}</b></button><button class="key tomato bidkey"><b>${t('Не верю!')}</b></button></div></div>`;
    const [tray, now, offer] = key.root.children, [slot, pips, answers] = offer.children, [up, no] = answers.children;
    const hand = createHandful(view, DICE, { calm });
    let mini = null;
    let round = 0;
    let dice = [];
    let wheel = null;
    let value = 1;
    let asked = ''; // на какой ход уже настроили рычаги
    let room = null;

    const spots = () => Array.from({ length: DICE }, (_, k) => ({ x: (k - 1) * 1.55, z: 0 }));
    function layout() {
      const box = tray.getBoundingClientRect();
      if (!box.width) return;
      const unit = Math.min(box.width / 5.4, box.height / 1.9, 80);
      view.aim({ x: box.left + box.width / 2, y: box.top + box.height / 2, unit, far: 16 });
      room = { x0: -box.width / unit / 2 + 0.2, x1: box.width / unit / 2 - 0.2, z0: -box.height / unit / 2, z1: box.height / unit / 2 };
      if (dice.length) spots().forEach((spot, k) => hand.put(k, Object.assign({ value: dice[k], angle: 0 }, spot)));
    }

    function paint() {
      const mine = mini.stage === 'bid' && mini.turn === key.i;
      const can = mine && wheel && higher(wheel.value, value, mini.bid);
      Array.from(pips.children).forEach((el, k) => el.setAttribute('aria-pressed', String(k + 1 === value)));
      up.disabled = !can;
      no.disabled = !mine || !mini.bid;
      offer.classList.toggle('wait', !mine);
      now.innerHTML = mini.bid ? `<b></b><i>×</i>${face(mini.bid[1])}` : '';
      if (mini.bid) now.firstElementChild.textContent = mini.bid[0];
    }

    Array.from(pips.children).forEach((el, k) => el.addEventListener('pointerdown', () => {
      value = k + 1;
      key.sound.mark(true, value);
      paint();
    }));
    up.addEventListener('click', () => {
      up.disabled = true;
      key.act({ do: 'raise', many: wheel.value, value });
    });
    no.addEventListener('click', () => {
      no.disabled = true;
      key.act({ do: 'doubt' });
    });
    hand.show(true);

    return {
      layout,
      show(next, own) {
        if (!next || !own.dice) return;
        mini = next;
        if (!mini.lives[key.i]) {
          hand.show(false);
          view.draw({ dice: [] });
          key.rest(t('Жизни кончились'), t('Смотри, кто останется последним'));
          return;
        }
        if (mini.round !== round && own.dice.length) {
          round = mini.round;
          dice = own.dice;
          asked = '';
          layout();
          hand.toss([0, 1, 2], dice, room).then(() => {
            if (key.root.isConnected) spots().forEach((spot, k) => hand.fly(k, Object.assign({ value: dice[k], angle: 0 }, spot), { time: 0.2, height: 0.05 }));
          });
        }
        const mine = mini.stage === 'bid' && mini.turn === key.i, now = `${round}/${mini.bid}/${mini.turn}`;
        if (mine && asked !== now) {
          asked = now;
          key.buzz([40, 50, 40]);
          key.sound.next();
          slot.textContent = '';
          // Предлагаем самую скромную ставку: на один кубик больше.
          const many = mini.bid ? Math.min(mini.total, mini.bid[0] + 1) : Math.max(1, Math.floor(mini.total / 6));
          value = mini.bid ? mini.bid[1] : dice.slice().sort((a, b) => dice.filter((v) => v === b).length - dice.filter((v) => v === a).length || b - a)[0];
          wheel = createWheel(slot, { from: 1, to: mini.total, value: many, on: paint });
        }
        paint();
        if (mini.stage === 'open') key.say(t('Открываем!'), t('Смотри на телевизор'));
        else if (mini.stage === 'shake') key.say(t('Блеф'), t('Твои кубики видишь только ты'));
        else if (mine) key.say(t('Твой ход!'), mini.bid ? t('Подними ставку или скажи «Не верю!»') : t('Сколько таких на всём столе?'));
        else key.say(t('Ходит {name}', { name: key.names[mini.turn] }), mini.bid ? t('Ставка: {name}', { name: key.names[mini.bid[2]] }) : '');
      },
      tell: () => key.buzz([80, 40, 160]),
      stop() {
        hand.show(false);
        view.draw({ dice: [] });
      },
    };
  },
};
