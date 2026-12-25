// Камера: где на холсте окажется точка стола и наоборот. Одна для обеих кистей.

import { HALF } from './physics.js';

const TILT = (64 * Math.PI) / 180; // наклон: 90° — ровно сверху
export const SIN = Math.sin(TILT);
export const COS = Math.cos(TILT);
const LAMP = [-0.28, 0.84, -0.3]; // где лампа, в расстояниях до камеры

export function createCamera() {
  // Всё в пикселях холста, ось y вверх; ratio — сколько их в одном пикселе страницы.
  const camera = { ratio: 1, width: 1, height: 1, top: 1, cx: 0, cy: 0, focus: 1, unit: 1, far: 9, lamp: [0, 1, 0] };
  let target = { x: 0, y: 0, unit: 1, far: 9 };

  /**
   * Куда смотрит камера, всё в пикселях страницы: x и y — где на экране середина
   * стола, unit — ширина кубика, far — расстояние до камеры в ширинах кубика.
   */
  function aim(next) {
    target = next;
    const { x, y, unit, far } = next;
    camera.cx = x * camera.ratio;
    camera.cy = camera.top - y * camera.ratio;
    camera.unit = unit * camera.ratio;
    camera.far = far;
    camera.focus = camera.unit * far;
    camera.lamp = LAMP.map((v) => v * far);
  }

  /** Точка мира → пиксели холста, расстояние до камеры и ширина кубика там. */
  function project(x, y, z) {
    const h = y - HALF;
    const depth = camera.far - (h * SIN + z * COS);
    const k = camera.focus / depth;
    return { x: camera.cx + x * k, y: camera.cy + (h * COS - z * SIN) * k, depth, scale: k };
  }

  return Object.assign(camera, {
    aim,
    project,

    /** Размер холста: width и height экрана, bleed — на сколько холст выходит за его верх и низ. */
    resize({ width, height, bleed, ratio }) {
      const w = Math.round(width * ratio), h = Math.round((height + bleed * 2) * ratio);
      Object.assign(camera, { ratio, width: w, height: h, top: h - bleed * ratio });
      aim(target);
    },

    /** Точка экрана → место на столе (или на высоте h над ним). */
    spotAt(x, y, h = 0) {
      const px = (x * camera.ratio - camera.cx) / camera.focus;
      const py = (camera.top - y * camera.ratio - camera.cy) / camera.focus;
      const dy = COS * py - SIN;
      const dz = -SIN * py - COS;
      const t = (h - HALF - camera.far * SIN) / dy;
      return { x: px * t, z: camera.far * COS + dz * t };
    },

    /** Точка мира → место на экране и ширина кубика там, в пикселях страницы. */
    toScreen(x, y, z) {
      const c = project(x, y, z);
      return { x: c.x / camera.ratio, y: (camera.top - c.y) / camera.ratio, size: c.scale / camera.ratio };
    },

    /** Помещается ли весь путь кубика на экран. */
    fits(path) {
      const slack = camera.unit * 0.1;
      for (let i = 0; i < path.length; i += 4) {
        const c = project(path[i].x, path[i].y, path[i].z);
        const r = c.scale * 0.68 - slack;
        if (c.x < r || c.x > camera.width - r || c.y > camera.top - r) return false;
      }
      return true;
    },
  });
}
