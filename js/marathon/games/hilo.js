// Перебивка «Больше или меньше»: угадай, что выпадет. Ошибся — вылетел.

import { createChoice } from '../keys.js';
import { ranking } from '../plan.js';
import { block } from '../plane.js';
import { createHandful } from '../../dice/handful.js';
import { fairValue } from '../../dice/throw.js';
import { t } from '../../lang.js';

const THINK = 6; // секунд
const ROUNDS = 6; // больше не играем
const W = 14, D = 6.6;

export const hilo = {
  id: 'hilo',
  short: true,
  count: false,
  title: () => t('Больше или меньше'),
  rule: () => t('Угадай, что выпадет на кубике дальше: больше или меньше. Ошибка — и ты вылетаешь. Столько же — никто не вылетает'),
  how: () => t('Смотри, что на кубике сейчас, и выбирай, что будет дальше'),
  more: () => [t('Раундов не больше шести. Чем дольше держишься, тем выше место.')],

  tv(scene) {
    const { players, n, view, calm } = scene;
    const plane = scene.plane({ w: W, d: D, edge: 0.3, high: 0.8, rect: () => scene.field({ side: 10, top: 6, bottom: 15 }) });
    const labels = ['less', 'more'].map((side) => scene.add(`<b class="side ${side}"></b>`));
    plane.draw(() => `${plane.slab(0.5)}<path d="${plane.shape(block(0.35, 0.4, 4.4, D - 0.4, 0.35))}" fill="var(--plum)"/><path d="${plane.shape(block(W - 4.4, 0.4, W - 0.35, D - 0.4, 0.35))}" fill="var(--plum)"/>`);
    const name = () => {
      labels[0].textContent = t('Меньше');
      labels[1].textContent = t('Больше');
      [2.37, W - 2.37].forEach((x, k) => {
        const spot = plane.spot(x, 1);
        labels[k].style.transform = `translate(${spot.x.toFixed(1)}px, ${spot.y.toFixed(1)}px) translate(-50%, -50%)`;
      });
    };
    name();
    const hand = createHandful(view, 1, { calm });
    hand.show(true);
    const home = (i) => [W / 2 + (i - (n - 1) / 2) * Math.min(1, 4.4 / n), D - 0.8];
    const wait = (i, side) => [(side < 0 ? 2.37 : W - 2.37) + ((i % 4) - 1.5) * 0.85, 2.6 + Math.floor(i / 4) * 1.4];
    const men = players.map((one, i) => {
      const man = plane.figure([{ color: one.hue, size: 0.76 }], one.name);
      man.at = home(i);
      man.put(...man.at);
      return man;
    });
    const out = players.map(() => 0); // в каком раунде вылетел
    let picks = [];
    let round = 0;
    let live = false;
    let value = fairValue();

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

    const alive = () => players.filter(({ i }) => !out[i]);

    function ask() {
      round++;
      picks = players.map(() => 0);
      alive().forEach(({ i }) => {
        scene.seat(i, '', '');
        if (round > 1) move(i, home(i));
      });
      live = true;
      scene.timer(THINK, shoot);
      scene.changed();
    }

    async function shoot() {
      live = false;
      scene.changed();
      alive().forEach(({ i }) => {
        if (!picks[i]) picks[i] = value >= 4 ? -1 : 1; // не выбрал — за тебя решит здравый смысл
        move(i, wait(i, picks[i]), () => scene.sound.step(3, 9));
      });
      await scene.wait(650);
      const next = fairValue(), was = value;
      scene.sound.whoosh(0.12);
      await hand.toss([0], [next], { x0: -1.9, x1: 1.9, z0: -2.1, z1: 1.3 });
      value = next;
      const wrong = alive().filter(({ i }) => next !== was && Math.sign(next - was) !== picks[i]);
      await scene.wait(260);
      if (next === was) scene.sound.next();
      else if (wrong.length) scene.sound.fall();
      else scene.sound.six();
      const left = alive().length - wrong.length;
      wrong.forEach(({ i }) => {
        out[i] = round;
        men[i].put(...men[i].at, 0, { turn: 1.3, fade: 0.35 });
        scene.seat(i, t('Мимо!'), 'out');
        scene.tell(i, { out: 1 });
      });
      alive().forEach(({ i }) => scene.seat(i, '✓', 'done'));
      scene.changed();
      await scene.wait(1300);
      if (left > 1 && round < ROUNDS) {
        ask();
        return;
      }
      // Кто продержался дольше, тот выше; дошедшие до конца делят первое место. Ошиблись все сразу — делить нечего.
      scene.finish(ranking(players.map(({ i }) => out[i] || 99), out.some((at) => at !== 1)));
    }

    return {
      start() {
        hand.put(0, { x: 0, z: -0.5, value, angle: 14 });
        ask();
      },
      act(i, { do: what, id }) {
        if (what !== 'pick' || !live || out[i] || Math.abs(id) !== 1) return;
        picks[i] = id;
        scene.seat(i, '✓', 'done');
        scene.sound.mark(true, 1);
        scene.changed();
        if (alive().every((one) => !one.on || picks[one.i]) && scene.left > 0.9) scene.timer(0.9, shoot);
      },
      layout() {
        name();
        hand.put(0, { x: 0, z: -0.5, value });
      },
      relabel: name,
      state: () => ({ round, live, value, out }),
      own: (i) => ({ pick: picks[i] || 0 }),
      stop() {
        hand.show(false);
        view.draw({ dice: [] });
      },
    };
  },

  pad(key) {
    // Кнопки стоят так же, как половины стола на телевизоре: можно не смотреть.
    const choice = createChoice(key.root, [{ id: -1, html: `<b>${t('Меньше')}</b>` }, { id: 1, html: `<b>${t('Больше')}</b>` }], {
      kind: 'two',
      on(id) {
        key.act({ do: 'pick', id });
        choice.show(id);
      },
    });
    return {
      show(mini, own) {
        if (!mini) return;
        if (mini.out[key.i]) {
          key.rest(t('Мимо!'), t('Смотри, кто останется последним'));
          return;
        }
        choice.show(own.pick, () => !mini.live);
        if (mini.live) key.say(t('Сейчас {n}. Дальше?', { n: mini.value }), t('Раунд {n}', { n: mini.round }));
        else key.say(t('Смотри на телевизор'));
      },
      tell: ({ out }) => out && key.buzz([80, 50, 160]),
    };
  },
};
