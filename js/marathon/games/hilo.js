// Перебивка «Больше или меньше»: угадал, что выпадет на двух кубиках, — банк удвоился, ошибся — сгорел. Главное — вовремя забрать.

import { createChoice } from '../keys.js';
import { ranking } from '../plan.js';
import { block } from '../plane.js';
import { createHandful } from '../../dice/handful.js';
import { fairValue } from '../../dice/throw.js';
import { COIN } from '../../art.js';
import { format, t } from '../../lang.js';

const THINK = 6; // секунд на ответ
const ROUNDS = 8;
const FIRST = 10; // первый банк, дальше — вдвое больше
const LESS = -1, TAKE = 0, MORE = 1; // что можно ответить
const W = 14, D = 6.6;

export const hilo = {
  id: 'hilo',
  short: true,
  count: false,
  title: () => t('Больше или меньше'),
  rule: () => t('Больше или меньше выпадет на двух кубиках? Угадал — банк вдвое больше, ошибся — он сгорел. Вовремя нажми «Забрать»!'),
  how: () => t('Смотри, сколько на кубиках сейчас, и решай: больше, меньше или забрать банк'),
  more: () => [
    t('Банк растёт так: 10, 20, 40, 80 и дальше вдвое. Выпало столько же — он не меняется.'),
    t('Бросков {n}. После последнего банк твой и так, а не успеешь ответить — он заберётся сам.', { n: ROUNDS }),
  ],

  tv(scene) {
    const { players, n, view, calm } = scene;
    const plane = scene.plane({ w: W, d: D, edge: 0.3, high: 0.8, rect: () => scene.field({ side: 10, top: 6, bottom: 22 }) });
    const labels = ['less', 'more'].map((side) => scene.add(`<b class="side ${side}"></b>`)), sum = scene.add('<b class="side sum"></b>');
    plane.draw(() => `${plane.slab(0.5)}<path d="${plane.shape(block(0.35, 0.4, 4.1, D - 0.4, 0.35))}" fill="var(--plum)"/><path d="${plane.shape(block(W - 4.1, 0.4, W - 0.35, D - 0.4, 0.35))}" fill="var(--plum)"/>`);
    const at = (el, x, z) => {
      const spot = plane.spot(x, z);
      el.style.transform = `translate(${spot.x.toFixed(1)}px, ${spot.y.toFixed(1)}px) translate(-50%, -50%)`;
    };
    const name = () => {
      labels[0].textContent = t('Меньше');
      labels[1].textContent = t('Больше');
      at(labels[0], 2.22, 1);
      at(labels[1], W - 2.22, 1);
      at(sum, W / 2, D - 2.15);
    };
    name();
    const hand = createHandful(view, 2, { calm });
    hand.show(true);
    const banks = scene.aloft(() => `<span class="bid"><i>${COIN}</i><b></b></span>`).map((el) => el.firstElementChild);
    const home = (i) => [W / 2 + (i - (n - 1) / 2) * Math.min(1, 5 / n), D - 0.6];
    const wait = (i, side) => [(side < 0 ? 2.22 : W - 2.22) + ((i % 4) - 1.5) * 0.8, 2.6 + Math.floor(i / 4) * 1.4];
    const men = players.map((one, i) => {
      const man = plane.figure([{ color: one.hue, size: 0.76 }], one.name);
      man.at = home(i);
      man.put(...man.at);
      return man;
    });
    const bank = players.map(() => 0), total = players.map(() => 0);
    let picks = [];
    let round = 0;
    let live = false;
    let dice = [fairValue(), fairValue()];
    const shown = () => dice[0] + dice[1];
    const lay = () => [0, 1].forEach((k) => hand.put(k, { x: k ? 0.75 : -0.75, z: -0.9, value: dice[k], angle: k ? -9 : 12 }));

    function move(i, to, then = () => {}) {
      const [x0, z0] = men[i].at, start = performance.now();
      men[i].at = to;
      (function step() {
        const u = Math.min(1, (performance.now() - start) / 420);
        men[i].put(x0 + (to[0] - x0) * u, z0 + (to[1] - z0) * u, 4 * u * (1 - u));
        if (u < 1) requestAnimationFrame(step);
        else then();
      })();
    }

    /** Банк игрока над его плиткой; mood — 'top', когда он только что вырос. */
    function purse(i, mood = '') {
      banks[i].className = `bid ${bank[i] ? 'shown' : ''} ${mood}`;
      if (bank[i]) banks[i].lastElementChild.textContent = format(bank[i]);
    }

    function ask() {
      round++;
      picks = players.map(() => null);
      sum.textContent = format(shown());
      players.forEach(({ i }) => {
        scene.seat(i, format(total[i]), '');
        purse(i);
        if (round > 1) move(i, home(i));
      });
      live = true;
      scene.timer(THINK, shoot);
      scene.changed();
    }

    async function shoot() {
      if (!live) return;
      live = false;
      scene.changed();
      players.forEach(({ i }) => {
        if (picks[i] === null) picks[i] = TAKE; // не ответил — банк заберётся сам, рисковать за него не будем
        if (picks[i]) {
          scene.seat(i, undefined, '');
          move(i, wait(i, picks[i]), () => scene.sound.step(3, 9));
        } else cash(i);
      });
      await scene.wait(620);
      const was = shown(), next = [fairValue(), fairValue()];
      sum.textContent = '';
      scene.sound.whoosh(0.12);
      await hand.toss([0, 1], next, { x0: -2.3, x1: 2.3, z0: -2.1, z1: 1.1 });
      dice = next;
      const now = shown(), risky = players.filter(({ i }) => picks[i]), right = risky.filter(({ i }) => Math.sign(now - was) === picks[i]);
      sum.textContent = format(now);
      scene.pop(sum, 260);
      await scene.wait(240);
      if (now === was) scene.sound.next();
      else if (right.length) scene.sound.gain(200 * right.length, 0);
      else if (risky.length) scene.sound.fall();
      risky.forEach(({ i }) => {
        if (now === was) return;
        if (Math.sign(now - was) === picks[i]) {
          bank[i] = bank[i] ? bank[i] * 2 : FIRST;
          purse(i, 'top');
          const { x, y } = plane.spot(...men[i].at, 0.8);
          scene.fx.pop(x, y, { count: 10, power: 0.35 });
        } else burn(i);
      });
      scene.changed();
      await scene.wait(1250);
      if (round < ROUNDS) ask();
      else close();
    }

    /** Забрать банк. */
    function cash(i) {
      if (!bank[i]) return;
      total[i] += bank[i];
      scene.float(scene.center(banks[i].getBoundingClientRect()), `+${format(bank[i])}`, true);
      scene.sound.coin(scene.pan(plane.spot(...men[i].at).x), Math.min(6, Math.round(Math.log2(bank[i] / FIRST))));
      bank[i] = 0;
      purse(i);
      scene.seat(i, format(total[i]), 'done');
    }

    function burn(i) {
      men[i].put(...men[i].at, 0, { turn: 1.3, fade: 0.5 });
      if (!bank[i]) return;
      scene.float(scene.center(banks[i].getBoundingClientRect()), `−${format(bank[i])}`, false);
      bank[i] = 0;
      purse(i);
      scene.seat(i, undefined, 'out');
      scene.tell(i, { burnt: 1 });
    }

    /** Броски кончились: что в банке, то и твоё. */
    function close() {
      players.forEach(({ i }) => {
        move(i, home(i));
        cash(i);
      });
      const best = Math.max(...total);
      scene.after(700, () => players.forEach(({ i }) => best && total[i] === best && scene.seat(i, undefined, 'lead')));
      scene.changed();
      scene.after(1500, () => scene.finish(ranking(total, total.some(Boolean))));
    }

    return {
      start() {
        lay();
        ask();
      },
      act(i, { do: what, id }) {
        if (what !== 'pick' || !live || ![LESS, TAKE, MORE].includes(id) || (id === TAKE && !bank[i])) return;
        picks[i] = id;
        scene.seat(i, undefined, 'done');
        scene.sound.mark(true, 1);
        scene.changed();
        if (players.every((one) => !one.on || picks[one.i] !== null) && scene.left > 0.8) scene.timer(0.8, shoot);
      },
      layout() {
        name();
        lay();
      },
      relabel: name,
      state: () => ({ round, live, sum: shown(), bank, total }),
      own: (i) => ({ pick: picks[i] === null || picks[i] === undefined ? -2 : picks[i] }),
      stop() {
        hand.show(false);
        view.draw({ dice: [] });
      },
    };
  },

  pad(key) {
    // Кнопки стоят так же, как половины стола на телевизоре: можно не смотреть.
    const choice = createChoice(key.root, [{ id: LESS, html: `<b>${t('Меньше')}</b>` }, { id: MORE, html: `<b>${t('Больше')}</b>` }, { id: TAKE, html: '<b></b>' }], {
      kind: 'two bank',
      on(id) {
        key.act({ do: 'pick', id });
        choice.show(id, (one) => one === TAKE && !bank);
      },
    });
    const take = choice.el.lastElementChild.firstElementChild;
    let bank = 0;
    return {
      show(mini, own) {
        if (!mini) return;
        bank = mini.bank[key.i];
        take.textContent = bank ? t('Забрать {n}', { n: format(bank) }) : t('Забирать пока нечего');
        choice.show(own.pick, (id) => !mini.live || (id === TAKE && !bank));
        if (mini.live) key.say(t('Сейчас {n}. Дальше?', { n: mini.sum }), t('Бросок {n} из {all}', { n: mini.round, all: ROUNDS }));
        else key.say(t('Смотри на телевизор'), t('Твой счёт: {n}', { n: format(mini.total[key.i]) }));
      },
      tell: ({ burnt }) => burnt && key.buzz([80, 50, 160]),
    };
  },
};
