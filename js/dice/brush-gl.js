// Главная кисть: WebGL 2. Форма, точки, свет и тени — в shaders.js.

import { HALF, ROUND } from './physics.js';
import { createStage, crowdOf } from './stage.js';
import { TABLE_VERT, SHADOW_FRAG, DIE_VERT, DIE_FRAG } from './shaders.js';

export const REACH = Math.sqrt(3) * (HALF - ROUND) + ROUND; // радиус шара вокруг кубика
export const STILL = { x: 0, y: 0, z: 0, axis: [0, 1, 0], angle: 0 };

/** Не вышло — бросает ошибку; events — см. stage.js. */
export function createGlBrush(canvas, camera, colors, events) {
  const stage = createStage(canvas, camera, colors, events, {
    shadow: [TABLE_VERT, SHADOW_FRAG],
    die: [DIE_VERT, DIE_FRAG],
  });

  function drawShadows(dice) {
    const { gl } = stage, at = stage.use('shadow');
    gl.uniform3fv(at.uShade, colors.shade);
    for (const die of dice) {
      stage.place(at, die);
      gl.uniform4fv(at.uPatch, stage.shadeOf(die));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }

  function drawDice(dice) {
    const { gl } = stage, at = stage.use('die');
    const spots = dice.map((die) => camera.project(die.x, die.y, die.z));
    const order = dice.map((_, i) => i).sort((a, b) => spots[b].depth - spots[a].depth); // дальние раньше
    for (const i of order) {
      const die = dice[i], blur = die.blur || STILL;
      const now = spots[i];
      const was = camera.project(die.x - blur.x, die.y - blur.y, die.z - blur.z);
      const close = Math.min(now.depth, was.depth), ball = REACH * die.size;
      if (close < ball + 0.2) continue; // кубик ещё за камерой
      const r = (1.2 * ball * camera.focus) / Math.sqrt(close * close - ball * ball) + 3;
      stage.place(at, die);
      stage.dress(at, die, crowdOf(dice, i));
      gl.uniform3f(at.uMove, blur.x, blur.y, blur.z);
      gl.uniform4f(at.uTurn, blur.axis[0], blur.axis[1], blur.axis[2], blur.angle);
      gl.uniform4f(at.uRect, Math.min(now.x, was.x) - r, Math.min(now.y, was.y) - r, Math.max(now.x, was.x) + r, Math.max(now.y, was.y) + r);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }

  return {
    draw({ dice, waves, marks }) {
      const { gl } = stage;
      if (gl.isContextLost()) return;
      gl.viewport(0, 0, camera.width, camera.height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      stage.glows(waves);
      drawShadows(dice);
      stage.glows(marks);
      drawDice(dice);
    },

    close: stage.close,
  };
}
