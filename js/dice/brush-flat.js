// Запасная кисть: обычный 2D-холст. Для телевизоров без WebGL 2 и совсем слабых.
//
// Кубик — это силуэт со скруглёнными углами, поверх него до трёх видимых граней и
// точки. Свет считается теми же числами, что в shaders.js, только один раз на грань.

import { HALF, ROUND } from './physics.js';
import { AXES, FACES } from './throw.js';
import { SIN, COS } from './camera.js';

const CORE = HALF - ROUND;
const SPREAD = 0.232; // от середины грани до точек, как в shaders.js
const LAYERS = 10; // из стольких слоёв складывается мягкий край тени
const FACE = CORE + ROUND * 0.72; // соседние грани сходятся посередине скруглённого ребра
const BEND = 0.13; // насколько у граней срезаны углы, долей стороны
const CORNERS = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [i & 1 ? CORE : -CORE, i & 2 ? CORE : -CORE, i & 4 ? CORE : -CORE]);
const PIPS = {
  1: [[0, 0]],
  2: [[-1, -1], [1, 1]],
  3: [[-1, -1], [0, 0], [1, 1]],
  4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
  6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
};
// Какие две оси лежат в плоскости грани: те же, что в pips() из shaders.js.
const ACROSS = [[2, 1], [2, 1], [0, 2], [0, 2], [0, 1], [0, 1]];

const linear = (c) => c.map((v) => Math.pow(v, 2.2));
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);

/** Выпуклый контур вокруг точек: он и есть силуэт кубика или его тени. */
function hull(points) {
  const sorted = points.slice().sort((a, b) => a.x - b.x || a.y - b.y);
  const half = (list) => {
    const out = [];
    for (const p of list) {
      while (out.length > 1) {
        const a = out[out.length - 2], b = out[out.length - 1];
        if ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) > 0) break;
        out.pop();
      }
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return half(sorted).concat(half(sorted.reverse()));
}

