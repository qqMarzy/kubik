// Быстрая кисть: картинка та же, что у главной, но рисовать её в десять с лишним раз легче.
// Она для телевизоров: экран у них большой, а видеокарта слабее, чем в телефоне.
//
// Кубики рисуются сеткой на отдельный лист, см. sheet.js: пока кубик лежит, его готовую
// картинку только переносят на экран. Тени мягкие, поэтому считаются на листе в несколько
// раз мельче экрана и растягиваются.

import { HALF, ROUND } from './physics.js';
import { REACH, STILL } from './brush-gl.js';
import { createStage, crowdOf } from './stage.js';
import { RESTING, createSheet, paper } from './sheet.js';
import { PAWN_SOURCES, createPawns, lookOf } from './pawns.js';
import { TABLE_VERT, SOFT_FRAG, SPREAD_FRAG, DIE_VERT, MOVE_VERT, MOVE_FRAG, REST_VERT, REST_FRAG, STAMP_FRAG } from './shaders.js';

const SOFT = 4; // во столько раз лист с тенями мельче экрана

const CORE = HALF - ROUND;
const ARC = 5; // отрезков на половине скругления
const FLAT = 6; // и на ровной части грани: в их узлах считается тень соседей

/** Сетка скруглённого куба: точки и треугольники. */
function mesh() {
  const line = [];
  for (let i = ARC; i >= 0; i--) line.push(-CORE - ROUND * Math.tan((i / ARC) * (Math.PI / 4)));
  for (let i = 1; i < FLAT; i++) line.push(-CORE + (2 * CORE * i) / FLAT);
  for (let i = 0; i <= ARC; i++) line.push(CORE + ROUND * Math.tan((i / ARC) * (Math.PI / 4)));
  const n = line.length, spots = [], order = [];
  for (let axis = 0; axis < 3; axis++) {
    for (const side of [-1, 1]) {
      const first = spots.length / 3;
      for (const a of line) {
        for (const b of line) {
          const p = [];
          p[axis] = side * HALF;
          p[(axis + 1) % 3] = a;
          p[(axis + 2) % 3] = b;
          const core = p.map((v) => Math.min(Math.max(v, -CORE), CORE));
          const far = Math.hypot(p[0] - core[0], p[1] - core[1], p[2] - core[2]);
          spots.push(...p.map((v, k) => core[k] + ((v - core[k]) * ROUND) / far));
        }
      }
      for (let i = 0; i < n - 1; i++) {
        for (let j = 0; j < n - 1; j++) {
          const at = first + i * n + j, [b, c] = side > 0 ? [at + n, at + 1] : [at + 1, at + n];
          order.push(at, b, c, c, b, at + n + 1);
        }
      }
    }
  }
  return { spots: new Float32Array(spots), order: new Uint16Array(order) };
}

