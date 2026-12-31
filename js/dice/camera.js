// Камера: где на холсте окажется точка стола и наоборот. Одна для обеих кистей.

import { HALF } from './physics.js';

export const TILT = 64; // обычный наклон в градусах: 90 — ровно сверху
const LAMP = [-0.28, 0.84, -0.3]; // где лампа, в расстояниях до камеры
const MARGIN = 40; // пикселей: поле слева от кнопок уже этого — значит, они во всю ширину

export function createCamera() {
  // Всё в пикселях холста, ось y вверх; ratio — сколько их в одном пикселе страницы;
  // ниже строки floor и правее столбца wall теней нет.
  const camera = { ratio: 1, width: 1, height: 1, top: 1, cx: 0, cy: 0, focus: 1, unit: 1, far: 9, sin: 1, cos: 0, lamp: [0, 1, 0], floor: 0, wall: 0 };
  let target = { x: 0, y: 0, unit: 1, far: 9 };

  /**
   * Куда смотрит камера, всё в пикселях страницы: x и y — где на экране середина
   * стола, unit — ширина кубика, far — расстояние до камеры в ширинах кубика; tilt —
   * наклон, если он особенный; keys — где под кубиками начинаются кнопки, { left, top }: тени на них не заходят.
   */
  function aim(next) {
    target = next;
    const { x, y, unit, far, tilt = TILT, keys } = next;
    camera.sin = Math.sin((tilt * Math.PI) / 180);
    camera.cos = Math.cos((tilt * Math.PI) / 180);
    camera.cx = x * camera.ratio;
    camera.cy = camera.top - y * camera.ratio;
    camera.unit = unit * camera.ratio;
    camera.far = far;
    camera.focus = camera.unit * far;
    camera.lamp = LAMP.map((v) => v * far);
    camera.floor = keys ? Math.min(Math.max(Math.round(camera.top - keys.top * camera.ratio), 0), camera.height) : 0;
    camera.wall = keys && keys.left > MARGIN ? Math.round(keys.left * camera.ratio) : 0;
  }

  /** Точка мира → пиксели холста, расстояние до камеры и ширина кубика там. */
  function project(x, y, z) {
    const h = y - HALF;
    const depth = camera.far - (h * camera.sin + z * camera.cos);
    const k = camera.focus / depth;
    return { x: camera.cx + x * k, y: camera.cy + (h * camera.cos - z * camera.sin) * k, depth, scale: k };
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
      const { sin, cos, far } = camera;
      const dy = cos * py - sin;
      const dz = -sin * py - cos;
      const t = (h - HALF - far * sin) / dy;
      return { x: px * t, z: far * cos + dz * t };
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
