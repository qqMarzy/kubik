// Какой бросок показать: число выбирается честно, а потом к нему подбирается
// движение, которое по законам физики заканчивается этой гранью.

import { HALF, HZ, FRAME, simulate } from './physics.js';
import { THROWS } from './throws.js';
import { DEG, mul, back, yaw, blend, between, rotate, normalize, smooth } from './math.js';

const LEAN = 26; // насколько криво кубику можно лечь, градусов
const MEMORY = 24; // столько последних бросков не повторяется

// Оси кубика в том же порядке, что в таблице бросков, и числа на этих гранях.
export const AXES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
export const FACES = [3, 4, 1, 6, 2, 5];

const random = (a, b) => a + Math.random() * (b - a);
const wrap = (deg) => ((((deg + 45) % 90) + 90) % 90) - 45;

/** Номер оси, которая ближе всего к направлению v. */
function faceAlong(v) {
  const i = [0, 1, 2].reduce((a, b) => (Math.abs(v[b]) > Math.abs(v[a]) ? b : a));
  return i * 2 + (v[i] < 0 ? 1 : 0);
}

export const topFace = (q) => faceAlong(rotate(back(q), [0, 1, 0]));

/** Число на верхней грани. */
export const topValue = (q) => FACES[topFace(q)];

/** Честное случайное число 1–6. */
export function fairValue() {
  const byte = new Uint8Array(1);
  do crypto.getRandomValues(byte);
  while (byte[0] >= 252); // 252 делится на 6 без остатка, лишнее отбрасываем
  return (byte[0] % 6) + 1;
}

/** На сколько лежащий кубик повёрнут от ровного положения: −45…45 градусов. */
export function heading(q) {
  const side = AXES.map((a) => rotate(q, a)).find((v) => Math.abs(v[1]) < 0.5);
  return wrap(Math.atan2(-side[2], side[0]) / DEG);
}

/** Ставит кубик ровно на грань, ничего больше не меняя. */
export const settle = (q) => normalize(mul(between(rotate(q, AXES[topFace(q)]), [0, 1, 0]), q));

/**
 * Дорожка движения из расчёта физики. Весь бросок можно повернуть вокруг
 * вертикали (turn) и отразить (mirror), а кубик — вставить в него любой
 * гранью (skin): физика от этого не меняется. aloft — кубик начинает в воздухе.
 */
function track({ frames, count, hits }, { turn, skin, mirror = false, aloft = false }) {
  const m = mirror ? -1 : 1;
  const cos = Math.cos(turn), sin = Math.sin(turn);
  const place = (x, z) => [m * x * cos + z * sin, -m * x * sin + z * cos];
  const world = yaw(turn);

  const last = (count - 1) * FRAME;
  const [dx, dz] = place(frames[last], frames[last + 2]);
  const landing = hits.length ? hits[0].t : count / HZ;

  const path = [];
  for (let i = 0; i < count; i++) {
    const [x, y, z, qx, qy, qz, qw] = frames.subarray(i * FRAME, i * FRAME + FRAME);
    const [wx, wz] = place(x, z);
    // Остаток пути до середины экрана незаметно добираем в полёте.
    const k = aloft ? 1 : smooth(i / HZ / landing);
    path.push({ x: wx - dx * k, y, z: wz - dz * k, q: mul(mul(world, [qx, m * qy, m * qz, qw]), skin) });
  }

  // Конец — когда кубик уже не шевелится на глаз; последние кадры ставят его ровно.
  const rest = { x: 0, y: HALF, z: 0, q: settle(path[count - 1].q) };
  let end = count - 1;
  while (end > 0) {
    const p = path[end - 1];
    const same = Math.abs(p.q.reduce((sum, v, i) => sum + v * rest.q[i], 0));
    if (Math.hypot(p.x, p.y - HALF, p.z) > 0.004 || same < 0.999995) break;
    end--;
  }
  for (let i = Math.max(0, end - 8); i <= end; i++) {
    const k = smooth(1 - (end - i) / 8);
    const p = path[i];
    path[i] = { x: p.x * (1 - k), y: p.y + (HALF - p.y) * k, z: p.z * (1 - k), q: blend(p.q, rest.q, k) };
  }

  return {
    path: path.slice(0, end + 1),
    length: end / HZ,
    rest,
    value: topValue(rest.q),
    hits: hits.map((hit) => {
      const [x, z] = place(hit.x, hit.z);
      return { t: hit.t, power: hit.power, x: x - dx, z: z - dz };
    }),
  };
}

