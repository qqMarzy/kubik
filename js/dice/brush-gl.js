// Главная кисть: WebGL 2. Форма, точки, свет и тени — в shaders.js.

import { HALF, ROUND } from './physics.js';
import { createStage, crowdOf } from './stage.js';
import { createSheet } from './sheet.js';
import { PAWN_SOURCES, createPawns } from './pawns.js';
import { TABLE_VERT, SHADOW_FRAG, DIE_VERT, DIE_FRAG, STAMP_FRAG } from './shaders.js';

export const REACH = Math.sqrt(3) * (HALF - ROUND) + ROUND; // радиус шара вокруг кубика
export const STILL = { x: 0, y: 0, z: 0, axis: [0, 1, 0], angle: 0 };

/** Не вышло — бросает ошибку; events — см. stage.js; lazy — собирать программы, только когда понадобятся. */
export function createGlBrush(canvas, camera, colors, events, lazy = false) {
  let sheet = null; // у фишек картинки готовые, как в быстрой кисти: их много, а стоят они подолгу
  let crew = null;

  const often = { shadow: [TABLE_VERT, SHADOW_FRAG], die: [DIE_VERT, DIE_FRAG] };
  const rare = Object.assign({ stamp: [DIE_VERT, STAMP_FRAG] }, PAWN_SOURCES, lazy ? often : {});
  const stage = createStage(canvas, camera, colors, events, lazy ? {} : often, rare, () => {
    if (sheet) sheet.forget();
    if (crew) crew.forget();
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

  function drawDie(dice, i) {
    const { gl } = stage;
    const die = dice[i], blur = die.blur || STILL;
    const now = camera.project(die.x, die.y, die.z);
    const was = camera.project(die.x - blur.x, die.y - blur.y, die.z - blur.z);
    const close = Math.min(now.depth, was.depth), ball = REACH * die.size;
    if (close < ball + 0.2) return; // кубик ещё за камерой
    const at = stage.use('die');
    const r = (1.2 * ball * camera.focus) / Math.sqrt(close * close - ball * ball) + 3;
    stage.place(at, die);
    stage.dress(at, die, crowdOf(dice, i));
    gl.uniform3f(at.uMove, blur.x, blur.y, blur.z);
    gl.uniform4f(at.uTurn, blur.axis[0], blur.axis[1], blur.axis[2], blur.angle);
    gl.uniform4f(at.uRect, Math.min(now.x, was.x) - r, Math.min(now.y, was.y) - r, Math.max(now.x, was.x) + r, Math.max(now.y, was.y) + r);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  return {
    /**
     * Возвращает true, если фишкам ещё наводить гладкие края: тогда стоит нарисовать снова.
     * part — нужны только тени ('shade') или только сами вещи ('body'), см. portrait.js.
     */
    draw({ dice, pawns, waves, marks, part = '' }) {
      const { gl } = stage;
      if (gl.isContextLost()) return false;
      if (pawns.length && !sheet) {
        crew = createPawns(stage, camera);
        sheet = createSheet(stage, true);
      }
      const figures = pawns.length ? crew.lay(pawns) : [];
      const more = figures.length > 0 && sheet.paint(figures);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, camera.width, camera.height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      stage.glows(waves);
      if (part !== 'body') {
        stage.onTable(() => {
          if (pawns.length) crew.shade(pawns, false, colors.shade);
          drawShadows(dice);
        });
      }
      stage.glows(marks);
      if (part === 'shade') return false;
      dice
        .map((die, i) => ({ depth: camera.project(die.x, die.y, die.z).depth, show: () => drawDie(dice, i) }))
        .concat(figures.map((one) => ({ depth: one.depth, show: () => sheet.stamp([one]) })))
        .sort((a, b) => b.depth - a.depth) // дальние раньше
        .forEach(({ show }) => show());
      return more;
    },

    close: stage.close,
  };
}
