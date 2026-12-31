// Общее для двух кистей на WebGL: включить его, собрать программы, пережить потерю
// видеопамяти, нарисовать светлые линии на столе и назвать кубику его соседей.

import { NEAR, TABLE_VERT, GLOW_FRAG } from './shaders.js';

/**
 * sources — программы кисти: { имя: [вершины, точки] }, rare — те, что нужны не всегда: они
 * собираются, когда понадобятся; begin() — приготовить остальное. Не вышло — бросает ошибку,
 * тогда рисует brush-flat.js. onLost — видеопамять отобрали, onBack — вернули (или нет,
 * тогда с ошибкой).
 */
export function createStage(canvas, camera, colors, { onLost, onBack }, sources, rare, begin = () => {}) {
  const near = new Float32Array(NEAR * 4);
  const nearRot = new Float32Array(NEAR * 9);
  let programs = {};
  const bright = {}; // цвета в линейной яркости
  Object.keys(colors).forEach((name) => (bright[name] = colors[name].map((v) => v ** 2.2)));
  let gl = null;
  let closed = false;

  function build([vert, frag]) {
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
    stage.gl = gl;
    programs = { glow: build([TABLE_VERT, GLOW_FRAG]) };
    Object.keys(sources).forEach((name) => (programs[name] = build(sources[name])));
    if (gl.isContextLost()) throw new Error('Видеокарта не справилась');
    stage.plain = gl.createVertexArray();
    gl.bindVertexArray(stage.plain);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);
    begin(gl);
  }

  const stage = {
    gl,
    plain: null, // обычный набор вершин; у точёных фигур свои, см. pawns.js

    /** Рисовать программой name; возвращает, где у неё какие настройки. */
    use(name) {
      if (!programs[name]) programs[name] = build(rare[name]);
      const { program, at } = programs[name];
      gl.useProgram(program);
      gl.uniform4f(at.uView, camera.cx, camera.cy, camera.focus, camera.far);
      gl.uniform2f(at.uTilt, camera.sin, camera.cos);
      gl.uniform2f(at.uSize, camera.width, camera.height);
      gl.uniform3fv(at.uLamp, camera.lamp);
      return at;
    },

    /** Где кубик, как повёрнут и насколько сжат. */
    place(at, die) {
      const { size, squash } = die;
      const wide = size / Math.sqrt(squash);
      gl.uniform3f(at.uGrow, wide, size * squash, wide);
      gl.uniformMatrix3fv(at.uRot, false, die.rot);
      gl.uniform3f(at.uPos, die.x, die.y, die.z);
    },

    /** Участок стола, куда попадает тень кубика: x0, z0, x1, z1. За спину камеры не заглядываем. */
    shadeOf(die) {
      const lamp = camera.lamp, k = die.y / (lamp[1] - die.y);
      const sx = die.x + (die.x - lamp[0]) * k, sz = die.z + (die.z - lamp[2]) * k;
      const r = 1.8 * die.size + 0.7 * die.y; // дальше тень слабее сотой доли
      return [Math.min(die.x, sx) - r, Math.min(die.z, sz) - r, Math.max(die.x, sx) + r, Math.min(Math.max(die.z, sz) + r, camera.far * 0.6)];
    },

    /** Нарисовать тени: только на столе, на кнопки под ним они не заходят. Кнопки сбоку — слева от них стол идёт до самого низа. */
    onTable(draw) {
      const { width, height, floor, wall } = camera;
      if (!floor) {
        draw();
        return;
      }
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, floor, width, height - floor);
      draw();
      if (wall) {
        gl.scissor(0, 0, wall, floor);
        draw();
      }
      gl.disable(gl.SCISSOR_TEST);
    },

    /** Цвета, погашен ли кубик и его соседи: они бросают на него тень. У фишки цвет свой. */
    dress(at, die, others = []) {
      gl.uniform3fv(at.uTable, bright.table);
      gl.uniform3fv(at.uBody, bright[die.color || 'body']);
      gl.uniform3fv(at.uPip, bright.pip);
      gl.uniform3fv(at.uOne, bright.one);
      gl.uniform1f(at.uDim, die.dim);
      if (at.uWhite) gl.uniform3fv(at.uWhite, bright.body);
      if (!at.uNear) return;
      others.forEach((other, k) => {
        near.set([other.x, other.y, other.z, other.size], k * 4);
        nearRot.set(other.rot, k * 9);
      });
      gl.uniform1i(at.uCount, others.length);
      gl.uniform4fv(at.uNear, near);
      gl.uniformMatrix3fv(at.uNearRot, false, nearRot);
    },

    /** Светлые линии на столе: волны и отметки. */
    glows(list) {
      if (!list.length) return;
      const at = stage.use('glow');
      for (const { x, z, radius, width, color, power, square = 0, angle = 0 } of list) {
        if (power <= 0.002) continue;
        const r = radius * (square ? 1.5 : 1) + width * 3;
        gl.uniform4f(at.uPatch, x - r, z - r, x + r, Math.min(z + r, camera.far * 0.6));
        gl.uniform4f(at.uLine, x, z, radius, width);
        gl.uniform3f(at.uShape, Math.cos(angle), Math.sin(angle), square);
        gl.uniform4f(at.uTint, colors[color][0], colors[color][1], colors[color][2], power);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    },

    /** Больше не нужно: отдаём видеопамять. */
    close() {
      closed = true;
      const loser = gl.getExtension('WEBGL_lose_context');
      if (loser) loser.loseContext();
    },
  };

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
  return stage;
}

/** Соседи кубика i: те, что достаточно близко, чтобы бросить на него тень. */
export const crowdOf = (dice, i) => dice.filter((other, j) => j !== i && Math.hypot(other.x - dice[i].x, other.y - dice[i].y, other.z - dice[i].z) <= 3).slice(0, NEAR);
