// Фишки и другие точёные фигуры в кистях на WebGL: сетка, тени и картинки для листа. Одно на
// обе кисти.
//
// Фишка — это { shape, x, y, z, rot, size, squash, dim, color, blur }: shape — какая фигура, см.
// shapes.js (без него — обычная фишка), x и z — где подошва, y — на сколько она поднята над
// столом, size — ширина подошвы, color — название цвета.

import { MOST_BALLS, SHAPES, lathe } from './shapes.js';
import { TABLE_VERT, PAWN_VERT, PAWN_FRAG, PAWN_SHADOW_FRAG, PAWN_SOFT_FRAG } from './shaders.js';

const STILL = { x: 0, y: 0, z: 0 };

const shapeOf = ({ shape = 'pawn' }) => SHAPES[shape];

/** Программы, которые понадобятся, только если есть фишки. */
export const PAWN_SOURCES = {
  pawn: [PAWN_VERT, PAWN_FRAG],
  'pawn-shadow': [TABLE_VERT, PAWN_SHADOW_FRAG],
  'pawn-soft': [TABLE_VERT, PAWN_SOFT_FRAG],
};

/** Для сортировки: что дальше от камеры, то рисуется раньше. */
export const depthOf = (camera, pawn) => camera.project(pawn.x, pawn.y + shapeOf(pawn).middle * pawn.size, pawn.z).depth;

/** От чего зависит вид фишки. */
export const lookOf = ({ shape, x, y, z, size, squash, dim, color, rot }) => [shape, x, y, z, size, squash, dim, color, rot[0], rot[1], rot[2], rot[3], rot[4], rot[5]];

export function createPawns(stage, camera) {
  const spots = new Float32Array(MOST_BALLS * 2);
  let meshes = {}; // сетки фигур, которые уже рисовали

  function load(name) {
    const { gl } = stage, shape = lathe(name);
    const mesh = gl.createVertexArray();
    gl.bindVertexArray(mesh);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, shape.spots, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, shape.order, gl.STATIC_DRAW);
    gl.bindVertexArray(stage.plain);
    return { mesh, count: shape.order.length };
  }

  function draw(pawn, blur, x, y, copies, side) {
    const { gl } = stage, { shape = 'pawn' } = pawn, [y0, r0] = SHAPES[shape].head || [0, 0];
    const { mesh, count } = meshes[shape] || (meshes[shape] = load(shape));
    const at = stage.use('pawn');
    gl.uniform2f(at.uHead, y0, r0);
    stage.place(at, pawn);
    stage.dress(at, pawn);
    gl.uniform3f(at.uMove, blur.x, blur.y, blur.z);
    gl.uniform3f(at.uCell, x, y, side);
    gl.uniform1f(at.uCopies, copies);
    gl.bindVertexArray(mesh);
    gl.enable(gl.DEPTH_TEST);
    gl.drawElementsInstanced(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0, copies);
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(stage.plain);
  }

  return {
    /** Видеопамять пропала вместе с сетками. */
    forget: () => (meshes = {}),

    /** Фишки как вещи для листа, см. sheet.js. */
    lay: (pawns) => pawns.map((pawn) => {
      const { size, squash, rot } = pawn, blur = pawn.blur || STILL;
      const wide = size / Math.sqrt(squash);
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, rush = 0;
      for (const [h, r] of shapeOf(pawn).ends) {
        const x = pawn.x + rot[3] * h * wide, y = pawn.y + rot[4] * h * size * squash, z = pawn.z + rot[5] * h * wide;
        const now = camera.project(x, y, z), was = camera.project(x - blur.x, y - blur.y, z - blur.z);
        rush = Math.max(rush, Math.hypot(now.x - was.x, now.y - was.y));
        for (const spot of [now, was]) {
          const far = 1.04 * r * Math.max(wide, size * squash) * spot.scale + 2;
          x0 = Math.min(x0, spot.x - far);
          x1 = Math.max(x1, spot.x + far);
          y0 = Math.min(y0, spot.y - far);
          y1 = Math.max(y1, spot.y + far);
        }
      }
      const x = Math.floor(x0), y = Math.floor(y0);
      return {
        key: pawn, x, y, w: Math.ceil(x1) - x, h: Math.ceil(y1) - y, rush,
        depth: depthOf(camera, pawn),
        now: [camera.cx, camera.cy, camera.focus, camera.far, camera.sin, blur.x, blur.y, blur.z].concat(lookOf(pawn)),
        draw: (copies, side) => draw(pawn, blur, x, y, copies, side),
      };
    }),

    /** Участок стола, куда попадает тень фишки: x0, z0, x1, z1. */
    shadeOf(pawn) {
      const { x, y, z, size } = pawn, { lamp } = camera, h = y + shapeOf(pawn).tall * size, k = h / Math.max(lamp[1] - h, 1);
      const sx = x + (x - lamp[0]) * k, sz = z + (z - lamp[2]) * k, r = 1.15 * size + 0.5 * y;
      return [Math.min(x, sx) - r, Math.min(z, sz) - r, Math.max(x, sx) + r, Math.max(z, sz) + r];
    },

    /** Тени фишек на столе; soft — для маленького листа быстрой кисти. */
    shade(pawns, soft, shade) {
      if (!pawns.length) return;
      const { gl } = stage, at = stage.use(soft ? 'pawn-soft' : 'pawn-shadow');
      if (!soft) gl.uniform3fv(at.uShade, shade);
      for (const pawn of pawns) {
        const { balls, flat } = shapeOf(pawn);
        stage.place(at, pawn);
        for (let i = 0; i < MOST_BALLS; i++) spots.set(balls[i] || [0, 0], i * 2);
        gl.uniform2fv(at.uBalls, spots);
        gl.uniform1f(at.uFlat, flat);
        gl.uniform4fv(at.uPatch, this.shadeOf(pawn));
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    },
  };
}
