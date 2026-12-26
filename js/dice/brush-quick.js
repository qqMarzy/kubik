// Быстрая кисть: картинка та же, что у главной, но рисовать её в десять с лишним раз легче.
// Она для телевизоров: экран у них большой, а видеокарта слабее, чем в телефоне.
//
// Кубики рисуются сеткой на отдельный лист, каждый в свою клетку, и остаются там: пока
// кубик лежит, его готовую картинку только переносят на экран. Тени мягкие, поэтому
// считаются на листе в несколько раз мельче экрана и растягиваются.

import { HALF, ROUND } from './physics.js';
import { REACH, STILL } from './brush-gl.js';
import { createStage, crowdOf } from './stage.js';
import { TABLE_VERT, SOFT_FRAG, SPREAD_FRAG, DIE_VERT, MOVE_VERT, MOVE_FRAG, REST_VERT, REST_FRAG, STAMP_FRAG } from './shaders.js';

const SOFT = 4; // во столько раз лист с тенями мельче экрана
const MOVING = 4, MOST = 6; // столько раз рисуется кубик, пока движется: из этого выходит смаз…
const RESTING = 16; // …а столько — лежащий: у него гладкие края
const TOUCHES = 1; // лежащих кубиков за кадр, которым наводим гладкие края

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
  let sheet = null; // лист с кубиками: сторона клетки, сколько их в ряду и всего
  let soft = null; // лист с тенями
  let cells = []; // что в какой клетке: { die, now, copies, x, y, w, h }
  let shaded = []; // для каких кубиков посчитаны тени

  const stage = createStage(canvas, camera, colors, events, {
    soft: [TABLE_VERT, SOFT_FRAG],
    spread: [DIE_VERT, SPREAD_FRAG],
    move: [MOVE_VERT, MOVE_FRAG],
    rest: [REST_VERT, REST_FRAG],
    stamp: [DIE_VERT, STAMP_FRAG],
  }, (gl) => {
    sheet = soft = null;
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, shape.spots, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, shape.order, gl.STATIC_DRAW);
  });

  /** Картинка в видеопамяти, на которой можно рисовать. */
  function paper(old, width, height, format) {
    const { gl } = stage;
    if (old) {
      gl.deleteTexture(old.texture);
      gl.deleteFramebuffer(old.frame);
    }
    const texture = gl.createTexture(), frame = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, format, width, height);
    [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach((side) => gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    return { texture, frame, width, height };
  }

  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  const poseOf = ({ x, y, z, size, squash, rot }) => [x, y, z, size, squash, rot[0], rot[1], rot[2], rot[3], rot[4], rot[5]];

  // ---------- Тени ----------

  /** Посчитать тени, если кубики сдвинулись. */
  function shade(dice) {
    const { gl } = stage;
    const width = Math.ceil(camera.width / SOFT), height = Math.ceil(camera.height / SOFT);
    const now = [].concat([camera.cx, camera.cy, camera.focus, camera.far], ...dice.map(poseOf));
    if (soft && soft.width === width && soft.height === height && same(now, shaded)) return;
    if (!soft || soft.width !== width || soft.height !== height) soft = paper(soft, width, height, gl.R8);
    shaded = now;
    gl.bindFramebuffer(gl.FRAMEBUFFER, soft.frame);
    gl.viewport(0, 0, width, height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const at = stage.use('soft');
    for (const die of dice) {
      stage.place(at, die);
      gl.uniform4fv(at.uPatch, stage.shadeOf(die));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }

  /** Растянуть их на стол: только там, где они есть. */
  function spread(dice) {
    if (!dice.length) return;
    const { gl } = stage;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const die of dice) {
      const [a, b, c, d] = stage.shadeOf(die);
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

  /** Разложить кубики по клеткам листа. Возвращает, что куда рисовать, дальние раньше. */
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
        die, blur, others, x, y,
        w: Math.ceil(Math.max(spot.x, was.x) + r) - x,
        h: Math.ceil(Math.max(spot.y, was.y) + r) - y,
        depth: spot.depth,
        pixel: spot.depth / camera.focus / die.size,
        rush: Math.hypot(spot.x - was.x, spot.y - was.y) + (Math.abs(blur.angle) * ball * camera.focus) / close, // на сколько точек сдвинулся за кадр
        now: [camera.cx, camera.cy, camera.focus, camera.far, die.dim, blur.x, blur.y, blur.z, blur.angle].concat(poseOf(die), ...others.map(poseOf)),
      });
    });
    return list.sort((a, b) => b.depth - a.depth);
  }

  /** Лист, на котором хватит места всем. */
  function unfold(list) {
    const { gl } = stage;
    const side = Math.max(...list.map(({ w, h }) => Math.max(w, h)));
    if (sheet && side <= sheet.side && list.length <= sheet.total) return;
    const total = list.length > 1 ? Math.max(list.length, 6) : 1, row = Math.ceil(Math.sqrt(total * 1.4));
    const most = Math.floor(gl.getParameter(gl.MAX_TEXTURE_SIZE) / row);
    const room = Math.min(Math.max(Math.ceil((side * 1.25) / 16) * 16, sheet ? sheet.side : 0), most);
    sheet = Object.assign(paper(sheet, room * row, room * Math.ceil(total / row), gl.RGBA8), { side: room, row, total });
    gl.bindFramebuffer(gl.FRAMEBUFFER, sheet.frame);
    gl.clear(gl.COLOR_BUFFER_BIT);
    cells = Array.from({ length: total }, () => null);
  }

  /** Нарисовать на листе всех, кто сдвинулся. Возвращает true, если лежащим ещё наводить края. */
  function paint(list) {
    const { gl } = stage;
    const dice = list.map(({ die }) => die);
    const todo = [];
    let rough = [];
    for (const one of list) {
      let k = cells.findIndex((cell) => cell && cell.die === one.die);
      if (k < 0) k = cells.findIndex((cell) => !cell || !dice.includes(cell.die));
      const old = cells[k];
      one.cell = k;
      if (old && old.die === one.die && same(old.now, one.now)) {
        one.copies = old.copies;
        if (old.copies < RESTING) rough.push(one);
      } else {
        one.copies = Math.min(MOST, Math.max(MOVING, Math.ceil(one.rush / 6)));
        todo.push(one);
      }
      cells[k] = one;
    }
    rough.slice(0, todo.length ? 0 : TOUCHES).forEach((one) => {
      one.copies = RESTING;
      todo.push(one);
    });
    rough = list.filter(({ copies }) => copies < RESTING);
    if (!todo.length) return rough.length > 0;

    gl.bindFramebuffer(gl.FRAMEBUFFER, sheet.frame);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.enable(gl.CULL_FACE);
    gl.enable(gl.SCISSOR_TEST);
    for (const { die, blur, others, x, y, cell, copies, pixel } of todo) {
      const at = stage.use(copies < RESTING ? 'move' : 'rest');
      const { side } = sheet, left = (cell % sheet.row) * side, low = Math.floor(cell / sheet.row) * side;
      gl.viewport(left, low, side, side);
      gl.scissor(left, low, side, side);
      gl.clear(gl.COLOR_BUFFER_BIT);
      stage.place(at, die);
      stage.dress(at, die, others);
      gl.uniform3f(at.uMove, blur.x, blur.y, blur.z);
      gl.uniform4f(at.uTurn, blur.axis[0], blur.axis[1], blur.axis[2], blur.angle);
      gl.uniform3f(at.uCell, x, y, side);
      gl.uniform1f(at.uCopies, copies);
      gl.uniform1f(at.uPixel, pixel);
      gl.drawElementsInstanced(gl.TRIANGLES, shape.order.length, gl.UNSIGNED_SHORT, 0, copies);
    }
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.CULL_FACE);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    return rough.length > 0;
  }

  /** Перенести готовые картинки на экран. */
  function stamp(list) {
    if (!list.length) return;
    const { gl } = stage, at = stage.use('stamp');
    gl.bindTexture(gl.TEXTURE_2D, sheet.texture);
    for (const { x, y, w, h, cell } of list) {
      gl.uniform2i(at.uFrom, (cell % sheet.row) * sheet.side - x, Math.floor(cell / sheet.row) * sheet.side - y);
      gl.uniform4f(at.uRect, x, y, x + Math.min(w, sheet.side), y + Math.min(h, sheet.side));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }

  return {
    /** Возвращает true, если картинку ещё есть куда улучшить: тогда её стоит нарисовать снова. */
    draw({ dice, waves, marks }) {
      const { gl } = stage;
      if (gl.isContextLost()) return false;
      const list = lay(dice);
      if (list.length) unfold(list);
      const more = paint(list);
      if (dice.length) shade(dice);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, camera.width, camera.height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      stage.glows(waves);
      spread(dice);
      stage.glows(marks);
      stamp(list);
      return more;
    },

    close: stage.close,
  };
}