/** Не вышло — бросает ошибку; events — см. stage.js. */
export function createQuickBrush(canvas, camera, colors, events) {
  const shape = mesh();
  let sheet = null; // лист с кубиками и фишками
  let crew = null;
  let soft = null; // лист с тенями
  let shaded = []; // для чего посчитаны тени

  const stage = createStage(canvas, camera, colors, events, {
    soft: [TABLE_VERT, SOFT_FRAG],
    spread: [DIE_VERT, SPREAD_FRAG],
    move: [MOVE_VERT, MOVE_FRAG],
    rest: [REST_VERT, REST_FRAG],
    stamp: [DIE_VERT, STAMP_FRAG],
  }, PAWN_SOURCES, (gl) => {
    soft = sheet = crew = null;
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, shape.spots, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, shape.order, gl.STATIC_DRAW);
  });

  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  const poseOf = ({ x, y, z, size, squash, rot }) => [x, y, z, size, squash, rot[0], rot[1], rot[2], rot[3], rot[4], rot[5]];
  const lens = () => [camera.cx, camera.cy, camera.focus, camera.far, camera.sin];

  // ---------- Тени ----------

  /** Посчитать тени, если что-то сдвинулось. */
  function shade(dice, pawns) {
    const { gl } = stage;
    const width = Math.ceil(camera.width / SOFT), height = Math.ceil(camera.height / SOFT);
    const now = lens().concat(...dice.map(poseOf), ...pawns.map(lookOf));
    if (soft && soft.width === width && soft.height === height && same(now, shaded)) return;
    if (!soft || soft.width !== width || soft.height !== height) soft = paper(gl, soft, width, height, gl.R8);
    shaded = now;
    gl.bindFramebuffer(gl.FRAMEBUFFER, soft.frame);
    gl.viewport(0, 0, width, height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (pawns.length) crew.shade(pawns, true);
    const at = stage.use('soft');
    for (const die of dice) {
      stage.place(at, die);
      gl.uniform4fv(at.uPatch, stage.shadeOf(die));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }

  /** Растянуть их на стол: только там, где они есть. */
  function spread(patches) {
    if (!patches.length) return;
    const { gl } = stage;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [a, b, c, d] of patches) {
      for (const [x, z] of [[a, b], [c, b], [a, d], [c, d]]) {
        const spot = camera.project(x, 0, z);
        x0 = Math.min(x0, spot.x);
        x1 = Math.max(x1, spot.x);
        y0 = Math.min(y0, spot.y);
        y1 = Math.max(y1, spot.y);
      }
    }
    const at = stage.use('spread');
    gl.bindTexture(gl.TEXTURE_2D, soft.texture);
    gl.uniform3fv(at.uShade, colors.shade);
    gl.uniform4f(at.uRect, Math.max(x0, 0), Math.max(y0, 0), Math.min(x1, camera.width), Math.min(y1, camera.height));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  // ---------- Кубики ----------

  /** Кубики как вещи для листа. */
  function lay(dice) {
    const list = [];
    dice.forEach((die, i) => {
      const blur = die.blur || STILL;
      const spot = camera.project(die.x, die.y, die.z);
      const was = camera.project(die.x - blur.x, die.y - blur.y, die.z - blur.z);
      const close = Math.min(spot.depth, was.depth), ball = REACH * die.size;
      if (close < ball + 0.2) return; // кубик ещё за камерой
      const r = (1.02 * ball * camera.focus) / Math.sqrt(close * close - ball * ball) + 2;
      const x = Math.floor(Math.min(spot.x, was.x) - r), y = Math.floor(Math.min(spot.y, was.y) - r);
      const others = crowdOf(dice, i);
      list.push({
        key: die, x, y,
        w: Math.ceil(Math.max(spot.x, was.x) + r) - x,
        h: Math.ceil(Math.max(spot.y, was.y) + r) - y,
        depth: spot.depth,
        rush: Math.hypot(spot.x - was.x, spot.y - was.y) + (Math.abs(blur.angle) * ball * camera.focus) / close,
        now: lens().concat([die.dim, blur.x, blur.y, blur.z, blur.angle], poseOf(die), ...others.map(poseOf)),
        draw: (copies, side) => draw(die, blur, others, x, y, copies, side),
      });
    });
    return list;
  }

  function draw(die, blur, others, x, y, copies, side) {
    const { gl } = stage;
    const at = stage.use(copies < RESTING ? 'move' : 'rest');
    stage.place(at, die);
    stage.dress(at, die, others);
    gl.uniform3f(at.uMove, blur.x, blur.y, blur.z);
    gl.uniform4f(at.uTurn, blur.axis[0], blur.axis[1], blur.axis[2], blur.angle);
    gl.uniform3f(at.uCell, x, y, side);
    gl.uniform1f(at.uCopies, copies);
    gl.uniform1f(at.uPixel, camera.project(die.x, die.y, die.z).depth / camera.focus / die.size);
    gl.drawElementsInstanced(gl.TRIANGLES, shape.order.length, gl.UNSIGNED_SHORT, 0, copies);
  }

  /** У листа есть место и для фишек, если они бывают: тогда он ещё и помнит, что ближе. */
  function prepare(solid) {
    if (sheet && (!solid || crew)) return;
    if (solid) crew = createPawns(stage, camera);
    if (sheet) sheet.close();
    sheet = createSheet(stage, solid);
  }

  return {
    /** Возвращает true, если картинку ещё есть куда улучшить: тогда её стоит нарисовать снова. */
    draw({ dice, pawns, waves, marks }) {
      const { gl } = stage;
      if (gl.isContextLost()) return false;
      prepare(pawns.length > 0);
      const list = lay(dice).concat(pawns.length ? crew.lay(pawns) : []).sort((a, b) => b.depth - a.depth); // дальние раньше
      const more = sheet.paint(list);
      if (dice.length || pawns.length) shade(dice, pawns);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, camera.width, camera.height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      stage.glows(waves);
      stage.onTable(() => spread(dice.map(stage.shadeOf).concat(pawns.map((pawn) => crew.shadeOf(pawn)))));
      stage.glows(marks);
      sheet.stamp(list);
      return more;
    },

    /** Целы ли готовые картинки. Пропали — следующий draw() нарисует и их, и тени заново. */
    check() {
      if (stage.gl.isContextLost() || !sheet || sheet.whole()) return;
      console.warn('Видеопамять потеряла картинки кубиков и фишек');
      sheet.close();
      shaded = [];
    },

    close: stage.close,
  };
}
