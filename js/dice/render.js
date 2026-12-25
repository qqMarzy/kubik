// Рисует кубики и их тени на прозрачном холсте поверх страницы.
// Под холстом может лежать что угодно (фон, цифры, поле мини-игры):
// тень кубика ляжет на это сама.

import { HALF, ROUND } from './physics.js';
import { NEAR, TABLE_VERT, SHADOW_FRAG, GLOW_FRAG, DIE_VERT, DIE_FRAG } from './shaders.js';

const TILT = (64 * Math.PI) / 180; // наклон камеры: 90° — ровно сверху
const REACH = Math.sqrt(3) * (HALF - ROUND) + ROUND; // радиус шара вокруг кубика
const LAMP = [-0.28, 0.84, -0.3]; // где лампа, в расстояниях до камеры

const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255);
const STILL = { x: 0, y: 0, z: 0, axis: [0, 1, 0], angle: 0 };

export function createRenderer(canvas, palette) {
  const sin = Math.sin(TILT);
  const cos = Math.cos(TILT);
  const colors = Object.fromEntries(Object.entries(palette).map(([k, v]) => [k, hex(v)]));
  const screen = { ratio: 1, width: 1, height: 1, top: 1 };
  const camera = { cx: 0, cy: 0, focus: 1, unit: 1, far: 9, lamp: [0, 1, 0] };
  const near = new Float32Array(NEAR * 4);
  const nearRot = new Float32Array(NEAR * 9);
  let gl = null;
  let programs = null;
  let onRestore = null;

  function build(vert, frag) {
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
      const logs = gl.getAttachedShaders(program).map((s) => gl.getShaderInfoLog(s));
      throw new Error(`Шейдер не собрался: ${gl.getProgramInfoLog(program)}\n${logs.join('\n')}`);
    }
    const at = {};
    const total = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) || 0;
    for (let i = 0; i < total; i++) {
      const name = gl.getActiveUniform(program, i).name.replace('[0]', '');
      at[name] = gl.getUniformLocation(program, name);
    }
    return { program, at };
  }

  function start() {
    gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false });
    if (!gl) throw new Error('В этом браузере нет WebGL 2');
    programs = {
      shadow: build(TABLE_VERT, SHADOW_FRAG),
      glow: build(TABLE_VERT, GLOW_FRAG),
      die: build(DIE_VERT, DIE_FRAG),
    };
    gl.bindVertexArray(gl.createVertexArray());
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);
  }

  // Точка мира → пиксели холста (y снизу вверх) и расстояние до камеры.
  function project(x, y, z) {
    const h = y - HALF;
    const depth = camera.far - (h * sin + z * cos);
    const k = camera.focus / depth;
    return { x: camera.cx + x * k, y: camera.cy + (h * cos - z * sin) * k, depth, scale: k };
  }

  /** Размер экрана в CSS-пикселях; bleed — на сколько холст выходит за его верх и низ. */
  function resize({ width, height, bleed = 0 }) {
    const ratio = Math.min(window.devicePixelRatio || 1, 3);
    const w = Math.round(width * ratio), h = Math.round((height + bleed * 2) * ratio);
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    Object.assign(screen, { ratio, width: w, height: h, top: h - bleed * ratio });
  }

  /**
   * Куда смотрит камера, всё в CSS-пикселях: x и y — где на экране середина стола,
   * unit — ширина кубика, far — расстояние до камеры в ширинах кубика.
   */
  function aim({ x, y, unit, far }) {
    camera.cx = x * screen.ratio;
    camera.cy = screen.top - y * screen.ratio;
    camera.unit = unit * screen.ratio;
    camera.far = far;
    camera.focus = camera.unit * far;
    camera.lamp = LAMP.map((v) => v * far);
  }

  /** Точка экрана → место на столе (или на высоте h над ним). */
  function spotAt(x, y, h = 0) {
    const px = (x * screen.ratio - camera.cx) / camera.focus;
    const py = (screen.top - y * screen.ratio - camera.cy) / camera.focus;
    const dy = cos * py - sin;
    const dz = -sin * py - cos;
    const t = (h - HALF - camera.far * sin) / dy;
    return { x: px * t, z: camera.far * cos + dz * t };
  }

  /** Точка мира → место на экране и ширина кубика там, в CSS-пикселях. */
  function toScreen(x, y, z) {
    const c = project(x, y, z);
    return { x: c.x / screen.ratio, y: (screen.top - c.y) / screen.ratio, size: c.scale / screen.ratio };
  }

  /** Помещается ли весь путь кубика на экран. */
  function fits(path) {
    const slack = camera.unit * 0.1;
    for (let i = 0; i < path.length; i += 4) {
      const c = project(path[i].x, path[i].y, path[i].z);
      const r = c.scale * 0.68 - slack;
      if (c.x < r || c.x > screen.width - r || c.y > screen.top - r) return false;
    }
    return true;
  }

  function use({ program, at }) {
    gl.useProgram(program);
    gl.uniform4f(at.uView, camera.cx, camera.cy, camera.focus, camera.far);
    gl.uniform2f(at.uTilt, sin, cos);
    gl.uniform2f(at.uSize, screen.width, screen.height);
    gl.uniform3fv(at.uLamp, camera.lamp);
    return at;
  }

  function place(at, die) {
    const size = die.size ?? 1, squash = die.squash ?? 1;
    const wide = size / Math.sqrt(squash);
    gl.uniform3f(at.uGrow, wide, size * squash, wide);
    gl.uniformMatrix3fv(at.uRot, false, die.rot);
    gl.uniform3f(at.uPos, die.x, die.y, die.z);
  }

  function drawGlows(list) {
    if (!list.length) return;
    const at = use(programs.glow);
    for (const { x, z, radius, width, color, power, square = 0, angle = 0 } of list) {
      if (power <= 0.002) continue;
      const r = radius * (square ? 1.5 : 1) + width * 3;
      gl.uniform4f(at.uPatch, x - r, z - r, x + r, Math.min(z + r, camera.far * 0.6));
      gl.uniform4f(at.uLine, x, z, radius, width);
      gl.uniform3f(at.uShape, Math.cos(angle), Math.sin(angle), square);
      gl.uniform4f(at.uTint, ...colors[color], power);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }

  function drawShadows(dice) {
    const at = use(programs.shadow);
    gl.uniform3fv(at.uShade, colors.shade);
    const lamp = camera.lamp;
    for (const die of dice) {
      const size = die.size ?? 1;
      const k = die.y / (lamp[1] - die.y);
      const sx = die.x + (die.x - lamp[0]) * k, sz = die.z + (die.z - lamp[2]) * k;
      const r = 2.4 * size + die.y;
      place(at, die);
      // Только тот участок стола, куда попадает тень; за спину камеры не заглядываем.
      gl.uniform4f(
        at.uPatch,
        Math.min(die.x, sx) - r, Math.min(die.z, sz) - r,
        Math.max(die.x, sx) + r, Math.min(Math.max(die.z, sz) + r, camera.far * 0.6),
      );
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }

  function drawDice(dice) {
    const at = use(programs.die);
    gl.uniform3fv(at.uTable, colors.table);
    gl.uniform3fv(at.uBody, colors.body);
    gl.uniform3fv(at.uPip, colors.pip);
    gl.uniform3fv(at.uOne, colors.one);
    const spots = dice.map((die) => project(die.x, die.y, die.z));
    const order = dice.map((_, i) => i).sort((a, b) => spots[b].depth - spots[a].depth); // дальние раньше
    for (const i of order) {
      const die = dice[i], size = die.size ?? 1, blur = die.blur ?? STILL;
      const now = spots[i];
      const was = project(die.x - blur.x, die.y - blur.y, die.z - blur.z);
      const close = Math.min(now.depth, was.depth), ball = REACH * size;
      if (close < ball + 0.2) continue; // кубик ещё за камерой
      const r = (1.2 * ball * camera.focus) / Math.sqrt(close * close - ball * ball) + 3;

      let count = 0;
      for (let j = 0; j < dice.length && count < NEAR; j++) {
        const other = dice[j];
        if (j === i || Math.hypot(other.x - die.x, other.y - die.y, other.z - die.z) > 3) continue;
        near.set([other.x, other.y, other.z, other.size ?? 1], count * 4);
        nearRot.set(other.rot, count * 9);
        count++;
      }

      place(at, die);
      gl.uniform1i(at.uCount, count);
      gl.uniform4fv(at.uNear, near);
      gl.uniformMatrix3fv(at.uNearRot, false, nearRot);
      gl.uniform1f(at.uDim, die.dim ?? 0);
      gl.uniform3f(at.uMove, blur.x, blur.y, blur.z);
      gl.uniform4f(at.uTurn, ...blur.axis, blur.angle);
      gl.uniform4f(at.uRect, Math.min(now.x, was.x) - r, Math.min(now.y, was.y) - r, Math.max(now.x, was.x) + r, Math.max(now.y, was.y) + r);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }

  /**
   * dice — кубики { x, y, z, rot, size, squash, dim, blur }, blur — что кубик
   * сделал за время кадра { x, y, z, axis, angle };
   * waves и marks — светлые линии под тенью и поверх неё:
   * { x, z, radius, width, color, power, square, angle }.
   */
  function draw({ dice, waves = [], marks = [] }) {
    if (!gl || gl.isContextLost()) return;
    gl.viewport(0, 0, screen.width, screen.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    drawGlows(waves);
    drawShadows(dice);
    drawGlows(marks);
    drawDice(dice);
  }

  start();

  // Телефон иногда отбирает видеопамять у свёрнутой вкладки — собираем всё заново.
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => {
    start();
    onRestore?.();
  });

  return { draw, resize, aim, spotAt, toScreen, fits, onRestore: (fn) => (onRestore = fn) };
}
