// Физика броска: один скруглённый кубик на ровном столе.
//
// Единица длины — ребро кубика, ось Y смотрит вверх, стол — плоскость y = 0.
// Бросок считается целиком заранее (около миллисекунды) и потом проигрывается,
// поэтому движение не зависит от частоты кадров телефона.
//
// Внутри шага только + − × ÷ и sqrt: такой расчёт совпадает до бита в любом
// браузере. На этом держится таблица throws.js — для каждого броска из неё
// заранее известно, какая грань окажется сверху.

export const HALF = 0.5; // половина ребра
export const ROUND = 0.15; // радиус скругления рёбер
export const HZ = 120; // столько поз в секунду записывается для показа

const CORE = HALF - ROUND; // центры угловых сфер: самая нижняя точка кубика всегда на одной из них
const SUB = 8;
const DT = 1 / (HZ * SUB);
const GRAVITY = 42;
const BOUNCE = 0.42; // упругость удара о стол
const SOFT = 1.1; // удары слабее этого не отскакивают
const GRIP = 0.42; // трение о стол
const ROLL = 2.2; // потери на качение
const INV_I = 1 / 0.158; // куб массы 1; скругление чуть уменьшает момент инерции
const PASSES = 12;
const NEAR = 0.0006;

const SX = [-1, 1, -1, 1, -1, 1, -1, 1];
const SY = [-1, -1, 1, 1, -1, -1, 1, 1];
const SZ = [-1, -1, -1, -1, 1, 1, 1, 1];

export const FRAME = 7; // x y z  qx qy qz qw

/**
 * Считает бросок от начального толчка до полной остановки.
 * v — скорость, w — вращение (рад/с), p и q — где и как кубик стоит в начале.
 * Возвращает позы по HZ в секунду и список ударов о стол.
 */
