// Главная кисть: WebGL 2. Форма, точки, свет и тени — в shaders.js.

import { HALF, ROUND } from './physics.js';
import { SIN, COS } from './camera.js';
import { NEAR, TABLE_VERT, SHADOW_FRAG, GLOW_FRAG, DIE_VERT, DIE_FRAG } from './shaders.js';

const REACH = Math.sqrt(3) * (HALF - ROUND) + ROUND; // радиус шара вокруг кубика
const STILL = { x: 0, y: 0, z: 0, axis: [0, 1, 0], angle: 0 };

/**
 * Не вышло — бросает ошибку, тогда рисует brush-flat.js. onLost — видеопамять отобрали,
 * onBack — вернули (или нет, тогда с ошибкой).
 */
export function createGlBrush(canvas, camera, colors, { onLost, onBack }) {
  const near = new Float32Array(NEAR * 4);
  const nearRot = new Float32Array(NEAR * 9);
  let gl = null;
  let programs = null;
  let closed = false;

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
    if (gl.isContextLost()) throw new Error('Видеокарта не справилась');
    gl.bindVertexArray(gl.createVertexArray());
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);
  }

  function use({ program, at }) {
    gl.useProgram(program);
    gl.uniform4f(at.uView, camera.cx, camera.cy, camera.focus, camera.far);
    gl.uniform2f(at.uTilt, SIN, COS);
    gl.uniform2f(at.uSize, camera.width, camera.height);
    gl.uniform3fv(at.uLamp, camera.lamp);
    return at;
  }

  function place(at, die) {
    const { size, squash } = die;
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
      gl.uniform4f(at.uTint, colors[color][0], colors[color][1], colors[color][2], power);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }

  function drawShadows(dice) {
    const at = use(programs.shadow);
    gl.uniform3fv(at.uShade, colors.shade);
    const lamp = camera.lamp;
    for (const die of dice) {
      const k = die.y / (lamp[1] - die.y);
      const sx = die.x + (die.x - lamp[0]) * k, sz = die.z + (die.z - lamp[2]) * k;
      const r = 2.4 * die.size + die.y;
      place(at, die);
      // Только тот участок стола, куда попадает тень; за спину камеры не заглядываем.
      gl.uniform4f(
        at.uPatch,
        Math.min(die.x, sx) - r, Math.min(die.z, sz) - r,
        Math.max(die.x, sx) + r, Math.min(Math.max(die.z, sz) + r, camera.far * 0.6)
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
    const spots = dice.map((die) => camera.project(die.x, die.y, die.z));
    const order = dice.map((_, i) => i).sort((a, b) => spots[b].depth - spots[a].depth); // дальние раньше
    for (const i of order) {
      const die = dice[i], blur = die.blur || STILL;
      const now = spots[i];
      const was = camera.project(die.x - blur.x, die.y - blur.y, die.z - blur.z);
      const close = Math.min(now.depth, was.depth), ball = REACH * die.size;
      if (close < ball + 0.2) continue; // кубик ещё за камерой
      const r = (1.2 * ball * camera.focus) / Math.sqrt(close * close - ball * ball) + 3;

      let count = 0;
      for (let j = 0; j < dice.length && count < NEAR; j++) {
        const other = dice[j];
        if (j === i || Math.hypot(other.x - die.x, other.y - die.y, other.z - die.z) > 3) continue;
        near.set([other.x, other.y, other.z, other.size], count * 4);
        nearRot.set(other.rot, count * 9);
        count++;
      }

      place(at, die);
      gl.uniform1i(at.uCount, count);
      gl.uniform4fv(at.uNear, near);
      gl.uniformMatrix3fv(at.uNearRot, false, nearRot);
      gl.uniform1f(at.uDim, die.dim);
      gl.uniform3f(at.uMove, blur.x, blur.y, blur.z);
      gl.uniform4f(at.uTurn, blur.axis[0], blur.axis[1], blur.axis[2], blur.angle);
      gl.uniform4f(at.uRect, Math.min(now.x, was.x) - r, Math.min(now.y, was.y) - r, Math.max(now.x, was.x) + r, Math.max(now.y, was.y) + r);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }

  start();

  // Телефон иногда отбирает видеопамять у свёрнутой вкладки — собираем всё заново.
  canvas.addEventListener('webglcontextlost', (event) => {
    if (closed) return;
    event.preventDefault();
    onLost();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    try {
      start();
      onBack();
    } catch (error) {
      onBack(error);
    }
  });

  return {
    draw({ dice, waves, marks }) {
      if (gl.isContextLost()) return;
      gl.viewport(0, 0, camera.width, camera.height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      drawGlows(waves);
      drawShadows(dice);
      drawGlows(marks);
      drawDice(dice);
    },

    /** Больше не нужна: отдаём видеопамять. */
    close() {
      closed = true;
      const loser = gl.getExtension('WEBGL_lose_context');
      if (loser) loser.loseContext();
    },
  };
}
