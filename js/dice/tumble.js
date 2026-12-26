// Физика горсти: несколько кубиков летят разом, бьются о стол, о бортики и друг
// о друга. Формулы те же, что в physics.js, но таблицы здесь нет: каждый бросок
// считается заново, поэтому двух одинаковых не бывает.

import { HALF, ROUND, HZ, FRAME } from './physics.js';

const CORE = HALF - ROUND;
const SUB = 5;
const DT = 1 / (HZ * SUB);
const GRAVITY = 42;
const BOUNCE = 0.36; // упругость удара о стол
const KNOCK = 0.32; // и кубика о кубик
const SOFT = 1.1; // удары слабее этого не отскакивают
const GRIP = 0.42; // трение о стол
const RUB = 0.18; // трение между кубиками
const ROLL = 2.4; // потери на качение
const INV_I = 1 / 0.158;
const PASSES = 8;
const NEAR = 0.0008;
const TOUCH = 2 * (Math.sqrt(3) * CORE + ROUND); // дальше кубики точно не касаются
const TAKEOFF = 0.32; // столько кубики разлетаются, прежде чем могут столкнуться

// Точки, которыми кубик может задеть соседа: углы и по две на каждом ребре.
const POINTS = [];
for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) POINTS.push([x, y, z]);
for (let axis = 0; axis < 3; axis++) {
  for (const a of [-1, 1]) for (const b of [-1, 1]) for (const c of [-1 / 3, 1 / 3]) {
    const p = [a, b];
    p.splice(axis, 0, c);
    POINTS.push(p);
  }
}
const N = POINTS.length;
const SPOTS = new Float64Array([].concat(...POINTS).map((v) => v * CORE));

const ROOM = 160; // столько касаний между кубиками и с бортиками помещается за шаг

/**
 * dice — [{ p, q, v, w }], room — бортики { x0, x1, z0, z1 }.
 * Считает по шагам: advance() — ещё одно деление времени, true — всё улеглось. Потом
 * result() — позы всех кубиков по HZ в секунду, удары о стол (hits), друг о друга и о
 * бортики (clacks) и время, когда каждый кубик впервые чего-то коснулся после взлёта.
 */
