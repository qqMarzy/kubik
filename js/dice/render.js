// Рисует кубик и его тень на прозрачном холсте поверх страницы.
// Под холстом может лежать что угодно (фон, цифры, поле мини-игры):
// тень кубика ляжет на это сама.

import { HALF, ROUND } from './physics.js';
import { LAMP, TABLE_VERT, TABLE_FRAG, DIE_VERT, DIE_FRAG } from './shaders.js';

const TILT = (64 * Math.PI) / 180; // наклон камеры: 90° — ровно сверху
const DISTANCE = 9; // до кубика, в рёбрах кубика
const REACH = Math.sqrt(3) * (HALF - ROUND) + ROUND; // радиус шара вокруг кубика

const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255);

export function createRenderer(canvas, colors) {
  const sin = Math.sin(TILT);
  const cos = Math.cos(TILT);
  const view = { width: 1, height: 1, top: 1, cx: 0, cy: 0, focus: 1, unit: 1, ratio: 1 };
  let gl = null;
  let table = null;
  let die = null;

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
    table = build(TABLE_VERT, TABLE_FRAG);
    die = build(DIE_VERT, DIE_FRAG);
    gl.bindVertexArray(gl.createVertexArray());
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);
  }

  // Точка мира → пиксели холста (y снизу вверх) и расстояние до камеры.
  function project(x, y, z) {
    const h = y - HALF;
    const depth = DISTANCE - (h * sin + z * cos);
    const k = view.focus / depth;
    return { x: view.cx + x * k, y: view.cy + (h * cos - z * sin) * k, depth, scale: k };
  }

  /**
   * Всё в CSS-пикселях: width × height — экран, x и y — середина стола на нём,
   * unit — ширина кубика, bleed — на сколько холст выходит за верх и низ экрана.
   */
  function resize({ width, height, unit, bleed = 0, x = width / 2, y = height / 2 }) {
    const ratio = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round((height + bleed * 2) * ratio);
    view.ratio = ratio;
    view.width = canvas.width;
    view.height = canvas.height;
    view.top = canvas.height - bleed * ratio;
    view.cx = x * ratio;
    view.cy = view.top - y * ratio;
    view.unit = unit * ratio;
    view.focus = view.unit * DISTANCE;
  }

  /** Точка экрана → место на столе. */
  function spotAt(x, y) {
    const px = (x * view.ratio - view.cx) / view.focus;
    const py = (view.top - y * view.ratio - view.cy) / view.focus;
    const dy = cos * py - sin;
    const dz = -sin * py - cos;
    const t = -(HALF + DISTANCE * sin) / dy;
    return { x: px * t, z: DISTANCE * cos + dz * t };
  }

  /** Помещается ли весь путь кубика на экран. */
  function fits(path) {
    const slack = view.unit * 0.1;
    for (let i = 0; i < path.length; i += 4) {
      const c = project(path[i].x, path[i].y, path[i].z);
      const r = c.scale * 0.68 - slack;
      if (c.x < r || c.x > view.width - r || c.y > view.top - r) return false;
    }
    return true;
  }

  function use(p, pose, squash) {
    gl.useProgram(p.program);
    gl.uniform4f(p.at.uView, view.cx, view.cy, view.focus, DISTANCE);
    gl.uniform2f(p.at.uTilt, sin, cos);
    gl.uniform2f(p.at.uSize, view.width, view.height);
    gl.uniform2f(p.at.uSquash, squash, 1 / Math.sqrt(squash));
    gl.uniformMatrix3fv(p.at.uRot, false, pose.rot);
    gl.uniform3f(p.at.uPos, pose.x, pose.y, pose.z);
  }

  /**
   * pose — где кубик: { x, y, z, rot };
   * blur — что он сделал за время кадра: { x, y, z, axis, angle };
   * squash — сжатие по высоте (1 — нет); waves — до трёх волн { x, z, radius, power }.
   */
  function draw(pose, blur, squash = 1, waves = []) {
    if (!gl || gl.isContextLost()) return;
    gl.viewport(0, 0, view.width, view.height);
    gl.clear(gl.COLOR_BUFFER_BIT);

    // Стол: только тот участок, куда попадает тень или волна.
    const k = pose.y / (LAMP[1] - pose.y);
    const shadowX = pose.x + (pose.x - LAMP[0]) * k;
    const shadowZ = pose.z + (pose.z - LAMP[2]) * k;
    const near = 2.9 + pose.y * 0.6;
    let x0 = Math.min(pose.x, shadowX) - near, x1 = Math.max(pose.x, shadowX) + near;
    let z0 = Math.min(pose.z, shadowZ) - near, z1 = Math.max(pose.z, shadowZ) + near;
    const list = new Float32Array(12);
    waves.slice(0, 3).forEach((wave, i) => {
      list.set([wave.x, wave.z, wave.radius, wave.power], i * 4);
      if (wave.power <= 0) return;
      const r = wave.radius * 1.3 + 0.3;
      x0 = Math.min(x0, wave.x - r); x1 = Math.max(x1, wave.x + r);
      z0 = Math.min(z0, wave.z - r); z1 = Math.max(z1, wave.z + r);
    });
    z1 = Math.min(z1, 6); // за спину камеры не заглядываем
    use(table, pose, squash);
    gl.uniform4f(table.at.uPatch, x0, z0, x1, z1);
    gl.uniform4fv(table.at.uWave, list);
    gl.uniform3fv(table.at.uWaveColor, colors.wave);
    gl.uniform3fv(table.at.uShade, colors.shade);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // Кубик: прямоугольник на экране, куда он попадает за время кадра.
    const now = project(pose.x, pose.y, pose.z);
    const was = project(pose.x - blur.x, pose.y - blur.y, pose.z - blur.z);
    const close = Math.min(now.depth, was.depth);
    if (close < REACH + 0.2) return; // кубик ещё за камерой
    const r = (1.2 * REACH * view.focus) / Math.sqrt(close * close - REACH * REACH) + 3;
    use(die, pose, squash);
    gl.uniform3f(die.at.uMove, blur.x, blur.y, blur.z);
    gl.uniform4f(die.at.uTurn, ...blur.axis, blur.angle);
    gl.uniform4f(die.at.uRect, Math.min(now.x, was.x) - r, Math.min(now.y, was.y) - r, Math.max(now.x, was.x) + r, Math.max(now.y, was.y) + r);
    gl.uniform3fv(die.at.uTable, colors.table);
    gl.uniform3fv(die.at.uBody, colors.body);
    gl.uniform3fv(die.at.uPip, colors.pip);
    gl.uniform3fv(die.at.uOne, colors.one);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  colors = Object.fromEntries(Object.entries(colors).map(([k, v]) => [k, hex(v)]));
  start();

  // Телефон иногда отбирает видеопамять у свёрнутой вкладки — собираем всё заново.
  const lost = { redraw: null };
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => {
    start();
    lost.redraw?.();
  });

  return { draw, resize, spotAt, fits, onRestore: (fn) => (lost.redraw = fn) };
}
