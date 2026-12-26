// Беговые дорожки: по одной на каждого, слева старт, справа финиш. По ним бегут в нескольких
// мини-играх, поэтому дорожки и бегуны — общие.

import { block } from './plane.js';

const START = 0.75, FINISH = 1.15; // клеток от краёв до старта и до финиша
const HOP = 0.95; // клеток в одном прыжке

/**
 * runners — кто бежит: [{ parts, tag }], parts — из чего фигура, см. dice/portrait.js; top — сколько
 * места оставить наверху, в сотых долях высоты экрана. Возвращает
 * { plane, men, show(i, доля пути, секунд прошло) }.
 */
export function createTrack(scene, runners, top = 6) {
  const n = runners.length;
  const cell = Math.min(13, (78 - top) / (n + 0.7)); // в сотых долях высоты экрана
  const w = 150 / cell;
  const plane = scene.plane({ w, d: n, edge: 0.22, high: 1, rect: () => scene.field({ side: 10, top, bottom: 15 }) });
  plane.draw(() => {
    const lanes = runners.map((one, i) => `<path d="${plane.shape(block(0, i + 0.05, w, i + 0.95, 0.16))}" fill="var(--plum)"/>`).join('');
    const line = (x, wide, color) => `<path d="${plane.shape([[x, 0.05], [x + wide, 0.05], [x + wide, n - 0.05], [x, n - 0.05]])}" fill="var(--${color})"/>`;
    // Финиш в шашечку.
    const size = 0.25, checks = [];
    for (let row = 0; row < n / size - 0.5; row++) {
      for (let col = 0; col < 2; col++) {
        if ((row + col) % 2) continue;
        const x = w - FINISH + 0.35 + col * size, z = row * size;
        checks.push(plane.shape([[x, z], [x + size, z], [x + size, z + size], [x, z + size]]));
      }
    }
    return `${plane.slab(0.3)}${lanes}${line(START + 0.42, 0.06, 'die-side')}
      ${line(w - FINISH + 0.35, size * 2, 'die')}<path d="${checks.join('')}" fill="var(--pip)"/>`;
  });
  const men = runners.map(({ parts, tag }) => ({ man: plane.figure(parts, tag), at: 0, phase: 0, landed: 0 }));
  const track = {
    plane, men,

    /** Бегун i на доле пути k: 0 — старт, 1 — финиш. */
    show(i, k, passed = 0) {
      const one = men[i], x = START + (w - START - FINISH + 0.5) * k, was = START + (w - START - FINISH + 0.5) * one.at;
      const moved = Math.abs(x - was);
      one.at = k;
      // Прыжок доигрывается, даже если бегун встал.
      const rest = one.phase % 1;
      one.phase += moved > 1e-4 ? moved / HOP : rest ? Math.min(passed * 4, 1 - rest) : 0;
      const u = one.phase % 1, up = 0.34 * Math.sin(Math.PI * u);
      if (moved > 1e-4 && Math.floor(one.phase) !== one.landed) {
        one.landed = Math.floor(one.phase);
        scene.sound.step(one.landed % 5, 9, scene.pan(plane.spot(x, i + 0.5).x));
      }
      one.man.put(x, i + 0.5, up, { turn: moved > 1e-4 ? 0.07 : 0, squash: 1 + 0.12 * Math.sin(Math.PI * u) });
    },
  };
  men.forEach((one, i) => track.show(i, 0));
  return track;
}

/** Обычная фишка цвета игрока. */
export const pawnOf = ({ hue }) => [{ color: hue, size: 0.66 }];
