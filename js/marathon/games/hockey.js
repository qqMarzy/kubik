// Мини-игра «Хоккей»: круглый стол, у каждого свои ворота и бита. Пропустил три шайбы — выбываешь.

import { createDrag } from '../keys.js';
import { ranking } from '../plan.js';
import { ring } from '../plane.js';
import { t } from '../../lang.js';

const BIG = 5; // радиус стола
const RIM = 0.34; // ширина борта
const PUCK = 0.3, BAT = 0.5; // радиусы шайбы и биты
const FAST = [4.6, 11.5]; // клеток в секунду: на подаче и самая большая
const LIVES = 3;
const LIMIT = 100; // секунд: дольше не играем
const MORE = 24, SOON = 14; // раз в столько секунд шайб на одну больше, а вдвоём вторая — на столько раньше

const angle = (i, n) => Math.PI / 2 + (i / n) * 2 * Math.PI;
/** Половина ворот в радианах: места у стола поровну, но ворота не шире, чем можно закрыть. Вдвоём они шире: иначе долго ничья. */
const gate = (n) => (n < 3 ? 0.58 : Math.min(0.42, (0.62 * Math.PI) / n));
/** Разница углов от −π до π. */
const apart = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

export const hockey = {
  id: 'hockey',
  title: () => t('Хоккей'),
  rule: () => t('У каждого свои ворота. Отбивай шайбы: пропустишь три — выбываешь. Шайб будет всё больше'),
  how: () => t('Веди пальцем в ту сторону, куда на телевизоре должна ехать твоя бита'),
  more: () => [t('Побеждает последний, у кого остались жизни. Время вышло — тот, у кого их больше.')],

  tv(scene) {
    const { players, n } = scene;
    const plane = scene.plane({ w: 2 * BIG, d: 2 * BIG, edge: 0.1, high: 0.5, rect: () => scene.field({ side: 10, top: 4, bottom: 14 }) });
    const g = gate(n), lives = players.map(() => LIVES), score = players.map(() => 0);
    const arc = (a0, a1, r0, r1) => {
      const steps = 14, at = (i, r) => [BIG + r * Math.cos(a0 + ((a1 - a0) * i) / steps), BIG + r * Math.sin(a0 + ((a1 - a0) * i) / steps)];
      const list = Array.from({ length: steps + 1 }, (_, i) => i);
      return list.map((i) => at(i, r1)).concat(list.reverse().map((i) => at(i, r0)));
    };
    const paint = () => plane.draw(() => `${plane.tile(ring(BIG, BIG, BIG, 96), 'plum', 0.24)}
      <path d="${plane.shape(ring(BIG, BIG, BIG - RIM, 96))}" fill="var(--board)"/>
      <path d="${plane.shape(ring(BIG, BIG, 1.25, 48))}" fill="var(--plum)"/><path d="${plane.shape(ring(BIG, BIG, 1.12, 48))}" fill="var(--board)"/>
      ${players.filter(({ i }) => lives[i]).map((one) => `<path d="${plane.shape(arc(angle(one.i, n) - g, angle(one.i, n) + g, BIG - RIM - 0.02, BIG + 0.02))}" fill="var(--${one.hue})"/>`).join('')}`);
    paint();

    const bats = players.map((one, i) => {
      const man = plane.figure([{ shape: 'disc', color: one.hue, size: BAT * 2 }], one.name);
      man.el.classList.add('named');
      return { i, man, at: 0, want: 0, x: 0, z: 0, vx: 0, vz: 0, on: true, fade: 1 };
    });
    const pucks = [];
    let live = false;
    let clock = 0;
    let order = 0;

    const REACH = BIG - RIM - BAT - 0.12; // на каком радиусе ездят биты
    function placeBat(bat, passed) {
      const x0 = bat.x, z0 = bat.z, step = 7 * passed;
      bat.at += scene.clamp(bat.want - bat.at, -step, step);
      const a = angle(bat.i, n) + bat.at * (g - 0.06);
      bat.x = BIG + REACH * Math.cos(a);
      bat.z = BIG + REACH * Math.sin(a);
      if (passed) {
        bat.vx = (bat.x - x0) / passed;
        bat.vz = (bat.z - z0) / passed;
      }
    }

    function serve(puck) {
      const alive = players.filter(({ i }) => lives[i]);
      if (!alive.length) return;
      const a = angle(scene.pick(alive).i, n) + scene.random(-0.5, 0.5) * g;
      Object.assign(puck, { x: BIG, z: BIG, vx: FAST[0] * Math.cos(a), vz: FAST[0] * Math.sin(a), on: true, rest: 0.7, sink: 0, fade: 0 });
    }

    function add() {
      const puck = { man: plane.figure([{ shape: 'puck', color: 'snow', size: PUCK * 2 }]) };
      pucks.push(puck);
      serve(puck);
    }

    const pan = (one) => scene.pan(plane.spot(one.x, one.z).x);

    function goal(puck, i) {
      puck.on = false;
      puck.sink = 0.001;
      lives[i]--;
      const { x, y } = plane.spot(puck.x, puck.z, 0.2);
      scene.fx.pop(x, y, { count: 20, power: 0.5, life: 1 });
      scene.sound.wrong(scene.pan(x));
      scene.tell(i, { hit: 1 });
      scene.quake(plane.root);
      show(i);
      if (!lives[i]) {
        score[i] = ++order;
        bats[i].on = false;
        paint();
        scene.sound.fall(scene.pan(x));
      }
      scene.changed();
      if (players.filter((one) => lives[one.i]).length <= 1) stop();
    }

    const show = (i) => scene.seat(i, '●'.repeat(lives[i]) || '–', lives[i] ? '' : 'out');

    function stop() {
      if (!live) return;
      live = false;
      players.forEach(({ i }) => lives[i] && (score[i] = 100 + lives[i]));
      const top = Math.max(...score);
      players.forEach(({ i }) => {
        if (score[i] !== top) return;
        scene.seat(i, undefined, 'lead');
        const { x, y } = plane.spot(bats[i].x, bats[i].z, 0.4);
        scene.fx.pop(x, y, { count: 36 });
      });
      scene.sound.six();
      scene.changed();
      scene.after(1600, () => scene.finish(ranking(score)));
    }

    function fly(puck, dt) {
      if (puck.rest > 0) {
        puck.rest -= dt;
        return;
      }
      puck.x += puck.vx * dt;
      puck.z += puck.vz * dt;
      for (const bat of bats) {
        if (!bat.on) continue;
        const dx = puck.x - bat.x, dz = puck.z - bat.z, far = Math.hypot(dx, dz) || 1e-3;
        if (far >= PUCK + BAT) continue;
        const nx = dx / far, nz = dz / far;
        puck.x = bat.x + nx * (PUCK + BAT);
        puck.z = bat.z + nz * (PUCK + BAT);
        const hit = (puck.vx - bat.vx) * nx + (puck.vz - bat.vz) * nz;
        if (hit >= 0) continue;
        puck.vx -= 2 * hit * nx * 0.92;
        puck.vz -= 2 * hit * nz * 0.92;
        // Бита отбивает к середине стола: иначе шайба может прилипнуть к воротам.
        const cx = BIG - puck.x, cz = BIG - puck.z, c = Math.hypot(cx, cz) || 1;
        puck.vx += (cx / c) * 1.6;
        puck.vz += (cz / c) * 1.6;
        speed(puck, 1.06);
        scene.sound.thud(0.7, pan(puck));
      }
      const dx = puck.x - BIG, dz = puck.z - BIG, far = Math.hypot(dx, dz), wall = BIG - RIM - PUCK;
      if (far <= wall) return;
      const a = Math.atan2(dz, dx), keeper = players.find((one) => lives[one.i] && Math.abs(apart(a, angle(one.i, n))) < g - 0.03);
      if (keeper) {
        if (far > BIG - RIM * 0.4) goal(puck, keeper.i);
        return;
      }
      const nx = dx / far, nz = dz / far, out = puck.vx * nx + puck.vz * nz;
      puck.x = BIG + nx * wall;
      puck.z = BIG + nz * wall;
      if (out <= 0) return;
      puck.vx -= 2 * out * nx;
      puck.vz -= 2 * out * nz;
      // Немного случая, чтобы шайба не ходила по одной линии.
      const turn = scene.random(-0.22, 0.22), { vx, vz } = puck;
      puck.vx = vx * Math.cos(turn) - vz * Math.sin(turn) - nx * 0.4;
      puck.vz = vx * Math.sin(turn) + vz * Math.cos(turn) - nz * 0.4;
      speed(puck, 1.01);
      scene.sound.thud(0.3, pan(puck));
    }

    function speed(puck, k) {
      const fast = Math.hypot(puck.vx, puck.vz) || 1, want = scene.clamp(fast * k, FAST[0], FAST[1]);
      puck.vx *= want / fast;
      puck.vz *= want / fast;
    }

    function bump(a, b) {
      const dx = b.x - a.x, dz = b.z - a.z, far = Math.hypot(dx, dz) || 1e-3;
      if (far >= PUCK * 2 || a.rest > 0 || b.rest > 0) return;
      const nx = dx / far, nz = dz / far, deep = PUCK * 2 - far, hit = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
      a.x -= nx * deep * 0.5;
      a.z -= nz * deep * 0.5;
      b.x += nx * deep * 0.5;
      b.z += nz * deep * 0.5;
      if (hit <= 0) return;
      a.vx -= nx * hit;
      a.vz -= nz * hit;
      b.vx += nx * hit;
      b.vz += nz * hit;
    }

    return {
      start() {
        live = true;
        players.forEach(({ i }) => show(i));
        scene.after(1600, () => bats.forEach(({ man }) => man.el.classList.remove('named')));
        add();
        scene.changed();
      },
      keys(i, [at]) {
        bats[i].want = scene.clamp(Number(at) || 0, -1, 1);
      },
      frame(passed, play) {
        bats.forEach((bat) => {
          placeBat(bat, play ? passed : 0);
          if (!bat.on) bat.fade = Math.max(0, bat.fade - passed * 2);
          bat.man.put(bat.x, bat.z, 0, { fade: bat.fade, grow: 0.7 + 0.3 * bat.fade });
        });
        if (play && live) {
          clock += passed;
          const alive = lives.filter(Boolean).length;
          if (pucks.length < Math.min(4, Math.ceil(alive / 2.5) + Math.floor((clock + (n < 3 ? SOON : 0)) / MORE))) add();
          for (let left = passed; left > 0; left -= 0.008) {
            const dt = Math.min(left, 0.008);
            pucks.forEach((puck) => puck.on && fly(puck, dt));
            for (let a = 0; a < pucks.length; a++) for (let b = a + 1; b < pucks.length; b++) if (pucks[a].on && pucks[b].on) bump(pucks[a], pucks[b]);
          }
          if (clock > LIMIT) stop();
        }
        pucks.forEach((puck) => {
          if (puck.on) {
            puck.fade = Math.min(1, puck.fade + passed * 4);
            puck.man.put(puck.x, puck.z, 0, { fade: puck.fade, grow: 1.6 - 0.6 * puck.fade });
          } else if (puck.sink) {
            puck.sink += passed * 2.4;
            puck.x += puck.vx * passed * 0.5;
            puck.z += puck.vz * passed * 0.5;
            puck.man.put(puck.x, puck.z, 0, { fade: Math.max(0, 1 - puck.sink) });
            if (puck.sink > 1.6 && live) serve(puck);
          }
        });
      },
      state: () => ({ lives, live }),
    };
  },

  pad(key) {
    const a = angle(key.i, key.n), along = [-Math.sin(a), Math.cos(a)]; // куда бита едет, когда угол растёт
    let at = 0;
    const drag = createDrag(key.root, {
      on(dx, dy, done) {
        if (done) return;
        at = Math.min(Math.max(at + (dx * along[0] + dy * along[1]) * 5, -1), 1);
        key.keys([Math.round(at * 100) / 100]);
        drag.show(at);
      },
    });
    drag.el.children[0].style.transform = `rotate(${((a * 180) / Math.PI + 90).toFixed(1)}deg)`;
    let lives = -1;
    return {
      show(mini) {
        if (!mini || mini.lives[key.i] === lives) return;
        lives = mini.lives[key.i];
        if (lives) key.say(t('Защищай ворота!'), t('Осталось: {n}', { n: lives }));
        else key.rest(t('Ворота закрыты'), t('Смотри, кто останется последним'));
      },
      tell: () => key.buzz([60, 40, 60]),
    };
  },
};