export function createTumble(dice, room, limit = 3) {
  const n = dice.length;
  const pos = new Float64Array(n * 3), vel = new Float64Array(n * 3), spin = new Float64Array(n * 3);
  const turn = new Float64Array(n * 4), rot = new Float64Array(n * 9);
  const spots = new Float64Array(n * N * 3);
  dice.forEach((d, i) => {
    pos.set(d.p, i * 3);
    vel.set(d.v, i * 3);
    spin.set(d.w, i * 3);
    turn.set(d.q, i * 4);
  });

  const maxFrames = Math.ceil(limit * HZ);
  const frames = new Float32Array((maxFrames + 1) * n * FRAME);
  let count = 0;
  const record = () => {
    for (let i = 0; i < n; i++) {
      const at = (count * n + i) * FRAME;
      for (let k = 0; k < 3; k++) frames[at + k] = pos[i * 3 + k];
      for (let k = 0; k < 4; k++) frames[at + 3 + k] = turn[i * 4 + k];
    }
    count++;
  };
  record();

  // Касания со столом: до восьми углов у каждого кубика.
  const fx = new Float64Array(n * 8), fy = new Float64Array(n * 8), fz = new Float64Array(n * 8);
  const fGoal = new Float64Array(n * 8), fn = new Float64Array(n * 8), ftx = new Float64Array(n * 8), ftz = new Float64Array(n * 8);
  const floor = new Int32Array(n);

  // Остальные касания: кубик a, кубик b (−1 — бортик), плечи, нормаль от b к a.
  const ca = new Int32Array(ROOM), cb = new Int32Array(ROOM);
  const arm = new Float64Array(ROOM * 6), nor = new Float64Array(ROOM * 3), depth = new Float64Array(ROOM);
  const cGoal = new Float64Array(ROOM), cMass = new Float64Array(ROOM), cSlip = new Float64Array(ROOM);
  const cn = new Float64Array(ROOM), ct = new Float64Array(ROOM * 3);

  const first = new Float64Array(n).fill(Infinity);
  const hits = [];
  const lastHit = new Float64Array(n).fill(-1);
  const clacks = [];
  const lastClack = {}; // последний удар каждой пары: долгое касание — это один удар
  let step = 0, calm = 0, rested = false;

  function advance() {
    const time = ++step * DT;

    for (let i = 0; i < n; i++) {
      vel[i * 3 + 1] -= GRAVITY * DT;
      const qx = turn[i * 4], qy = turn[i * 4 + 1], qz = turn[i * 4 + 2], qw = turn[i * 4 + 3];
      const r = i * 9;
      rot[r] = 1 - 2 * (qy * qy + qz * qz); rot[r + 1] = 2 * (qx * qy - qz * qw); rot[r + 2] = 2 * (qx * qz + qy * qw);
      rot[r + 3] = 2 * (qx * qy + qz * qw); rot[r + 4] = 1 - 2 * (qx * qx + qz * qz); rot[r + 5] = 2 * (qy * qz - qx * qw);
      rot[r + 6] = 2 * (qx * qz - qy * qw); rot[r + 7] = 2 * (qy * qz + qx * qw); rot[r + 8] = 1 - 2 * (qx * qx + qy * qy);

      // Углы у стола.
      let k = 0;
      const vy = vel[i * 3 + 1], wx = spin[i * 3], wz = spin[i * 3 + 2];
      for (let c = 0; c < 8; c++) {
        const lx = SPOTS[c * 3], ly = SPOTS[c * 3 + 1], lz = SPOTS[c * 3 + 2];
        const ry = rot[r + 3] * lx + rot[r + 4] * ly + rot[r + 5] * lz;
        const rx = rot[r] * lx + rot[r + 1] * ly + rot[r + 2] * lz;
        const rz = rot[r + 6] * lx + rot[r + 7] * ly + rot[r + 8] * lz;
        const at = (i * N + c) * 3;
        spots[at] = rx; spots[at + 1] = ry; spots[at + 2] = rz;
        const gap = pos[i * 3 + 1] + ry - ROUND;
        if (gap > NEAR) continue;
        const down = vy + wz * rx - wx * rz;
        const f = i * 8 + k++;
        fx[f] = rx; fy[f] = ry - ROUND; fz[f] = rz;
        fGoal[f] = down < -SOFT ? -BOUNCE * down : gap > 0 ? -gap / DT : 0;
        fn[f] = 0; ftx[f] = 0; ftz[f] = 0;
      }
      floor[i] = k;
    }

    let m = 0;
    const touch = (a, b, ax, ay, az, bx, by, bz, nx, ny, nz, deep) => {
      if (m === ROOM) return;
      ca[m] = a; cb[m] = b;
      arm[m * 6] = ax; arm[m * 6 + 1] = ay; arm[m * 6 + 2] = az;
      arm[m * 6 + 3] = bx; arm[m * 6 + 4] = by; arm[m * 6 + 5] = bz;
      nor[m * 3] = nx; nor[m * 3 + 1] = ny; nor[m * 3 + 2] = nz;
      depth[m] = deep;
      const px = ay * nz - az * ny, py = az * nx - ax * nz, pz = ax * ny - ay * nx;
      let k = 1 + INV_I * (px * px + py * py + pz * pz);
      let s = 1 + INV_I * (ax * ax + ay * ay + az * az) * 0.8;
      const A = a * 3;
      let ux = vel[A] + spin[A + 1] * az - spin[A + 2] * ay;
      let uy = vel[A + 1] + spin[A + 2] * ax - spin[A] * az;
      let uz = vel[A + 2] + spin[A] * ay - spin[A + 1] * ax;
      if (b >= 0) {
        const qx = by * nz - bz * ny, qy = bz * nx - bx * nz, qz = bx * ny - by * nx;
        k += 1 + INV_I * (qx * qx + qy * qy + qz * qz);
        s += 1 + INV_I * (bx * bx + by * by + bz * bz) * 0.8;
        const B = b * 3;
        ux -= vel[B] + spin[B + 1] * bz - spin[B + 2] * by;
        uy -= vel[B + 1] + spin[B + 2] * bx - spin[B] * bz;
        uz -= vel[B + 2] + spin[B] * by - spin[B + 1] * bx;
      }
      const un = ux * nx + uy * ny + uz * nz;
      cGoal[m] = un < -SOFT ? -KNOCK * un : 0;
      cMass[m] = k; cSlip[m] = s;
      cn[m] = 0; ct[m * 3] = 0; ct[m * 3 + 1] = 0; ct[m * 3 + 2] = 0;
      m++;
    };

    // Бортики.
    for (let i = 0; i < n; i++) {
      const x = pos[i * 3], z = pos[i * 3 + 2];
      const wide = 0.76;
      if (x - wide > room.x0 && x + wide < room.x1 && z - wide > room.z0 && z + wide < room.z1) continue;
      for (let c = 0; c < 8; c++) {
        const at = (i * N + c) * 3;
        const rx = spots[at], ry = spots[at + 1], rz = spots[at + 2];
        if (x + rx - ROUND < room.x0) touch(i, -1, rx - ROUND, ry, rz, 0, 0, 0, 1, 0, 0, room.x0 - (x + rx - ROUND));
        if (x + rx + ROUND > room.x1) touch(i, -1, rx + ROUND, ry, rz, 0, 0, 0, -1, 0, 0, x + rx + ROUND - room.x1);
        if (z + rz - ROUND < room.z0) touch(i, -1, rx, ry, rz - ROUND, 0, 0, 0, 0, 0, 1, room.z0 - (z + rz - ROUND));
        if (z + rz + ROUND > room.z1) touch(i, -1, rx, ry, rz + ROUND, 0, 0, 0, 0, 0, -1, z + rz + ROUND - room.z1);
      }
    }

    // Кубик о кубик: точки одного против поверхности другого, и наоборот.
    for (let i = 0; i < n && time > TAKEOFF; i++) {
      for (let j = i + 1; j < n; j++) {
        const dx = pos[i * 3] - pos[j * 3], dy = pos[i * 3 + 1] - pos[j * 3 + 1], dz = pos[i * 3 + 2] - pos[j * 3 + 2];
        if (dx * dx + dy * dy + dz * dz > TOUCH * TOUCH) continue;
        for (let side = 0; side < 2; side++) {
          const a = side ? j : i, b = side ? i : j;
          const sx = side ? -dx : dx, sy = side ? -dy : dy, sz = side ? -dz : dz;
          const R = b * 9, r = a * 9;
          for (let c = 0; c < N; c++) {
            const at = (a * N + c) * 3;
            if (c >= 8) {
              const lx = SPOTS[c * 3], ly = SPOTS[c * 3 + 1], lz = SPOTS[c * 3 + 2];
              spots[at] = rot[r] * lx + rot[r + 1] * ly + rot[r + 2] * lz;
              spots[at + 1] = rot[r + 3] * lx + rot[r + 4] * ly + rot[r + 5] * lz;
              spots[at + 2] = rot[r + 6] * lx + rot[r + 7] * ly + rot[r + 8] * lz;
            }
            const gx = sx + spots[at], gy = sy + spots[at + 1], gz = sz + spots[at + 2];
            const lx = rot[R] * gx + rot[R + 3] * gy + rot[R + 6] * gz;
            const ly = rot[R + 1] * gx + rot[R + 4] * gy + rot[R + 7] * gz;
            const lz = rot[R + 2] * gx + rot[R + 5] * gy + rot[R + 8] * gz;
            const ox = Math.abs(lx) - CORE, oy = Math.abs(ly) - CORE, oz = Math.abs(lz) - CORE;
            if (ox > 2 * ROUND || oy > 2 * ROUND || oz > 2 * ROUND) continue;
            let mx = ox > 0 ? ox : 0, my = oy > 0 ? oy : 0, mz = oz > 0 ? oz : 0;
            let len = Math.sqrt(mx * mx + my * my + mz * mz);
            if (len >= 2 * ROUND) continue;
            if (len < 1e-6) {
              if (ox > oy && ox > oz) { mx = 1; len = ox; } else if (oy > oz) { my = 1; len = oy; } else { mz = 1; len = oz; }
            } else {
              mx /= len; my /= len; mz /= len;
            }
            if (lx < 0) mx = -mx;
            if (ly < 0) my = -my;
            if (lz < 0) mz = -mz;
            const nx = rot[R] * mx + rot[R + 1] * my + rot[R + 2] * mz;
            const ny = rot[R + 3] * mx + rot[R + 4] * my + rot[R + 5] * mz;
            const nz = rot[R + 6] * mx + rot[R + 7] * my + rot[R + 8] * mz;
            const ax = spots[at] - nx * ROUND, ay = spots[at + 1] - ny * ROUND, az = spots[at + 2] - nz * ROUND;
            touch(a, b, ax, ay, az, ax + sx, ay + sy, az + sz, nx, ny, nz, 2 * ROUND - len);
          }
        }
      }
    }

    // Импульсы.
    for (let pass = 0; pass < PASSES; pass++) {
      for (let i = 0; i < n; i++) {
        const A = i * 3;
        for (let k = 0; k < floor[i]; k++) {
          const f = i * 8 + (pass & 1 ? floor[i] - 1 - k : k);
          const rx = fx[f], ry = fy[f], rz = fz[f];
          const un = vel[A + 1] + spin[A + 2] * rx - spin[A] * rz;
          let add = (fGoal[f] - un) / (1 + INV_I * (rx * rx + rz * rz));
          const before = fn[f];
          fn[f] = before + add > 0 ? before + add : 0;
          add = fn[f] - before;
          vel[A + 1] += add;
          spin[A] -= INV_I * rz * add;
          spin[A + 2] += INV_I * rx * add;

          const ux = vel[A] + spin[A + 1] * rz - spin[A + 2] * ry;
          const uz = vel[A + 2] + spin[A] * ry - spin[A + 1] * rx;
          let tx = ftx[f] - ux / (1 + INV_I * (ry * ry + rz * rz));
          let tz = ftz[f] - uz / (1 + INV_I * (rx * rx + ry * ry));
          const cap = GRIP * fn[f], len = Math.sqrt(tx * tx + tz * tz);
          if (len > cap) {
            const s = len > 0 ? cap / len : 0;
            tx *= s; tz *= s;
          }
          const dx = tx - ftx[f], dz = tz - ftz[f];
          ftx[f] = tx; ftz[f] = tz;
          vel[A] += dx; vel[A + 2] += dz;
          spin[A] += INV_I * ry * dz;
          spin[A + 1] += INV_I * (rz * dx - rx * dz);
          spin[A + 2] -= INV_I * ry * dx;
        }
      }
      for (let c = 0; c < m; c++) {
        const A = ca[c] * 3, B = cb[c] * 3, solid = cb[c] < 0;
        const ax = arm[c * 6], ay = arm[c * 6 + 1], az = arm[c * 6 + 2];
        const bx = arm[c * 6 + 3], by = arm[c * 6 + 4], bz = arm[c * 6 + 5];
        const nx = nor[c * 3], ny = nor[c * 3 + 1], nz = nor[c * 3 + 2];
        const push = (jx, jy, jz) => {
          vel[A] += jx; vel[A + 1] += jy; vel[A + 2] += jz;
          spin[A] += INV_I * (ay * jz - az * jy);
          spin[A + 1] += INV_I * (az * jx - ax * jz);
          spin[A + 2] += INV_I * (ax * jy - ay * jx);
          if (solid) return;
          vel[B] -= jx; vel[B + 1] -= jy; vel[B + 2] -= jz;
          spin[B] -= INV_I * (by * jz - bz * jy);
          spin[B + 1] -= INV_I * (bz * jx - bx * jz);
          spin[B + 2] -= INV_I * (bx * jy - by * jx);
        };
        for (let part = 0; part < 2; part++) {
          let ux = vel[A] + spin[A + 1] * az - spin[A + 2] * ay;
          let uy = vel[A + 1] + spin[A + 2] * ax - spin[A] * az;
          let uz = vel[A + 2] + spin[A] * ay - spin[A + 1] * ax;
          if (!solid) {
            ux -= vel[B] + spin[B + 1] * bz - spin[B + 2] * by;
            uy -= vel[B + 1] + spin[B + 2] * bx - spin[B] * bz;
            uz -= vel[B + 2] + spin[B] * by - spin[B + 1] * bx;
          }
          const un = ux * nx + uy * ny + uz * nz;
          if (part === 0) {
            const before = cn[c], next = before + (cGoal[c] - un) / cMass[c];
            cn[c] = next > 0 ? next : 0;
            const add = cn[c] - before;
            push(nx * add, ny * add, nz * add);
          } else {
            let tx = ct[c * 3] - (ux - nx * un) / cSlip[c];
            let ty = ct[c * 3 + 1] - (uy - ny * un) / cSlip[c];
            let tz = ct[c * 3 + 2] - (uz - nz * un) / cSlip[c];
            const cap = RUB * cn[c], len = Math.sqrt(tx * tx + ty * ty + tz * tz);
            if (len > cap) {
              const s = len > 0 ? cap / len : 0;
              tx *= s; ty *= s; tz *= s;
            }
            push(tx - ct[c * 3], ty - ct[c * 3 + 1], tz - ct[c * 3 + 2]);
            ct[c * 3] = tx; ct[c * 3 + 1] = ty; ct[c * 3 + 2] = tz;
          }
        }
      }
    }

    // Кто чего коснулся: удары и конец свободного полёта.
    for (let i = 0; i < n; i++) {
      let power = 0;
      for (let k = 0; k < floor[i]; k++) power += fn[i * 8 + k];
      if (power > 0.05 && time > 0.05 && first[i] === Infinity) first[i] = time;
      if (power > 1.2) {
        if (time - lastHit[i] > 0.05) hits.push({ t: time, i, power, x: pos[i * 3], z: pos[i * 3 + 2] });
        lastHit[i] = time;
      }
      if (floor[i]) for (let k = 0; k < 3; k++) spin[i * 3 + k] *= 1 - ROLL * DT;
    }
    for (let c = 0; c < m; c++) {
      if (cn[c] <= 0.02) continue;
      if (first[ca[c]] === Infinity) first[ca[c]] = time;
      if (cb[c] >= 0 && first[cb[c]] === Infinity) first[cb[c]] = time;
      if (cn[c] < 0.7) continue;
      const pair = cb[c] < 0 ? ca[c] : (Math.min(ca[c], cb[c]) + 1) * n + Math.max(ca[c], cb[c]);
      const last = lastClack[pair];
      if (last && last.t === time) last.power += cn[c];
      else if (!last || time - last.end > 0.04) {
        clacks.push((lastClack[pair] = { t: time, end: time, power: cn[c], x: pos[ca[c] * 3], z: pos[ca[c] * 3 + 2], solid: cb[c] < 0 }));
      } else last.end = time;
    }

    // Сдвиг и поворот.
    let energy = 0, still = true;
    for (let i = 0; i < n; i++) {
      const A = i * 3, Q = i * 4;
      for (let k = 0; k < 3; k++) pos[A + k] += vel[A + k] * DT;
      const wx = spin[A], wy = spin[A + 1], wz = spin[A + 2], h = 0.5 * DT;
      const x = turn[Q], y = turn[Q + 1], z = turn[Q + 2], w = turn[Q + 3];
      let a = x + h * (wx * w + wy * z - wz * y), b = y + h * (wy * w + wz * x - wx * z);
      let c = z + h * (wz * w + wx * y - wy * x), d = w - h * (wx * x + wy * y + wz * z);
      const inv = 1 / Math.sqrt(a * a + b * b + c * c + d * d);
      a *= inv; b *= inv; c *= inv; d *= inv;
      turn[Q] = a; turn[Q + 1] = b; turn[Q + 2] = c; turn[Q + 3] = d;
      if (floor[i]) {
        const low = pos[A + 1] - ROUND - CORE * (Math.abs(2 * (a * b + c * d)) + Math.abs(1 - 2 * (a * a + c * c)) + Math.abs(2 * (b * c - a * d)));
        if (low < 0) pos[A + 1] -= low * 0.5;
      }
      const e = vel[A] ** 2 + vel[A + 1] ** 2 + vel[A + 2] ** 2 + 0.16 * (wx * wx + wy * wy + wz * wz);
      energy = Math.max(energy, e);
      if (floor[i] === 0) still = false;
    }
    // Если кубики чуть вошли друг в друга, разводим их.
    for (let c = 0; c < m; c++) {
      const deep = depth[c] - 0.003;
      if (deep <= 0) continue;
      const s = Math.min(deep, 0.05) * (cb[c] < 0 ? 0.3 : 0.12);
      for (let k = 0; k < 3; k++) {
        pos[ca[c] * 3 + k] += nor[c * 3 + k] * s;
        if (cb[c] >= 0) pos[cb[c] * 3 + k] -= nor[c * 3 + k] * s;
      }
    }

    if (step % SUB === 0) record();
    calm = still && energy < 0.0025 ? calm + 1 : 0;
    rested = calm > 24 && step % SUB === 0;
    return rested || count > maxFrames;
  }

  return { advance, result: () => ({ frames: frames.subarray(0, count * n * FRAME), count, n, first, hits, clacks, rested }) };
}
