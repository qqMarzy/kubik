// Бросок горсти: числа выбираются честно заранее, а физика решает, как кубики
// полетят. Пока кубик в воздухе и ничего не касается, он незаметно доворачивается
// так, чтобы упасть нужной гранью; после первого касания — только законы физики.

import { HALF, HZ, FRAME } from './physics.js';
import { tumble } from './tumble.js';
import { AXES, FACES, topFace, settle } from './throw.js';
import { between, blend, mul, normalize, smooth, turnBetween, around } from './math.js';

const FLAT = 0.9995; // косинус наклона, при котором кубик ещё считается лежащим ровно
const TRIES = 14;

const random = (a, b) => a + Math.random() * (b - a);

/** Раздаёт места так, чтобы пути кубиков не пересекались: from[i] идёт в to[ответ[i]]. */
export function match(from, to) {
  const n = from.length;
  let best = null, bestCost = Infinity;
  const order = [], used = new Array(n).fill(false);
  const cost = from.map((a) => to.map((b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2));
  (function next(i, sum) {
    if (sum >= bestCost) return;
    if (i === n) {
      bestCost = sum;
      best = order.slice();
      return;
    }
    for (let j = 0; j < n; j++) {
      if (used[j]) continue;
      used[j] = true;
      order[i] = j;
      next(i + 1, sum + cost[i][j]);
      used[j] = false;
    }
  })(0, 0);
  return best;
}

/** Случайный толчок для каждого кубика: в сторону середины стола, с закруткой. */
function launch(dice, room) {
  const n = dice.length;
  const cx = (room.x0 + room.x1) / 2, cz = (room.z0 + room.z1) / 2;
  const reach = Math.min(room.x1 - room.x0, room.z1 - room.z0) / 2;
  const shift = Math.random() * 2 * Math.PI;
  const goals = dice.map((_, i) => {
    const angle = shift + (2 * Math.PI * (i + random(-0.25, 0.25))) / n;
    const far = n === 1 ? random(0, 0.12) : random(0.16, 0.42);
    return { x: cx + Math.cos(angle) * far * reach, z: cz + Math.sin(angle) * far * reach };
  });
  const order = match(dice, goals);
  return dice.map((die, i) => {
    const goal = goals[order[i]];
    const time = random(0.5, 0.58) + (i % 2) * 0.1; // соседи взлетают на разную высоту
    const vx = ((goal.x - die.x) / time) * 0.82, vz = ((goal.z - die.z) / time) * 0.82;
    // Кубик катится вперёд, но каждый немного по-своему.
    const axis = [vz + random(-3.5, 3.5), random(-2.5, 2.5), -vx + random(-3.5, 3.5)];
    const k = random(8, 15) / (Math.hypot(...axis) || 1);
    return { p: [die.x, HALF, die.z], q: die.q, v: [vx, 21 * time, vz], w: axis.map((a) => a * k) };
  });
}

/**
 * dice — где и как лежат кубики { x, z, q }, values — что должно выпасть,
 * room — бортики стола. Возвращает дорожку для каждого кубика.
 */
export function toss(dice, values, room) {
  const n = dice.length;
  let best = null;
  for (let i = 0; i < TRIES && !(best && best.good); i++) {
    const run = tumble(launch(dice, room), room);
    if (!run.rested) continue;
    const last = (run.count - 1) * n * FRAME;
    let level = 1, close = Infinity;
    for (let a = 0; a < n; a++) {
      const f = run.frames.subarray(last + a * FRAME, last + a * FRAME + FRAME);
      const up = [2 * (f[3] * f[4] + f[5] * f[6]), 1 - 2 * (f[3] ** 2 + f[5] ** 2), 2 * (f[4] * f[5] - f[3] * f[6])];
      level = Math.min(level, Math.max(...up.map(Math.abs)) - Math.abs(f[1] - HALF));
      for (let b = 0; b < a; b++) {
        close = Math.min(close, Math.hypot(f[0] - run.frames[last + b * FRAME], f[2] - run.frames[last + b * FRAME + 2]));
      }
    }
    // Нужны: все лежат ровно, никто не впритык, в полёте есть время довернуться.
    const flat = level > FLAT;
    const early = Math.min(...run.first);
    const good = flat && close > 1.06 && early > 0.3 && run.count / HZ < 2.3;
    const score = (flat ? 0 : 100) + Math.max(0, 1.06 - close) * 10 + Math.max(0, 0.3 - early) * 10 + run.count / HZ;
    if (!best || good || score < best.score) best = { run, good, score };
  }

  const { frames, count, first, hits } = best.run;
  return {
    good: best.good,
    hits: hits.map((hit) => ({ ...hit })),
    paths: dice.map((die, i) => {
      const at = (f) => frames.subarray((f * n + i) * FRAME, (f * n + i) * FRAME + FRAME);
      const end = settle(Array.from(at(count - 1).subarray(3)));
      const fix = between(AXES[FACES.indexOf(values[i])], AXES[topFace(end)]);
      const { axis, angle } = turnBetween([0, 0, 0, 1], fix);
      const until = Math.min(first[i], count / HZ) * 0.94;

      const path = [];
      for (let f = 0; f < count; f++) {
        const [x, y, z, ...q] = at(f);
        path.push({ x, y, z, q: mul(q, around(axis, angle * smooth(f / HZ / until))) });
      }
      const rest = { x: path[count - 1].x, y: HALF, z: path[count - 1].z, q: normalize(mul(end, fix)) };
      let stop = count - 1;
      while (stop > 0) {
        const p = path[stop - 1];
        const same = Math.abs(p.q.reduce((sum, v, k) => sum + v * rest.q[k], 0));
        if (Math.hypot(p.x - rest.x, p.y - HALF, p.z - rest.z) > 0.004 || same < 0.999995) break;
        stop--;
      }
      for (let f = Math.max(0, stop - 8); f <= stop; f++) {
        const k = smooth(1 - (stop - f) / 8), p = path[f];
        path[f] = { x: p.x + (rest.x - p.x) * k, y: p.y + (HALF - p.y) * k, z: p.z + (rest.z - p.z) * k, q: blend(p.q, rest.q, k) };
      }
      path.length = stop + 1;
      return { path, rest, length: stop / HZ };
    }),
  };
}
