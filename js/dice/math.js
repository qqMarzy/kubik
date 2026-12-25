// Повороты в виде кватернионов [x, y, z, w].

export const DEG = Math.PI / 180;

export const mul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];

export const back = (q) => [-q[0], -q[1], -q[2], q[3]];

/** Поворот вокруг оси единичной длины на угол в радианах. */
export function around(axis, angle) {
  const s = Math.sin(angle / 2);
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)];
}

/** Поворот вокруг вертикали. */
export const yaw = (angle) => around([0, 1, 0], angle);

export function normalize(q) {
  const k = 1 / Math.hypot(q[0], q[1], q[2], q[3]);
  return [q[0] * k, q[1] * k, q[2] * k, q[3] * k];
}

/** Кратчайший поворот, который переводит направление a в b. */
export function between(a, b) {
  const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  if (dot < -0.9999) return Math.abs(a[1]) < 0.5 ? [0, 1, 0, 0] : [1, 0, 0, 0];
  return normalize([a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0], 1 + dot]);
}

/** Промежуточный поворот: для соседних кадров простого среднего достаточно. */
export function blend(a, b, t) {
  const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -t : t;
  const k = 1 - t;
  return normalize([a[0] * k + b[0] * s, a[1] * k + b[1] * s, a[2] * k + b[2] * s, a[3] * k + b[3] * s]);
}

export function rotate(q, v) {
  const m = matrix(q);
  return [0, 1, 2].map((i) => m[i] * v[0] + m[3 + i] * v[1] + m[6 + i] * v[2]);
}

/** Матрица 3×3 по столбцам, как её ждёт WebGL. */
export function matrix([x, y, z, w], out = new Float32Array(9)) {
  out[0] = 1 - 2 * (y * y + z * z);
  out[1] = 2 * (x * y + z * w);
  out[2] = 2 * (x * z - y * w);
  out[3] = 2 * (x * y - z * w);
  out[4] = 1 - 2 * (x * x + z * z);
  out[5] = 2 * (y * z + x * w);
  out[6] = 2 * (x * z + y * w);
  out[7] = 2 * (y * z - x * w);
  out[8] = 1 - 2 * (x * x + y * y);
  return out;
}

/** Поворот от a к b: ось и угол в радианах. */
export function turnBetween(a, b) {
  const d = mul(b, back(a));
  const sign = d[3] < 0 ? -1 : 1;
  const sin = Math.hypot(d[0], d[1], d[2]);
  if (sin < 1e-6) return { axis: [0, 1, 0], angle: 0 };
  return { axis: [d[0], d[1], d[2]].map((v) => (v * sign) / sin), angle: 2 * Math.atan2(sin, d[3] * sign) };
}

export const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
