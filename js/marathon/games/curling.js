// Перебивка «Кёрлинг»: толкни камень к середине мишени. Чужие можно выбивать.

import { createFlick } from '../keys.js';
import { fit, ranking } from '../plan.js';
import { ring } from '../plane.js';
import { t } from '../../lang.js';

const W = 16, D = 9.4;
const throws = (n) => fit(n, 4, 3, 2); // камней у каждого
const AIM = 8; // секунд на бросок
const DRAG = 2.7; // на столько клеток в секунду за секунду камень тормозит
const FAST = [2.2, 9.5]; // самый слабый и самый сильный толчок

export const curling = {
  id: 'curling',
  short: true,
  title: () => t('Кёрлинг'),
  rule: () => t('Толкни свой камень к середине мишени. Чужие камни можно выбивать. Чей ближе, тот и победил'),
  how: () => t('Смахни камень вверх: чем резче, тем дальше он уедет'),
  more: () => [t('В зачёт идёт только твой лучший камень. Улетел за край — не считается.')],

  tv(scene) {
    const { players, n } = scene;
    const SIZE = n > 5 ? 0.98 : 1.18, R = SIZE * 0.5;
    const plane = scene.plane({ w: W, d: D, edge: 0.25, high: 0.5, rect: () => scene.field({ side: 10, top: 5, bottom: 14 }) });
    const cx = W / 2, cz = D / 2;
    plane.draw(() => `${plane.slab(1.2)}${[[2.9, 'plum'], [2.05, 'citron'], [1.2, 'plum'], [0.45, 'die']].map(([r, color]) => `<path d="${plane.shape(ring(cx, cz, r, 48))}" fill="var(--${color})"/>`).join('')}`);
    const homes = players.map((one, i) => {
      const a = -Math.PI / 2 + ((i + 0.5) / n) * 2 * Math.PI;
      return [cx + (W / 2 - 0.9) * Math.cos(a), cz + (D / 2 - 0.9) * Math.sin(a)];
    });
    const stones = [];
    let turn = 0;
    let live = false;
    let still = 0;

    function serve() {
      turn++;
      players.forEach((one, i) => {
        const [x, z] = homes[i];
        const man = plane.figure([{ shape: 'stone', color: one.hue, size: SIZE }], one.name);
        const stone = { i, turn, x, z, vx: 0, vz: 0, thrown: false, on: true, sink: 0, man };
        stones.push(stone);
        man.put(x, z);
        man.el.classList.add('named');
      });
      live = true;
      still = 0;
      scene.timer(AIM, () => {
        live = false;
        // Кто не бросил, у того камень остаётся где стоял.
        stones.forEach((stone) => (stone.thrown = true));
        scene.changed();
      });
      scene.changed();
    }

    const distance = (stone) => Math.hypot(stone.x - cx, stone.z - cz);
    const best = (i) => Math.min(...stones.filter((stone) => stone.i === i && stone.on && stone.moved).map(distance), 99);

    function bump(a, b) {
      const dx = b.x - a.x, dz = b.z - a.z, far = Math.hypot(dx, dz) || 1e-3, deep = R * 2 - far;
      if (deep <= 0) return;
      const nx = dx / far, nz = dz / far, hit = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
      [a, b].forEach((stone, k) => {
        stone.x += nx * deep * (k ? 0.5 : -0.5);
        stone.z += nz * deep * (k ? 0.5 : -0.5);
      });
      if (hit <= 0) return;
      const push = hit * 0.96;
      a.vx -= nx * push;
      a.vz -= nz * push;
      b.vx += nx * push;
      b.vz += nz * push;
      b.moved = a.moved = true;
      scene.sound.thud(Math.min(1, hit / 6), scene.pan(plane.spot(a.x, a.z).x));
    }

    function finish() {
      const order = players.map(({ i }) => best(i));
      const top = Math.min(...order);
      players.forEach(({ i }) => scene.seat(i, order[i] < 99 ? '' : '–', order[i] === top && top < 99 ? 'lead' : ''));
      if (top < 99) {
        const winner = stones.find((stone) => stone.on && stone.moved && distance(stone) === top), { x, y } = plane.spot(winner.x, winner.z, 0.3);
        scene.fx.pop(x, y, { count: 36 });
        scene.sound.gain(500, 0);
      }
      scene.after(1300, () => scene.finish(ranking(order.map((far) => (far < 99 ? -far : null)))));
    }

    return {
      start: serve,
      act(i, { do: what, x = 0, y = 0 }) {
        const stone = stones.find((one) => one.i === i && one.turn === turn);
        if (what !== 'throw' || !live || !stone || stone.thrown) return;
        // Вверх на телефоне — это к мишени, где бы игрок ни стоял.
        const force = Math.min(2.6, Math.hypot(x, y) || 0), fast = FAST[0] + (FAST[1] - FAST[0]) * Math.min(1, force / 2.6);
        const [hx, hz] = homes[i], far = Math.hypot(cx - hx, cz - hz), ux = (cx - hx) / far, uz = (cz - hz) / far;
        const side = scene.clamp(x / Math.max(0.2, y), -1.2, 1.2), k = fast / Math.hypot(1, side);
        stone.vx = (ux - uz * side) * k;
        stone.vz = (uz + ux * side) * k;
        stone.thrown = stone.moved = true;
        stone.man.el.classList.remove('named');
        scene.sound.whoosh(0.16, scene.pan(plane.spot(stone.x, stone.z).x));
        scene.changed();
        if (stones.every((one) => one.thrown || !players[one.i].on)) {
          live = false;
          scene.calmFuse();
        }
      },
      frame(passed, play) {
        if (!play) return;
        for (let left = passed; left > 0; left -= 0.008) {
          const dt = Math.min(left, 0.008);
          for (const stone of stones) {
            if (!stone.on) continue;
            const fast = Math.hypot(stone.vx, stone.vz);
            if (fast) {
              const slow = Math.max(0, fast - DRAG * dt) / fast;
              stone.vx *= slow;
              stone.vz *= slow;
              stone.x += stone.vx * dt;
              stone.z += stone.vz * dt;
            }
            if (stone.x < -0.25 || stone.z < -0.25 || stone.x > W + 0.25 || stone.z > D + 0.25) {
              stone.on = false;
              scene.sound.fall(scene.pan(plane.spot(stone.x, stone.z).x));
            }
          }
          for (let a = 0; a < stones.length; a++) for (let b = a + 1; b < stones.length; b++) if (stones[a].on && stones[b].on) bump(stones[a], stones[b]);
        }
        let moving = false;
        stones.forEach((stone) => {
          if (stone.on) stone.man.put(stone.x, stone.z);
          else if (stone.sink < 1) {
            stone.sink = Math.min(1, stone.sink + passed * 2.4);
            stone.x += stone.vx * passed;
            stone.z += stone.vz * passed;
            stone.man.put(stone.x, stone.z, -1.4 * stone.sink, { fade: 1 - stone.sink });
            moving = true;
          }
          moving = moving || (stone.on && Math.hypot(stone.vx, stone.vz) > 0.02);
        });
        // Все камни остановились: следующий бросок или конец.
        still = live || moving ? 0 : still + passed;
        if (still < 0.5 || still > 5) return;
        still = 6;
        if (turn < throws(n)) serve();
        else finish();
      },
      state: () => ({ turn, live, thrown: stones.filter((one) => one.turn === turn).map(({ thrown }) => thrown) }),
    };
  },

  pad(key) {
    let turn = 0;
    const { unit, tilt, far } = { unit: 110, tilt: 50, far: 14 };
    const flick = createFlick(key.root, { on: (x, y) => key.act({ do: 'throw', x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 }) });
    const { canvas, width, height } = key.view.portrait([{ shape: 'stone', color: key.hues[key.i] }], { unit, tilt, far }).body;
    canvas.style.cssText = `width:${width}px;height:${height}px`;
    flick.el.children[1].append(canvas);
    return {
      show(mini) {
        if (!mini) return;
        if (mini.turn !== turn) {
          turn = mini.turn;
          flick.reset();
          key.wake();
          key.say(t('Камень {n} из {all}', { n: turn, all: throws(key.n) }), t('Смахни вверх, к мишени'));
        }
        if (mini.thrown[key.i] || !mini.live) key.rest(t('Смотри на телевизор'));
      },
    };
  },
};