/** Где кубик в момент time (секунды от начала броска). */
export function poseAt(path, time) {
  const f = Math.max(0, time * HZ);
  const i = Math.floor(f);
  if (i >= path.length - 1) return path[path.length - 1];
  const a = path[i], b = path[i + 1], k = f - i;
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k, q: blend(a.q, b.q, k) };
}

export function createThrower() {
  const recent = [];

  /**
   * Подскок с места: из положения rest к числу wanted. away — в какую сторону
   * отпрыгнуть { x, z }, можно не указывать.
   */
  function hop(rest, wanted, away = null) {
    const lean = heading(rest.q);
    let best = null;
    for (let quarter = 0; quarter < 4; quarter++) {
      const turn = (lean + quarter * 90) * DEG;
      const skin = mul(yaw(-turn), rest.q);
      const labels = AXES.map((a) => FACES[faceAlong(rotate(back(skin), a))]);
      const cos = Math.cos(turn), sin = Math.sin(turn);
      THROWS.forEach((row, index) => {
        const [face, twist, ex, ez] = row.slice(6);
        for (const m of [1, -1]) {
          if (labels[m < 0 && face < 2 ? 1 - face : face] !== wanted) continue;
          if (Math.abs(wrap(lean + (m * twist) / 10)) > LEAN) continue;
          let score = random(0, 0.5) + (recent.includes(index) ? 10 : 0);
          if (away) {
            const x = m * ex * cos + ez * sin, z = -m * ex * sin + ez * cos;
            const far = Math.hypot(x, z) || 1;
            score += 1 - (x * away.x + z * away.z) / far + Math.max(0, 0.35 - far / 100);
          }
          if (!best || score < best.score) best = { index, turn, skin, mirror: m < 0, score };
        }
      });
    }
    recent.push(best.index);
    if (recent.length > MEMORY) recent.shift();

    const [vx, vy, vz, wx, wy, wz] = THROWS[best.index].map((n) => n / 1000);
    return track(simulate({ v: [vx, vy, vz], w: [wx, wy, wz] }), best);
  }

  /** Первое появление: кубик падает из-за верхнего края экрана. */
  function fall(wanted) {
    let best = null;
    for (let i = 0; i < 60 && !(best && best.score < 0.2); i++) {
      const sim = simulate({
        p: [0, 5.6, 0],
        q: normalize([0, 0, 0, 0].map(() => random(-1, 1))),
        v: [random(-1.6, 1.6), -6, random(-1.6, 1.6)],
        w: [random(-10, 10), random(-6, 6), random(-10, 10)],
      });
      if (!sim.rested) continue;
      const [x, , z, ...q] = sim.frames.subarray((sim.count - 1) * FRAME);
      const score = Math.abs(sim.count / HZ - 1.3) * 2 + Math.abs(Math.hypot(x, z) - 0.8);
      if (!best || score < best.score) best = { sim, x, z, q: settle(q), score };
    }
    // Поворачиваем бросок так, чтобы кубик прилетел сверху и лёг почти ровно…
    const lean = random(-20, 20) - heading(best.q);
    const angle = (quarter) => (lean + quarter * 90) * DEG;
    const down = (quarter) => best.z * Math.cos(angle(quarter)) - best.x * Math.sin(angle(quarter));
    const quarter = [0, 1, 2, 3].reduce((a, b) => (down(b) > down(a) ? b : a));
    // …и вставляем в него кубик так, чтобы нужная грань оказалась наверху.
    const skin = between(AXES[FACES.indexOf(wanted)], AXES[topFace(best.q)]);
    return track(best.sim, { turn: angle(quarter), skin, aloft: true });
  }

  return { hop, fall };
}
