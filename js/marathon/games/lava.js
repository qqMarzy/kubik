// Мини-игра «Пол — это лава»: плитки краснеют и проваливаются. Кто продержится дольше?

import { createStick } from '../keys.js';
import { fit, ranking } from '../plan.js';
import { createWalkers, spread } from '../walkers.js';
import { ring } from '../plane.js';
import { t } from '../../lang.js';

const SPEED = 3.6;
const WARN = [1500, 760]; // мс: сколько плитка краснеет, сначала и под конец
const GAP = [1250, 480]; // мс между волнами
const BACK = 4600; // мс: столько провала нет, потом плитка возвращается…
const LAST = 40; // …но только первые столько секунд
const ENOUGH = 38; // секунд: если раунд кончился раньше, играем ещё один

export const lava = {
  id: 'lava',
  title: () => t('Пол — это лава'),
  rule: () => t('Плитки краснеют и проваливаются, всё быстрее и быстрее. Не упади! Можно и подтолкнуть соседа'),
  how: () => t('Положи палец на экран и веди: фишка бежит туда же'),
  more: () => [t('За раунд — по очку за каждого, кто выбыл раньше тебя.')],

  tv(scene) {
    const { players, n } = scene;
    const W = fit(n, 8, 11, 13), D = fit(n, 5, 6, 7);
    const plane = scene.plane({ w: W, d: D, edge: 0.4, rect: () => scene.field({ side: 7, top: 5, bottom: 14 }) });
    // Лава под плитками: пятна посветлее.
    const pools = Array.from({ length: 16 }, () => {
      const r = scene.random(0.25, 0.8);
      return [scene.random(r, W - r), scene.random(r, D - r), r];
    });
    plane.draw(() => `${plane.slab(0.5)}<path d="${plane.shape([[0, 0], [W, 0], [W, D], [0, D]])}" fill="var(--tomato)"/>
      <path d="${pools.map(([x, z, r]) => plane.shape(ring(x, z, r, 20))).join('')}" fill="var(--orange)"/>`);
    const tiles = [];
    for (let row = 0; row < D; row++) {
      for (let col = 0; col < W; col++) {
        const el = plane.card(col, row, col + 1, row + 1, '<i></i>', 80);
        tiles.push({ el, state: 'ok', stop: () => {} });
      }
    }
    const score = players.map(() => 0);
    let walkers = null;
    let live = false;
    let clock = 0; // секунд идёт раунд
    let began = 0;
    let round = 0;

    const at = (x, z) => (x < 0 || z < 0 || x >= W || z >= D ? null : tiles[Math.floor(z) * W + Math.floor(x)]);
    const between = ([a, b]) => a + (b - a) * Math.min(1, clock / 50);

    function set(tile, state) {
      tile.state = state;
      tile.el.className = `laid ${state}`;
    }

    function heat(tile) {
      if (!tile || tile.state !== 'ok') return;
      const warn = between(WARN), mine = round;
      set(tile, 'hot');
      tile.stop = scene.after(warn, () => {
        if (mine !== round) return;
        set(tile, 'gone');
        if (clock < LAST) tile.stop = scene.after(BACK, () => mine === round && set(tile, 'ok'));
      });
    }

    /** Следующие плитки: россыпью, полосой или прямо под чьими-то ногами. */
    function wave() {
      if (!live) return;
      const ok = tiles.filter(({ state }) => state === 'ok'), alive = walkers.list.filter(({ on }) => on);
      const kind = Math.random();
      if (kind < 0.16 && clock > 6) {
        const row = scene.int(0, D - 1);
        for (let col = 0; col < W; col++) scene.after(col * 45, () => live && heat(tiles[row * W + col]));
      } else if (kind < 0.32 && clock > 6) {
        const col = scene.int(0, W - 1);
        for (let row = 0; row < D; row++) scene.after(row * 60, () => live && heat(tiles[row * W + col]));
      } else {
        const many = Math.round((3 + n * 0.4 + clock * 0.11) * fit(n, 0.8, 1, 1)); // на маленьком поле и волна меньше
        scene.shuffle(ok).slice(0, many).forEach(heat);
        const one = scene.pick(alive);
        if (one && Math.random() < 0.55) heat(at(one.x, one.z));
      }
      scene.sound.tick(0.35, 0);
      scene.after(between(GAP), wave);
    }

    function lay() {
      round++;
      clock = 0;
      tiles.forEach((tile) => {
        tile.stop();
        set(tile, 'ok');
      });
      if (!walkers) walkers = createWalkers(scene, plane, players, spread(n, W, D, 1.5), { speed: () => SPEED });
      else {
        const spots = scene.shuffle(spread(n, W, D, 1.5));
        walkers.list.forEach((one, i) => Object.assign(one, { x: spots[i][0], z: spots[i][1], vx: 0, vz: 0, on: true, up: 0, fade: 1, grow: 1, sink: 0 }));
      }
      walkers.list.forEach(({ man }) => man.el.classList.add('named'));
      walkers.draw();
    }

    function go() {
      live = true;
      scene.after(1500, () => walkers.list.forEach(({ man }) => man.el.classList.remove('named')));
      scene.after(900, wave);
      scene.changed();
    }

    function fall(one) {
      one.on = false;
      one.sink = 0.001;
      walkers.list.forEach((other) => other.on && score[other.i]++);
      players.forEach(({ i }) => scene.seat(i, score[i]));
      scene.seat(one.i, undefined, 'out');
      const { x, y } = plane.spot(one.x, one.z);
      scene.fx.pop(x, y, { count: 22, power: 0.5, life: 1 });
      scene.sound.fall(scene.pan(x));
      scene.tell(one.i, { hit: 1 });
    }

    function check() {
      const alive = walkers.list.filter(({ on }) => on);
      if (!live || alive.length > 1) return;
      live = false;
      if (alive[0]) {
        const { x, y } = plane.spot(alive[0].x, alive[0].z, 0.8);
        scene.fx.pop(x, y, { count: 34 });
        scene.sound.six();
      }
      scene.changed();
      scene.after(1500, () => {
        if ((Date.now() - began) / 1000 > ENOUGH || round >= 4) {
          scene.finish(ranking(score));
          return;
        }
        players.forEach(({ i }) => scene.seat(i, undefined, ''));
        lay();
        scene.changed();
        scene.after(900, go);
      });
    }

    lay();

    return {
      start() {
        began = Date.now();
        players.forEach(({ i }) => scene.seat(i, 0));
        go();
      },
      keys(i, keys) {
        walkers.list[i].keys = keys;
      },
      frame(passed, play) {
        if (play && live) {
          clock += passed;
          walkers.step(passed);
          const fallen = walkers.list.filter((one) => one.on && (at(one.x, one.z) || { state: 'gone' }).state === 'gone');
          fallen.forEach(fall);
          if (fallen.length) {
            scene.changed();
            check();
          }
        }
        walkers.list.forEach((one) => {
          if (one.on || !one.sink || one.sink >= 1) return;
          one.sink = Math.min(1, one.sink + passed * 2.2);
          one.up = -0.9 * one.sink;
          one.grow = 1 - 0.4 * one.sink;
          one.fade = 1 - one.sink;
        });
        walkers.draw(passed);
      },
      state: () => ({ round, live, on: walkers.list.map(({ on }) => on), score }),
    };
  },

  pad(key) {
    createStick(key.root, { on: (keys) => key.keys(keys) });
    let shown = '';
    return {
      show(mini) {
        if (!mini) return;
        const on = mini.on[key.i], now = `${mini.round}${on}`;
        if (now === shown) return;
        shown = now;
        if (on) {
          key.wake();
          key.say(t('Не упади!'), t('Веди пальцем и смотри на телевизор'));
        } else {
          key.buzz([60, 40, 160]);
          key.rest(t('Бульк!'), t('Твой счёт: {n}', { n: mini.score[key.i] }));
        }
      },
    };
  },
};