export function createFlatBrush(canvas, camera, colors) {
  const pen = canvas.getContext('2d');
  const paint = { body: linear(colors.body), pip: linear(colors.pip), one: linear(colors.one), table: linear(colors.table) };
  const eye = () => [0, HALF + camera.far * SIN, camera.far * COS];

  const css = (c, a = 1) => `rgba(${c.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255)).join(',')},${a})`;
  const spot = (p) => {
    const c = camera.project(p[0], p[1], p[2]);
    return { x: c.x, y: camera.height - c.y, scale: c.scale };
  };

  /** Точка на кубике → место в мире. */
  function world(die, p) {
    const { rot, size, squash } = die;
    const wide = size / Math.sqrt(squash);
    return [
      die.x + wide * (rot[0] * p[0] + rot[3] * p[1] + rot[6] * p[2]),
      die.y + size * squash * (rot[1] * p[0] + rot[4] * p[1] + rot[7] * p[2]),
      die.z + wide * (rot[2] * p[0] + rot[5] * p[1] + rot[8] * p[2]),
    ];
  }

  function trace(points) {
    pen.beginPath();
    points.forEach((p, i) => (i ? pen.lineTo(p.x, p.y) : pen.moveTo(p.x, p.y)));
    pen.closePath();
  }

  /** Четырёхугольник с мягкими углами. */
  function traceSoft(p) {
    const between = (a, b, k) => [a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k];
    pen.beginPath();
    p.forEach((corner, i) => {
      const from = between(corner, p[(i + 3) % 4], BEND), to = between(corner, p[(i + 1) % 4], BEND);
      if (i) pen.lineTo(from[0], from[1]);
      else pen.moveTo(from[0], from[1]);
      pen.quadraticCurveTo(corner.x, corner.y, to[0], to[1]);
    });
    pen.closePath();
  }

  /** Свет на поверхности, повёрнутой в сторону n: лампа, небо и отсвет стола. */
  function lit(color, n, die) {
    const lamp = camera.lamp;
    const to = [lamp[0] - die.x, lamp[1] - die.y, lamp[2] - die.z];
    const far = Math.hypot(to[0], to[1], to[2]);
    let key = Math.min(1, Math.max(0, ((n[0] * to[0] + n[1] * to[1] + n[2] * to[2]) / far + 0.2) / 1.2));
    key *= key * (3 - 2 * key);
    const sky = 0.5 + 0.5 * n[1];
    const fill = Math.max(0, n[0] * 0.538 + n[1] * 0.244 + n[2] * 0.806);
    const light = [0, 1, 2].map((i) => [0.6, 0.585, 0.565][i] * key + [0.455, 0.43, 0.515][i] * sky
      + (paint.table[i] * 2.6 + 0.02) * (1 - sky) * 0.7 + [0.115, 0.098, 0.15][i] * fill + 0.03);
    const dull = mix([1, 1, 1], [0.4, 0.34, 0.47], die.dim);
    return color.map((v, i) => Math.pow(v * light[i] * dull[i], 1 / 2.2));
  }

  function drawShadow(die) {
    const lamp = camera.lamp;
    const fallen = CORNERS.map((c) => {
      const p = world(die, c);
      const k = lamp[1] / (lamp[1] - p[1]);
      return spot([lamp[0] + (p[0] - lamp[0]) * k, 0, lamp[2] + (p[2] - lamp[2]) * k]);
    });
    const outline = hull(fallen);
    const scale = outline.reduce((sum, p) => sum + p.scale, 0) / outline.length;
    // Мягкий край: несколько контуров разной толщины один на другом.
    const lift = Math.min(1.4, Math.max(0, die.y - HALF * die.size));
    const soft = (0.42 + lift * 1.2) * die.size * scale;
    pen.lineJoin = 'round';
    pen.strokeStyle = pen.fillStyle = css(colors.shade, 0.062 / (1 + lift * 0.4));
    trace(outline);
    for (let i = 0; i < LAYERS; i++) {
      pen.lineWidth = Math.max(0.5, soft * (i / (LAYERS - 1)));
      pen.stroke();
      pen.fill();
    }
  }

  function drawLine({ x, z, radius, width, color, power, square = 0, angle = 0 }) {
    if (power <= 0.004) return;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const points = [];
    const steps = 48, corner = square ? radius * 0.42 : radius, flat = radius - corner;
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a);
      const px = corner * c + flat * Math.sign(Math.round(c * 1e6)), pz = corner * s + flat * Math.sign(Math.round(s * 1e6));
      points.push(spot([x + px * cos + pz * sin, 0, z - px * sin + pz * cos]));
    }
    trace(points);
    const base = square ? 1 : 1.4;
    pen.strokeStyle = css(colors[color], Math.min(1, power * (square ? 1 : 0.8)));
    pen.lineWidth = Math.max(1, width * base * points[0].scale);
    pen.stroke();
  }

  function drawDie(die) {
    const { rot, size } = die;
    const from = eye();
    const sides = [];
    AXES.forEach((axis, k) => {
      const a = k >> 1, sign = k & 1 ? -1 : 1;
      const n = [rot[a * 3] * sign, rot[a * 3 + 1] * sign, rot[a * 3 + 2] * sign];
      const middle = world(die, axis.map((v) => v * HALF));
      const facing = n[0] * (from[0] - middle[0]) + n[1] * (from[1] - middle[1]) + n[2] * (from[2] - middle[2]);
      if (facing > 0) sides.push({ k, n, middle, color: lit(paint.body, n, die), facing });
    });
    if (!sides.length) return;

    const outline = hull(CORNERS.map((c) => spot(world(die, c))));
    const scale = spot([die.x, die.y, die.z]).scale * size;
    pen.lineJoin = 'round';
    // Силуэт целиком: на скруглённых рёбрах видно среднее между гранями.
    const blend = sides.reduce((sum, side) => sum.map((v, i) => v + side.color[i] / sides.length), [0, 0, 0]);
    pen.fillStyle = pen.strokeStyle = css(blend);
    pen.lineWidth = 2 * ROUND * scale;
    trace(outline);
    pen.stroke();
    pen.fill();

    sides.sort((a, b) => a.facing - b.facing);
    for (const side of sides) {
      const [u, v] = ACROSS[side.k];
      const at = (x, y, h) => {
        const p = AXES[side.k].map((c) => c * h);
        p[u] += x;
        p[v] += y;
        return spot(world(die, p));
      };
      pen.fillStyle = css(side.color);
      traceSoft([at(-FACE, -FACE, FACE), at(FACE, -FACE, FACE), at(FACE, FACE, FACE), at(-FACE, FACE, FACE)]);
      pen.fill();

      const value = FACES[side.k];
      const ink = value === 1 ? paint.one : paint.pip;
      const r = value === 1 ? 0.15 : 0.092;
      const dark = css(lit(ink, side.n, die).map((c) => c * 0.86)), light = css(lit(ink, side.n, die));
      for (const [x, y] of PIPS[value]) {
        const c = at(x * SPREAD, y * SPREAD, HALF), e = at(x * SPREAD + r, y * SPREAD, HALF), s = at(x * SPREAD, y * SPREAD + r, HALF);
        const ring = (k, dx, dy) => {
          pen.save();
          pen.transform(e.x - c.x, e.y - c.y, s.x - c.x, s.y - c.y, c.x + dx, c.y + dy);
          pen.beginPath();
          pen.arc(0, 0, k, 0, 7);
          pen.restore();
          pen.fill();
        };
        pen.fillStyle = dark; // ближний к лампе край ямки в тени
        ring(1, 0, 0);
        pen.fillStyle = light;
        ring(0.8, scale * r * 0.1, scale * r * 0.12);
      }
    }
  }

  return {
    draw({ dice, waves, marks }) {
      pen.setTransform(1, 0, 0, 1, 0, 0);
      pen.clearRect(0, 0, camera.width, camera.height);
      waves.forEach(drawLine);
      dice.forEach(drawShadow);
      marks.forEach(drawLine);
      dice
        .map((die) => ({ die, depth: camera.project(die.x, die.y, die.z).depth }))
        .filter(({ die, depth }) => depth > die.size + 0.4)
        .sort((a, b) => b.depth - a.depth)
        .forEach(({ die }) => drawDie(die));
    },
  };
}
