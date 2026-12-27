// Фишки, которые бегают по полю за пальцем: толкаются, подпрыгивают на ходу и не выходят за край.

const EASE = 9; // насколько быстро фишка слушается: больше — резче
const BODY = 0.33; // радиус фишки, когда она толкается, в клетках

/**
 * plane — поле, players — кто бегает, spots — откуда начинают [[x, z]…], size — ширина фишки.
 * speed(i) — клеток в секунду. Возвращает { list, step(секунд), draw() }, в list — { x, z, vx, vz, on }.
 */
export function createWalkers(scene, plane, players, spots, { size = 0.72, speed = () => 3, walls = true } = {}) {
  const { w, d } = plane;
  const list = players.map((one, i) => ({
    i, x: spots[i][0], z: spots[i][1], vx: 0, vz: 0, keys: [0, 0], on: true, phase: scene.random(0, 1), up: 0, fade: 1, grow: 1,
    man: plane.figure([{ color: one.hue, size }], one.name),
  }));

  function step(passed) {
    for (const one of list) {
      if (!one.on) continue;
      const fast = speed(one.i), [kx, kz = 0] = one.keys, far = Math.hypot(kx, kz), k = far > 1 ? 1 / far : 1;
      const ease = 1 - Math.exp(-EASE * passed);
      one.vx += (kx * k * fast - one.vx) * ease;
      one.vz += (kz * k * fast - one.vz) * ease;
      one.x += one.vx * passed;
      one.z += one.vz * passed;
    }
    // Столкнулись — расходятся в стороны.
    for (let a = 0; a < list.length; a++) {
      for (let b = a + 1; b < list.length; b++) {
        const p = list[a], q = list[b];
        if (!p.on || !q.on) continue;
        const dx = q.x - p.x, dz = q.z - p.z, far = Math.hypot(dx, dz) || 1e-3, deep = BODY * 2 * (size / 0.72) - far;
        if (deep <= 0) continue;
        const nx = dx / far, nz = dz / far, hit = (p.vx - q.vx) * nx + (p.vz - q.vz) * nz;
        p.x -= nx * deep * 0.5;
        p.z -= nz * deep * 0.5;
        q.x += nx * deep * 0.5;
        q.z += nz * deep * 0.5;
        if (hit <= 0) continue;
        p.vx -= nx * hit * 1.1;
        p.vz -= nz * hit * 1.1;
        q.vx += nx * hit * 1.1;
        q.vz += nz * hit * 1.1;
      }
    }
    if (walls) {
      for (const one of list) {
        one.x = scene.clamp(one.x, 0.3, w - 0.3);
        one.z = scene.clamp(one.z, 0.3, d - 0.3);
      }
    }
  }

  function draw(passed = 0) {
    for (const one of list) {
      const fast = Math.hypot(one.vx, one.vz);
      const rest = one.phase % 1;
      one.phase += fast > 0.4 && one.on ? fast * passed * 0.95 : rest ? Math.min(passed * 4, 1 - rest) : 0;
      const u = one.phase % 1;
      one.man.put(one.x, one.z, one.up + 0.2 * Math.sin(Math.PI * u), { turn: scene.clamp(one.vx * 0.03, -0.16, 0.16), grow: one.grow, fade: one.fade, squash: 1 + 0.08 * Math.sin(Math.PI * u) });
    }
  }

  return { list, step, draw };
}

/** Места по кругу или по сетке: чтобы никто не стоял рядом. n игроков на поле w × d, отступ от края edge. */
export function spread(n, w, d, edge = 1.2) {
  return Array.from({ length: n }, (_, i) => {
    const a = -Math.PI / 2 + ((i + 0.5) / n) * 2 * Math.PI;
    return [w / 2 + (w / 2 - edge) * Math.cos(a) * 0.92, d / 2 + (d / 2 - edge) * Math.sin(a) * 0.92];
  });
}
