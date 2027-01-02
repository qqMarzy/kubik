// Готовые картинки фигур. Когда по экрану разом бегают восемь фишек, рисовать каждую заново в
// каждом кадре телевизору тяжело. Поэтому фигуру рисуем один раз — той же кистью, с тем же
// светом, — а дальше двигаем картинку как обычный слой страницы. Тень отдельно: когда фигура
// подпрыгнет, тень останется на столе.

import { createCamera } from './camera.js';
import { createGlBrush } from './brush-gl.js';
import { createFlatBrush } from './brush-flat.js';
import { SHAPES } from './shapes.js';
import { matrix } from './math.js';
import { steady } from '../power.js';

const REST = 4000; // мс: столько мастерская ждёт новых заказов, потом отдаёт видеопамять
const TRIES = 3; // столько раз рисуем фигуру, если видеокарта отдала пустую картинку; последний раз — простой кистью
const UP = matrix([0, 0, 0, 1]);

/** Обрезать пустые края. Возвращает новый холст, сколько срезали слева и сверху и не пуст ли он весь. */
function trim(source) {
  const { width, height } = source, image = steady(source).getImageData(0, 0, width, height), { data } = image;
  let x0 = width, y0 = height, x1 = -1, y1 = -1;
  for (let y = 0, i = 3; y < height; y++) {
    for (let x = 0; x < width; x++, i += 4) {
      if (data[i] < 3) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  const bare = x1 < 0;
  if (bare) x0 = y0 = x1 = y1 = 0;
  const canvas = document.createElement('canvas');
  canvas.width = x1 - x0 + 1;
  canvas.height = y1 - y0 + 1;
  steady(canvas).putImageData(image, -x0, -y0); // не drawImage, см. steady()
  return { canvas, left: x0, top: y0, bare };
}

/**
 * colors — цвета по названиям, как у кистей; flat() — рисовать ли простой кистью: WebGL 2 нет; stay — не закрываться: телевизору
 * видеопамяти на одну маленькую мастерскую хватит, а открывать и закрывать её посреди игры ему тяжело.
 */
export function createStudio(colors, flat, stay = false) {
  const camera = createCamera();
  let canvas = null;
  let brush = null;
  let closing = 0;
  let plain = false; // в этот раз рисуем простой кистью

  function open() {
    clearTimeout(closing);
    if (!stay) closing = setTimeout(close, REST);
    if (brush) return;
    canvas = document.createElement('canvas');
    try {
      if (plain || flat()) throw new Error('простой кистью');
      brush = createGlBrush(canvas, camera, colors, { onLost: close, onBack() {} }, true);
    } catch (e) {
      canvas = document.createElement('canvas');
      brush = createFlatBrush(canvas, camera, colors);
    }
  }

  function close() {
    clearTimeout(closing);
    if (brush && brush.close) brush.close();
    brush = canvas = null;
  }

  /** Нарисовать и сразу срисовать на обычный холст: на своём картинка живёт до конца кадра. */
  function shot(pawns, part) {
    let more = true;
    for (let i = 0; more && i < 8; i++) more = brush.draw({ dice: [], pawns, waves: [], marks: [], part });
    const copy = document.createElement('canvas');
    copy.width = canvas.width;
    copy.height = canvas.height;
    steady(copy).drawImage(canvas, 0, 0);
    return trim(copy);
  }

  /**
   * Картинки фигуры, стоящей на столе: { body, shade }, у каждой canvas и место в пикселях страницы
   * { left, top, width, height } относительно середины подошвы. parts — из чего она сложена:
   * [{ shape, color, size, y, x, z, rot }]; unit — сколько пикселей в единице длины на столе, tilt и
   * far — камера, ratio — точек экрана в пикселе.
   */
  function shoot(parts, { unit, tilt, far, ratio }) {
    open();
    const wide = Math.max(...parts.map(({ size = 1 }) => size)) * unit;
    const tall = Math.max(...parts.map(({ shape = 'pawn', size = 1, y = 0 }) => y + SHAPES[shape].tall * size)) * unit;
    const x = 1.5 * wide, y = tall + 0.8 * wide, width = 1.8 * wide + x + 0.6 * tall, height = y + 1.4 * wide + 0.5 * tall;
    camera.resize({ width, height, bleed: 0, ratio });
    canvas.width = camera.width;
    canvas.height = camera.height;
    camera.aim({ x, y, unit, far, tilt });
    const pawns = parts.map(({ shape = 'pawn', color, size = 1, x: dx = 0, y: dy = 0, z: dz = 0, rot = UP }) => ({ shape, color, size, x: dx, y: dy, z: dz, rot, squash: 1, dim: 0, blur: null }));
    const out = {};
    for (const part of ['body', 'shade']) {
      const { canvas: picture, left, top, bare } = shot(pawns, part);
      const foot = camera.toScreen(0, 0, 0);
      out[part] = { canvas: picture, left: left / ratio - foot.x, top: top / ratio - foot.y, width: picture.width / ratio, height: picture.height / ratio };
      if (part === 'body') out.bare = bare;
    }
    return out;
  }

  /** Фигура без тела, с одной тенью, никому не нужна: рисуем ещё раз, в новой мастерской. */
  return function order(parts, how) {
    let out = null;
    for (let k = 1; k <= TRIES; k++) {
      plain = k === TRIES;
      try {
        out = shoot(parts, how);
      } catch (error) {
        if (plain) throw error;
        console.warn(error.message);
        out = null;
      }
      if (out && !out.bare) break;
      close(); // возьмём новую
    }
    if (plain) close(); // следующую снова попробуем нарисовать красиво
    plain = false;
    return out;
  };
}
