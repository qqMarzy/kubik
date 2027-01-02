// Перебивка «Кто смелее»: разгоняешь сани и отпускаешь так, чтобы они встали у самого края стола.

import { createPress } from '../keys.js';
import { ranking } from '../plan.js';
import { block } from '../plane.js';
import { format, t } from '../../lang.js';

const READY = 1800; // мс: прочитать, по чему едем
const TIME = 8; // секунд: потом рычаг отпускается сам
const W = 17, START = 1.2, EDGE = W + 0.3; // где сани стоят и где кончается стол
const CM = 25; // сантиметров в клетке

/** push — разгон, slow — торможение, клеток в секунду за секунду; start — с какой скоростью сани едут сами. */
const GROUNDS = [
  { id: 'table', push: 4.2, slow: 3.4, start: 0, title: () => t('Стол') },
  { id: 'ice', push: 3.4, slow: 1.3, start: 0, title: () => t('Лёд') },
  { id: 'hill', push: 4.6, slow: 2.2, start: 3.2, title: () => t('Под горку') },
];

/** Где сани будут через time секунд. */
function glide({ x, v, held }, time, { push, slow }) {
  if (held) return { x: x + v * time + (push * time * time) / 2, v: v + push * time, held };
  const u = Math.min(time, v / slow); // потом они уже стоят
  return { x: x + v * u - (slow * u * u) / 2, v: time < v / slow ? v - slow * time : 0, held };
}

const cm = (far) => t('{n} см', { n: format(far * CM < 10 ? Math.round(far * CM * 10) / 10 : Math.round(far * CM)) });

