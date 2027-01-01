// Мини-игра «Змейки»: за каждым тянется след, и врезаться нельзя ни в чей.

import { createHalves } from '../keys.js';
import { ranking } from '../plan.js';
import { spread } from '../walkers.js';
import { t } from '../../lang.js';

const W = 20, D = 11.4;
const FINE = 12; // точек карты следов в клетке
const SPEED = 3.1, HASTE = 0.05; // клеток в секунду и насколько она растёт каждую секунду
const TURN = 2.75; // радиан в секунду
const THICK = 0.25; // толщина следа
const SAFE = 0.34; // столько клеток следа за головой ещё не считается: в него не врежешься
const GAP = [1.9, 3.1], HOLE = 0.27; // раз в столько секунд в следе дырка, и столько она длится
const LOOK = 1500; // мс: осмотреться перед стартом
const TIME = 62000; // мс: новый раунд после этого не начинаем

export const snakes = {
  id: 'snakes',
  title: () => t('Змейки'),
  rule: () => t('За каждым тянется след. Врежешься в него или в край — вылетаешь. Кто продержится дольше?'),
  how: () => t('Держи левую половину экрана, чтобы повернуть налево, правую — направо'),
  more: () => [
    t('За раунд — по очку за каждого, кто выбыл раньше тебя.'),
    t('Иногда в следе остаётся просвет, и в него можно проскочить.'),
  ],

  tv(scene) {
    const { players, n } = scene;
    const plane = scene.plane({ w: W, d: D, edge: 0.3, high: 0.4, rect: () => scene.field({ side: 7, top: 4, bottom: 14 }) });
    plane.draw(() => plane.slab(0.5));
    const low = plane.sheet(24), face = plane.sheet(44); // кромка следа и сам след
    const css = getComputedStyle(document.documentElement);
    const paint = players.map(({ hue }) => [css.getPropertyValue(`--${hue}`), css.getPropertyValue(`--${hue}-side`)]);
    const map = new Uint8Array(W * FINE * Math.ceil(D * FINE)), row = W * FINE;
    const heads = players.map((one) => {
      const man = plane.figure([{ shape: 'ball', color: one.hue, size: 0.46 }], one.name);
      const eyes = scene.add('<i class="eyes"></i>', man.el);
      return { man, eyes };
    });
    const score = players.map(() => 0);
    let list = [];
    let live = false;
    let round = 0;
    let began = 0;
    let clock = 0;

    const spotAt = (x, z) => Math.floor(z * FINE) * row + Math.floor(x * FINE);

    function mark(x, z, who) {
      const r = (THICK / 2) * FINE, cx = x * FINE, cz = z * FINE;
      for (let j = Math.ceil(cz - r); j <= cz + r; j++) {
        for (let i = Math.ceil(cx - r); i <= cx + r; i++) {
          if (i >= 0 && i < row && j >= 0 && j < D * FINE && (i - cx) ** 2 + (j - cz) ** 2 <= r * r) map[j * row + i] = who + 1;
        }
      }
    }

    function hits({ x, z, a }) {
      const r = THICK / 2;
      return [0, -0.9, 0.9].some((turn) => {
        const px = x + Math.cos(a + turn) * r, pz = z + Math.sin(a + turn) * r;
        return px < 0.02 || pz < 0.02 || px > W - 0.02 || pz > D - 0.02 || map[spotAt(px, pz)];
      });
    }

    function lay() {
      round++;
      map.fill(0);
      [low, face].forEach(({ pen }) => pen.clearRect(0, 0, W, D));
      const spots = scene.shuffle(spread(n, W, D, 2.4));
      list = players.map((one, i) => {
        const [x, z] = spots[i];
        // Сначала все едут по кругу, а не лоб в лоб.
        return { i, x, z, a: Math.atan2(D / 2 - z, W / 2 - x) + 0.9, side: 0, on: true, tail: [], gap: scene.random(0.8, GAP[1]), hole: 0 };
      });
      list.forEach(show);
      heads.forEach(({ man }) => man.el.classList.add('named'));
      live = false;
      clock = 0;
      scene.changed();
      scene.after(LOOK, () => {
        heads.forEach(({ man }) => man.el.classList.remove('named'));
        live = true;
        scene.sound.go();
      });
    }

    function show({ i, x, z, a, on }) {
      heads[i].man.put(x, z, 0, { grow: on ? 1 : 0.75, fade: on ? 1 : 0.55 });
      heads[i].eyes.style.transform = `rotate(${a.toFixed(2)}rad)`;
    }

    function draw(one, x, z) {
      [[low, 1, 0.07], [face, 0, 0]].forEach(([{ pen }, k, drop]) => {
        pen.strokeStyle = paint[one.i][k];
        pen.lineWidth = THICK;
        pen.lineCap = 'round';
        pen.beginPath();
        pen.moveTo(x, z + drop);
        pen.lineTo(one.x, one.z + drop);
        pen.stroke();
      });
    }

    function crash(one) {
      one.on = false;
      list.forEach((other) => other.on && score[other.i]++);
      players.forEach(({ i }) => scene.seat(i, score[i]));
      scene.seat(one.i, undefined, 'out');
      const { x, y } = plane.spot(one.x, one.z, 0.2);
      scene.fx.pop(x, y, { count: 18, power: 0.4, life: 1.1 });
      scene.sound.thud(1, scene.pan(x));
      scene.tell(one.i, { hit: 1 });
      show(one);
    }

    /** Этот раунд последний? Раз стал, таким и останется. */
    function last() {
      const spent = Date.now() - began;
      return round >= 5 || spent > TIME || (round >= 3 && spent > TIME / 3);
    }

    function check() {
      if (!live || list.filter(({ on }) => on).length > 1) return;
      live = false;
      const best = list.find(({ on }) => on);
      if (best) {
        const { x, y } = plane.spot(best.x, best.z, 0.3);
        scene.fx.pop(x, y, { count: 30 });
        scene.sound.six();
      }
      scene.changed();
      const enough = last();
      scene.after(1500, () => {
        if (enough) scene.finish(ranking(score));
        else {
          players.forEach(({ i }) => scene.seat(i, undefined, ''));
          lay();
        }
      });
    }

    return {
      layout() {},
      start() {
        began = Date.now();
        players.forEach(({ i }) => scene.seat(i, 0));
        lay();
      },
      keys(i, [side]) {
        if (list[i]) list[i].side = side;
      },
      frame(passed) {
        if (!live) return;
        clock += passed;
        const fast = SPEED + HASTE * clock;
        const crashed = [];
        for (const one of list) {
          if (!one.on) continue;
          for (let left = passed; left > 0; left -= 0.012) {
            const dt = Math.min(left, 0.012), x = one.x, z = one.z;
            one.a += one.side * TURN * dt;
            one.x += Math.cos(one.a) * fast * dt;
            one.z += Math.sin(one.a) * fast * dt;
            if (one.hole > 0) one.hole -= dt;
            else {
              draw(one, x, z);
              one.tail.push([one.x, one.z]);
              one.gap -= dt;
              if (one.gap < 0) {
                one.gap = scene.random(...GAP);
                one.hole = HOLE;
              }
            }
            // След становится опасным, только когда голова от него отъехала.
            while (one.tail.length && Math.hypot(one.tail[0][0] - one.x, one.tail[0][1] - one.z) > SAFE) mark(...one.tail.shift(), one.i);
            if (hits(one)) {
              crashed.push(one);
              break;
            }
          }
          show(one);
        }
        crashed.forEach(crash);
        if (crashed.length) {
          scene.changed();
          check();
        }
      },
      state: () => ({ round, live, on: list.map(({ on }) => on), score, last: last() }),
    };
  },

  pad(key) {
    createHalves(key.root, { on: (side) => key.keys([side]) });
    let shown = '';
    return {
      show(mini) {
        if (!mini) return;
        const on = mini.on[key.i] !== false, now = `${mini.round}${on}`, fresh = now !== shown;
        const mine = t('Твой счёт: {n}', { n: mini.score[key.i] });
        shown = now;
        if (on) {
          if (fresh) key.wake();
          key.say(t('Раунд {n}', { n: mini.round }), mine);
        } else {
          if (fresh) key.buzz([60, 40, 120]);
          key.rest(t('Бум!'), mini.last ? mine : t('Скоро новый раунд'));
        }
      },
      tell: ({ hit }) => hit && key.buzz(90),
    };
  },
};
