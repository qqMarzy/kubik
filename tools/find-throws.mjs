// Подбирает броски для js/dice/throws.js.
//
//   node tools/find-throws.mjs [сколько попыток]
//
// Кубик подпрыгивает с середины экрана и должен на неё же вернуться. Настоящая
// физика так делает редко, поэтому перебираем случайные толчки и оставляем те,
// что сами заканчиваются у середины и при этом красиво выглядят. Запускать заново
// нужно только после изменений в physics.js: таблица рассчитана под эту физику.

import { writeFileSync } from 'node:fs';
import { simulate, FRAME, HZ } from '../js/dice/physics.js';

const TRIES = Number(process.argv[2] || 1_200_000);
const OUT = new URL('../js/dice/throws.js', import.meta.url);
const DEG = Math.PI / 180;

// Случайные числа с зерном: одинаковый запуск даёт одинаковую таблицу.
let seed = 2512;
function rnd() {
  seed = (seed + 0x6d2b79f5) >>> 0;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const range = (a, b) => a + (b - a) * rnd();
const milli = (v) => Math.round(v * 1000);

/** Куда смотрит мировая вертикаль в осях кубика. */
const upOf = (f) => [2 * (f[3] * f[4] + f[5] * f[6]), 1 - 2 * (f[3] ** 2 + f[5] ** 2), 2 * (f[4] * f[5] - f[3] * f[6])];
const tiltOf = (f) => Math.acos(Math.min(1, Math.max(...upOf(f).map(Math.abs)))) / DEG;

function measure({ frames, count, hits }) {
  const at = (i) => frames.subarray(i * FRAME, i * FRAME + FRAME);
  const last = at(count - 1);
  const [x, , z, a, b, c, d] = last;

  const up = upOf(last);
  const axis = [0, 1, 2].reduce((p, i) => (Math.abs(up[i]) > Math.abs(up[p]) ? i : p));
  const side = (axis + 1) % 3;
  const east = [1 - 2 * (b * b + c * c), 2 * (a * b - c * d), 2 * (a * c + b * d)][side];
  const south = [2 * (a * c - b * d), 2 * (b * c + a * d), 1 - 2 * (a * a + b * b)][side];
  const yaw = ((((Math.atan2(-south, east) / DEG + 45) % 90) + 90) % 90) - 45;

  const landing = Math.round((hits[0]?.t ?? 0) * HZ);
  const m = { offset: Math.hypot(x, z), reach: 0, wide: 0, slide: 0, turn: 0, stuck: 0, time: 0 };
  for (let i = 1; i < count; i++) {
    const p = at(i - 1), q = at(i);
    const far = Math.hypot(q[0], q[2]);
    const spin = 2 * Math.acos(Math.min(1, Math.abs(p[3] * q[3] + p[4] * q[4] + p[5] * q[5] + p[6] * q[6])));
    const shift = Math.hypot(q[0] - p[0], q[2] - p[2]);
    const tilt = tiltOf(q);
    m.reach = Math.max(m.reach, far);
    if (q[1] > 1.9) m.wide = Math.max(m.wide, far); // у камеры кубик крупный и легко вылезает за край
    if (i > landing) m.turn += spin / DEG;
    if (tilt < 4 && q[1] < 0.53) m.slide += shift; // едет по столу на грани
    if (tilt > 12 && q[1] < 0.95 && spin * HZ < 1.6) m.stuck += 1 / HZ; // задумался на ребре
    if (spin * HZ > 0.12 || shift * HZ > 0.03 || Math.abs(q[1] - p[1]) * HZ > 0.03) m.time = i / HZ;
  }
  const spot = at(landing);
  return { ...m, face: axis * 2 + (up[axis] < 0 ? 1 : 0), yaw, x: spot[0], z: spot[2] };
}

const rows = [];
for (let i = 0; i < TRIES; i++) {
  const spin = range(10, 17), tip = range(-0.75, 0.75), around = range(0, 2 * Math.PI);
  const flat = Math.sqrt(1 - tip * tip), drift = Math.sqrt(rnd()) * 1.7, course = range(0, 2 * Math.PI);
  const launch = [
    drift * Math.cos(course), range(13.6, 15.8), drift * Math.sin(course),
    spin * flat * Math.cos(around), spin * tip, spin * flat * Math.sin(around),
  ].map(milli);
  const [vx, vy, vz, wx, wy, wz] = launch.map((n) => n / 1000);
  const sim = simulate({ v: [vx, vy, vz], w: [wx, wy, wz], limit: 1.75 });
  if (!sim.rested) continue;

  const m = measure(sim);
  const good =
    m.offset < 0.22 && // остановился у середины
    m.time > 1 && m.time < 1.5 && // не тянет время
    m.reach < 1.1 && m.wide < 0.62 && // не вылетает за край телефона
    m.turn > 120 && // после падения ещё кувыркается
    m.slide < 0.1 && m.stuck < 0.13; // не скользит и не зависает на ребре
  if (good) rows.push([...launch, m.face, Math.round(m.yaw * 10), Math.round(m.x * 100), Math.round(m.z * 100)]);
}

writeFileSync(
  OUT,
  `// Отобранные броски. Файл делает tools/find-throws.mjs — руками не править.
// В строке: скорость x y z и вращение x y z (в тысячных), верхняя грань в конце
// (0–5: +x −x +y −y +z −z), поворот в конце (в десятых градуса) и место первого
// удара о стол x z (в сотых).
export const THROWS = [
${rows.map((row) => `  [${row.join(', ')}],`).join('\n')}
];
`,
);
console.log(`Найдено ${rows.length} бросков из ${TRIES}`);
