// Перебивка «Единственный»: число приносит очки, только если его больше никто не выбрал.

import { createChoice } from '../keys.js';
import { ranking } from '../plan.js';
import { block } from '../plane.js';
import { face } from '../../art.js';
import { t } from '../../lang.js';

const ROUNDS = 3;
const THINK = 7; // секунд на выбор
const NUMBERS = [1, 2, 3, 4, 5, 6];

export const only = {
  id: 'only',
  short: true,
  count: false,
  title: () => t('Единственный'),
  rule: () => t('Все тайно выбирают число. Не взял его больше никто — получишь столько же очков, а у кого совпало, тем ноль'),
  how: () => t('Выбери число, которое больше никто не возьмёт'),
  more: () => [
    t('Пример: пятёрку больше никто не взял — плюс 5 очков. Взяли двое — обоим ничего.'),
    t('Раундов три, очки складываются.'),
  ],

  tv(scene) {
    const { players, n } = scene;
    const W = 15, D = 7;
    const plane = scene.plane({ w: W, d: D, edge: 0.3, high: 0.6, rect: () => scene.field({ side: 10, top: 6, bottom: 15 }) });
    const middle = (number) => 1.45 + (number - 1) * 2.42;
    plane.draw(() => `${plane.slab(0.5)}${NUMBERS.map((k) => `<path d="${plane.shape(block(middle(k) - 1.08, 0.4, middle(k) + 1.08, 4.3, 0.3))}" fill="var(--plum)"/>`).join('')}`);
    const dice = NUMBERS.map((k) => scene.add(`<i class="number">${face(k)}</i>`));
    const place = () => dice.forEach((el, k) => {
      const { x, y } = plane.spot(middle(k + 1), 0.95);
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    });
    place();
    const home = (i) => [W / 2 + (i - (n - 1) / 2) * Math.min(1.7, (W - 2) / n), 5.9];
    const men = players.map((one, i) => {
      const man = plane.figure([{ color: one.hue, size: 0.86 }], one.name);
      man.put(...home(i));
      return man;
    });
    const total = players.map(() => 0);
    let picks = [];
    let round = 0;
    let live = false;

    function ask() {
      round++;
      picks = players.map(() => 0);
      dice.forEach((el) => (el.className = 'number'));
      players.forEach(({ i }) => {
        scene.seat(i, total[i], '');
        men[i].put(...home(i));
      });
      live = true;
      scene.timer(THINK, show);
      scene.changed();
    }

    /** Прыжок фишки i в точку [x, z]. */
    function jump(i, [x, z], then = () => {}) {
      const [x0, z0] = home(i), start = performance.now();
      (function step() {
        const u = Math.min(1, (performance.now() - start) / 480);
        men[i].put(x0 + (x - x0) * u, z0 + (z - z0) * u, 5 * u * (1 - u));
        if (u < 1) requestAnimationFrame(step);
        else then();
      })();
    }

    function show() {
      live = false;
      scene.changed();
      const crowd = NUMBERS.map((k) => players.filter(({ i }) => picks[i] === k).map(({ i }) => i));
      let wait = 250;
      crowd.forEach((list, at) => {
        if (!list.length) return;
        const alone = list.length === 1;
        list.forEach((i, k) => scene.after(wait + k * 110, () => jump(i, [middle(at + 1) + (k % 3 - (Math.min(list.length, 3) - 1) / 2) * 0.72, 2.1 + Math.floor(k / 3) * 0.8], () => scene.sound.step(at, 9))));
        scene.after(wait + list.length * 110 + 480, () => {
          dice[at].classList.add(alone ? 'good' : 'bad');
          if (alone) {
            total[list[0]] += at + 1;
            const { x, y } = plane.spot(middle(at + 1), 1.6, 0.6);
            scene.fx.pop(x, y, { count: 12 + at * 4, power: 0.45 });
            scene.sound.coin(scene.pan(x), at - 3);
          } else {
            scene.sound.wrong();
            list.forEach((i) => men[i].put(...lastOf(at, list, i), 0, { turn: 1.25, fade: 0.6 }));
          }
          list.forEach((i) => scene.seat(i, alone ? `+${at + 1}` : '0', alone ? 'done' : 'out'));
        });
        wait += 420 + list.length * 110;
      });
      scene.after(wait + 1500, () => {
        scene.changed();
        if (round < ROUNDS) ask();
        else scene.finish(ranking(total, total.some(Boolean)));
      });
    }

    const lastOf = (at, list, i) => {
      const k = list.indexOf(i);
      return [middle(at + 1) + (k % 3 - (Math.min(list.length, 3) - 1) / 2) * 0.72, 2.1 + Math.floor(k / 3) * 0.8];
    };

    return {
      start: ask,
      act(i, { do: what, id }) {
        if (what !== 'pick' || !live || !NUMBERS.includes(id)) return;
        picks[i] = id;
        scene.seat(i, '✓', 'done');
        scene.sound.mark(true, 1);
        scene.changed();
        if (players.every((one) => !one.on || picks[one.i]) && scene.left > 1.2) scene.timer(1.2, show);
      },
      layout: place,
      state: () => ({ round, live, total }),
      own: (i) => ({ pick: picks[i] || 0 }),
    };
  },

  pad(key) {
    const choice = createChoice(key.root, NUMBERS.map((id) => ({ id, html: `<i class="face">${face(id)}</i>`, name: String(id) })), {
      kind: 'faces',
      on(id) {
        key.act({ do: 'pick', id });
        choice.show(id);
      },
    });
    return {
      show(mini, own) {
        if (!mini) return;
        choice.show(own.pick, () => !mini.live);
        if (mini.live) key.say(own.pick ? t('Можно передумать') : t('Выбирай!'), t('Раунд {n} из {all}', { n: mini.round, all: ROUNDS }));
        else key.say(t('Смотри на телевизор'), t('Твой счёт: {n}', { n: mini.total[key.i] }));
      },
    };
  },
};
