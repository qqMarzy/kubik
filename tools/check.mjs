// Быстрая проверка броска без экрана: node tools/check.mjs
//
// Таблица должна точно совпадать с физикой, каждое число 1–6 — находиться из
// любого положения кубика, а сам кубик — останавливаться ровно в середине.

import { THROWS } from '../js/dice/throws.js';
import { simulate, FRAME, HZ, HALF } from '../js/dice/physics.js';
import { createThrower, fairValue, topValue } from '../js/dice/throw.js';

const fail = (text) => {
  console.error(`✗ ${text}`);
  process.exitCode = 1;
};

// 1. Каждая строка таблицы заканчивается той гранью, что в ней записана.
let sum = 0;
THROWS.forEach((row, i) => {
  const [vx, vy, vz, wx, wy, wz] = row.map((n) => n / 1000);
  const sim = simulate({ v: [vx, vy, vz], w: [wx, wy, wz] });
  const f = sim.frames.subarray((sim.count - 1) * FRAME);
  const up = [2 * (f[3] * f[4] + f[5] * f[6]), 1 - 2 * (f[3] ** 2 + f[5] ** 2), 2 * (f[4] * f[5] - f[3] * f[6])];
  const [axis, sign] = [row[6] >> 1, row[6] & 1 ? -1 : 1];
  if (!sim.rested || up[axis] * sign < 0.999) fail(`строка ${i} заканчивается не той гранью`);
  for (const n of sim.frames) sum = (Math.imul(sum, 31) + Math.round(n * 1e6)) | 0;
});

// 2. Длинная цепочка бросков: число, остановка в середине, наклон, длительность.
const thrower = createThrower();
const seen = [0, 0, 0, 0, 0, 0, 0];
const times = [];
const taps = [null, { x: 1, z: 0 }, { x: -0.7, z: 0.7 }, { x: 0, z: -1 }];
let rest = null;
const ROLLS = 6000;
for (let i = 0; i < ROLLS; i++) {
  const wanted = fairValue();
  seen[wanted]++;
  const move = rest ? thrower.hop(rest, wanted, taps[i % taps.length]) : thrower.fall(wanted);
  const first = move.path[0], last = move.path[move.path.length - 1];
  if (move.value !== wanted || topValue(last.q) !== wanted) fail(`бросок ${i}: хотели ${wanted}, вышло ${move.value}`);
  if (Math.hypot(last.x, last.y - HALF, last.z) > 1e-6) fail(`бросок ${i} остановился не в середине`);
  if (rest) {
    const jump = 1 - Math.abs(first.q.reduce((s, v, k) => s + v * rest.q[k], 0));
    if (jump > 1e-9 || Math.hypot(first.x, first.z) > 1e-9) fail(`бросок ${i} начался рывком`);
    times.push(move.length);
  }
  rest = move.rest;
}
times.sort((a, b) => a - b);

console.log(`Таблица: ${THROWS.length} бросков, отпечаток движения ${(sum >>> 0).toString(16)}`);
console.log(`Цепочка: ${ROLLS} бросков, выпало 1–6: ${seen.slice(1).join(' ')}`);
console.log(`Длительность: ${times[0].toFixed(2)}–${times.at(-1).toFixed(2)} с, обычно ${times[times.length >> 1].toFixed(2)} с (кадров в секунду: ${HZ})`);
if (!process.exitCode) console.log('✓ всё сходится');