export const brave = {
  id: 'brave',
  short: true,
  title: () => t('Кто смелее'),
  rule: () => t('Разгонись и остановись у самого края стола. Кто ближе всех, у того больше очков, а кто упал — у тех ноль'),
  how: () => t('Держишь палец — разгоняешься, отпускаешь — тормозишь. Только сани ещё скользят!'),
  more: () => [
    t('Раундов три: стол, лёд и горка. На льду тормозить дольше, а с горки сани едут сами.'),
    t('Сани встали — всё, в этом раунде они больше не поедут.'),
  ],

  tv(scene) {
    const { players, n } = scene;
    const LANE = [0, 0, 2.7, 2.1, 1.6, 1.34, 1.16, 1.04, 0.98][n] || 1, D = n * LANE;
    const plane = scene.plane({ w: W, d: D, edge: 0.3, high: 0.9, rect: () => scene.field({ side: 11, top: 13, bottom: 15 }) });
    const verdict = scene.add('<b class="verdict"></b>');
    const size = Math.min(1.25, LANE * 0.82), lane = (i) => (i + 0.5) * LANE;
    const sleds = players.map((one, i) => {
      const man = plane.figure([{ shape: 'disc', color: one.hue === 'snow' ? 'orange' : 'snow', size: size * 1.25 }, { color: one.hue, size, y: size * 0.26 }], one.name);
      return { i, man, label: man.el.querySelector('.tag'), finger: false };
    });
    const score = players.map(() => 0);
    let round = 0;
    let ground = GROUNDS[0];
    let stage = 'ready'; // 'go' — едут, 'show' — все встали

    /** Дорожки: лёд блестит, а на горке стрелки вниз. */
    function paint() {
      plane.draw(() => `${plane.slab(0.5)}${players.map((one, i) => {
        const z0 = i * LANE + 0.07, z1 = (i + 1) * LANE - 0.07, z = lane(i), h = (z1 - z0) / 2;
        const strip = (color, more = '') => `<path d="${plane.shape([].concat(block(0, z0, 2, z1, 0.25).filter(([x]) => x < 1), [[EDGE, z0], [EDGE, z1]]))}" fill="var(--${color})"${more}/>`;
        const line = (points, color, wide, more = '') => `<path d="${plane.line(points)}" fill="none" stroke="var(--${color})" stroke-width="${(plane.cell * wide).toFixed(1)}" stroke-linecap="round" stroke-linejoin="round"${more}/>`;
        if (ground.id === 'ice') return strip('blue', ' opacity="0.5"') + [3.2, 7.1, 11.6, 14.9].map((x, k) => line([[x, z + h * 0.45], [x + 0.9 + 0.4 * (k % 2), z - h * 0.45]], 'flash', 0.05, ' opacity="0.35"')).join('');
        if (ground.id === 'hill') return strip('plum') + [3.4, 6.4, 9.4, 12.4].map((x) => line([[x, z - h * 0.5], [x + 0.55, z], [x, z + h * 0.5]], 'ink', 0.1, ' opacity="0.35"')).join('');
        return strip('plum');
      }).join('')}<path d="${plane.line([[EDGE - 0.16, -0.3], [EDGE - 0.16, D + 0.3]])}" fill="none" stroke="var(--citron)" stroke-width="${(plane.cell * 0.16).toFixed(1)}" stroke-dasharray="${(plane.cell * 0.34).toFixed(1)} ${(plane.cell * 0.22).toFixed(1)}"/>`);
    }

    function lay() {
      ground = GROUNDS[round++];
      stage = 'ready';
      paint();
      verdict.textContent = ground.title();
      scene.pop(verdict, 300);
      sleds.forEach((one) => {
        Object.assign(one, { mark: null, over: false, moved: false, far: -1, fall: 0, sway: 0 });
        one.man.put(START, lane(one.i));
        one.label.textContent = players[one.i].name;
        one.man.el.classList.remove('parked');
        one.man.el.classList.add('named');
        scene.seat(one.i, score[one.i], '');
      });
      scene.sound.next();
      scene.changed();
      scene.after(READY, go);
    }

    function go() {
      stage = 'go';
      const now = Date.now();
      sleds.forEach((one) => {
        one.man.el.classList.remove('named');
        one.moved = one.finger || ground.start > 0;
        one.mark = { x: START, v: ground.start, held: one.finger, at: now };
      });
      scene.sound.go();
      // Время вышло — рычаги отпускаются сами. Кто так и не тронулся, тот остаётся на старте.
      scene.timer(TIME, () => {
        sleds.forEach((one) => {
          if (one.over) return;
          if (one.moved) steer(one, false, Date.now());
          else one.over = true;
        });
        check();
      });
      scene.changed();
    }

    /** Палец лёг или поднялся в минуту at: нажатие могло задержаться в пути, поэтому едем с неё заново. */
    function steer(one, held, at) {
      if (stage !== 'go' || one.over || held === one.mark.held) return;
      const when = scene.clamp(at, one.mark.at, Date.now()), now = glide(one.mark, (when - one.mark.at) / 1000, ground);
      if (held && one.moved && !now.v) return; // уже встали
      if (held && !one.moved) scene.sound.whoosh(0.1, scene.pan(plane.spot(START, lane(one.i)).x));
      one.moved = one.moved || held;
      one.mark = Object.assign(now, { held, at: when });
    }

    function settle(one, x) {
      one.over = true;
      one.far = EDGE - x;
      one.sway = one.far < 0.7 ? 1 : 0; // у самого края сани ещё качаются
      one.label.textContent = cm(one.far);
      one.man.el.classList.add('named', 'parked');
      scene.seat(one.i, cm(one.far), 'done');
      scene.sound.thud(0.4, scene.pan(plane.spot(x, lane(one.i)).x));
      scene.changed();
      check();
    }

    function tumble(one) {
      one.over = true;
      one.far = -1;
      one.fall = performance.now();
      scene.seat(one.i, t('За край!'), 'out');
      scene.sound.fall(scene.pan(plane.spot(EDGE, lane(one.i)).x));
      scene.tell(one.i, { hit: 1 });
      scene.changed();
      check();
    }

    function check() {
      if (stage !== 'go' || sleds.some((one) => !one.over && (one.moved || players[one.i].on))) return;
      stage = 'show';
      scene.calmFuse();
      const list = sleds.filter(({ far }) => far >= 0).sort((a, b) => a.far - b.far);
      list.forEach((one, k) => {
        const gain = n - k;
        score[one.i] += gain;
        if (k) return;
        const { x, y } = plane.spot(EDGE - one.far, lane(one.i), 0.6);
        scene.seat(one.i, undefined, 'lead');
        scene.fx.pop(x, y, { count: 30, power: 0.6 });
        scene.sound.gain(300, 0);
      });
      scene.changed();
      scene.after(2600, () => (round < GROUNDS.length ? lay() : scene.finish(ranking(score, score.some(Boolean)))));
    }

    paint();
    sleds.forEach((one) => one.man.put(START, lane(one.i)));
    return {
      start: lay,
      act(i, { do: what, time }) {
        if (what !== 'hold' && what !== 'free') return;
        sleds[i].finger = what === 'hold';
        steer(sleds[i], sleds[i].finger, time);
      },
      frame(passed, live) {
        if (!live) return;
        const now = Date.now();
        sleds.forEach((one) => {
          if (one.fall) {
            const u = (performance.now() - one.fall) / 1000, v = Math.min(5, one.speed);
            if (u < 0.9) one.man.put(EDGE + 0.15 + v * u * 0.6, lane(one.i), -7 * u * u, { turn: 0.4 + 2.4 * u, fade: Math.max(0, 1 - u * 1.15) });
            else one.man.put(EDGE, lane(one.i), 0, { fade: 0 });
            return;
          }
          if (stage === 'ready' || !one.mark) return;
          if (one.over) {
            if (one.sway <= 0) return;
            one.sway -= passed * 0.9;
            one.man.put(one.far < 0 ? START : EDGE - one.far, lane(one.i), 0, { turn: 0.16 * Math.max(0, one.sway) * Math.sin(now / 70) });
            return;
          }
          const spot = glide(one.mark, Math.max(0, now - one.mark.at) / 1000, ground);
          one.speed = spot.v;
          if (spot.x >= EDGE) tumble(one);
          else {
            one.man.put(spot.x, lane(one.i), 0, { turn: one.mark.held ? -0.12 : spot.v ? 0.1 : 0 });
            if (one.moved && !spot.v && !spot.held) settle(one, spot.x);
          }
        });
      },
      /** Кто-то пропал, не тронувшись с места: ждать его незачем. */
      people: check,
      layout: () => paint(),
      relabel: () => (verdict.textContent = ground.title()),
      state: () => ({ round, stage, ground: GROUNDS.indexOf(ground), over: sleds.map(({ over }) => over), far: sleds.map(({ far }) => far), score }),
    };
  },

  pad(key) {
    let round = 0;
    let stage = '';
    let moved = false;
    const press = createPress(key.root, {
      down() {
        key.act({ do: 'hold' });
        if (stage === 'go') {
          moved = true;
          press.label(t('Едем!'));
        }
      },
      up() {
        key.act({ do: 'free' });
        if (moved) press.label(t('Тормозим…'));
      },
    });
    return {
      show(mini) {
        if (!mini) return;
        ({ stage } = mini);
        const over = mini.over[key.i], far = mini.far[key.i], total = t('Твой счёт: {n}', { n: format(mini.score[key.i]) });
        if (mini.round !== round) {
          ({ round } = mini);
          moved = false;
          key.wake();
          press.label(t('Держи!'));
          key.buzz(30);
        }
        if (stage !== 'ready' && over) {
          key.rest(far < 0 ? (moved || mini.ground === 2 ? t('За край!') : t('Поздно!')) : cm(far), stage === 'show' ? total : t('Ждём остальных'));
        } else key.say(GROUNDS[mini.ground].title(), stage === 'go' ? t('Отпустишь — затормозишь') : t('Раунд {n} из {all}', { n: mini.round, all: GROUNDS.length }));
      },
      tell: () => key.buzz([60, 40, 160]),
    };
  },
};