export function simulate({ v, w, p = [0, HALF, 0], q = [0, 0, 0, 1], limit = 4 }) {
  let [vx, vy, vz] = v;
  let [wx, wy, wz] = w;
  let [px, py, pz] = p;
  let [qx, qy, qz, qw] = q;

  const maxFrames = Math.ceil(limit * HZ);
  const frames = new Float32Array((maxFrames + 1) * FRAME);
  const hits = [];
  let count = 0;
  const record = () => {
    frames.set([px, py, pz, qx, qy, qz, qw], count * FRAME);
    count++;
  };
  record();

  const ax = new Float64Array(8);
  const ay = new Float64Array(8);
  const az = new Float64Array(8);
  const goal = new Float64Array(8);
  const jn = new Float64Array(8);
  const jx = new Float64Array(8);
  const jz = new Float64Array(8);

  let calm = 0;
  let rested = false;
  for (let step = 1; count <= maxFrames; step++) {
    vy -= GRAVITY * DT;

    // Матрица поворота из кватерниона.
    const xx = qx * qx, yy = qy * qy, zz = qz * qz;
    const xy = qx * qy, xz = qx * qz, yz = qy * qz;
    const xw = qx * qw, yw = qy * qw, zw = qz * qw;
    const m00 = 1 - 2 * (yy + zz), m01 = 2 * (xy - zw), m02 = 2 * (xz + yw);
    const m10 = 2 * (xy + zw), m11 = 1 - 2 * (xx + zz), m12 = 2 * (yz - xw);
    const m20 = 2 * (xz - yw), m21 = 2 * (yz + xw), m22 = 1 - 2 * (xx + yy);

    // Какие углы касаются стола.
    let n = 0;
    for (let i = 0; i < 8; i++) {
      const lx = CORE * SX[i], ly = CORE * SY[i], lz = CORE * SZ[i];
      const ry = m10 * lx + m11 * ly + m12 * lz - ROUND;
      const gap = py + ry;
      if (gap > NEAR) continue;
      const rx = m00 * lx + m01 * ly + m02 * lz;
      const rz = m20 * lx + m21 * ly + m22 * lz;
      const down = vy + wz * rx - wx * rz;
      ax[n] = rx; ay[n] = ry; az[n] = rz;
      goal[n] = down < -SOFT ? -BOUNCE * down : gap > 0 ? -gap / DT : 0;
      jn[n] = 0; jx[n] = 0; jz[n] = 0;
      n++;
    }

    // Импульсы: стол не пускает вниз и тормозит вбок.
    if (n > 0) {
      for (let pass = 0; pass < PASSES; pass++) {
        for (let k = 0; k < n; k++) {
          const i = pass & 1 ? n - 1 - k : k;
          const rx = ax[i], ry = ay[i], rz = az[i];

          const un = vy + wz * rx - wx * rz;
          let add = (goal[i] - un) / (1 + INV_I * (rx * rx + rz * rz));
          const before = jn[i];
          jn[i] = before + add > 0 ? before + add : 0;
          add = jn[i] - before;
          vy += add;
          wx -= INV_I * rz * add;
          wz += INV_I * rx * add;

          const ux = vx + wy * rz - wz * ry;
          const uz = vz + wx * ry - wy * rx;
          let tx = jx[i] - ux / (1 + INV_I * (ry * ry + rz * rz));
          let tz = jz[i] - uz / (1 + INV_I * (rx * rx + ry * ry));
          const cap = GRIP * jn[i];
          const len = Math.sqrt(tx * tx + tz * tz);
          if (len > cap) {
            const s = len > 0 ? cap / len : 0;
            tx *= s;
            tz *= s;
          }
          const dx = tx - jx[i], dz = tz - jz[i];
          jx[i] = tx;
          jz[i] = tz;
          vx += dx;
          vz += dz;
          wx += INV_I * ry * dz;
          wy += INV_I * (rz * dx - rx * dz);
          wz -= INV_I * ry * dx;
        }
      }
      const keep = 1 - ROLL * DT;
      wx *= keep; wy *= keep; wz *= keep;

      let power = 0, hx = 0, hz = 0;
      for (let i = 0; i < n; i++) {
        power += jn[i];
        hx += jn[i] * ax[i];
        hz += jn[i] * az[i];
      }
      if (power > 0.9) {
        const t = step * DT;
        const last = hits[hits.length - 1];
        if (last && t - last.t < 0.045) {
          last.power += power;
        } else {
          hits.push({ t, power, x: px + hx / power, z: pz + hz / power });
        }
      }
    }

    // Сдвиг и поворот.
    px += vx * DT;
    py += vy * DT;
    pz += vz * DT;
    const h = 0.5 * DT;
    const ox = qx, oy = qy, oz = qz, ow = qw;
    qx += h * (wx * ow + wy * oz - wz * oy);
    qy += h * (wy * ow + wz * ox - wx * oz);
    qz += h * (wz * ow + wx * oy - wy * ox);
    qw -= h * (wx * ox + wy * oy + wz * oz);
    const inv = 1 / Math.sqrt(qx * qx + qy * qy + qz * qz + qw * qw);
    qx *= inv; qy *= inv; qz *= inv; qw *= inv;

    // Если кубик чуть утонул в столе, поднимаем его обратно.
    if (n > 0) {
      const a = 2 * (qx * qy + qz * qw), b = 1 - 2 * (qx * qx + qz * qz), c = 2 * (qy * qz - qx * qw);
      const low = py - ROUND - CORE * ((a < 0 ? -a : a) + (b < 0 ? -b : b) + (c < 0 ? -c : c));
      if (low < 0) py -= low * 0.5;
    }

    if (step % SUB === 0) record();

    const energy = vx * vx + vy * vy + vz * vz + 0.16 * (wx * wx + wy * wy + wz * wz);
    calm = n >= 3 && energy < 0.0016 ? calm + 1 : 0;
    if (calm > 24 && step % SUB === 0) {
      rested = true;
      break;
    }
  }

  return { frames: frames.subarray(0, count * FRAME), count, hits, rested };
}
