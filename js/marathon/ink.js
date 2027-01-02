// Чернила «Художника»: одна и та же линия на телефоне и на телевизоре. Рисунок — цепочка точек,
// каждая — четыре знака: x и y от 0 до 255, по две цифры. Между ними бывают особые знаки: палец
// оторвали и лист стёрли.

import { steady } from '../power.js';

export const LIFT = '....'; // палец оторвали
export const WIPE = '----'; // всё стереть
export const FULL = 255;

const hex = (v) => Math.min(FULL, Math.max(0, Math.round(v))).toString(16).padStart(2, '0');

export const dot = (x, y) => hex(x * FULL) + hex(y * FULL);

/** Лист: add(знак) — нарисовать следующую точку. */
export function createInk(canvas, color, thick = 0.02) {
  const pen = steady(canvas); // рисунок копится, заново его взять неоткуда
  let last = null; // прошлая точка…
  let middle = null; // …и середина прошлого отрезка: линия идёт через середины и поэтому гладкая

  function add(sign) {
    if (sign === WIPE) {
      pen.clearRect(0, 0, canvas.width, canvas.height);
      last = null;
      return;
    }
    if (sign === LIFT) {
      if (last && middle) {
        pen.beginPath();
        pen.moveTo(...middle);
        pen.lineTo(...last);
        pen.stroke();
      }
      last = null;
      return;
    }
    const size = canvas.width / FULL, next = [parseInt(sign.slice(0, 2), 16) * size, parseInt(sign.slice(2), 16) * size];
    pen.strokeStyle = pen.fillStyle = color;
    pen.lineWidth = canvas.width * thick;
    pen.lineCap = pen.lineJoin = 'round';
    pen.beginPath();
    if (!last) {
      pen.arc(next[0], next[1], pen.lineWidth / 2, 0, 7);
      pen.fill();
      middle = next;
    } else {
      const half = [(last[0] + next[0]) / 2, (last[1] + next[1]) / 2];
      pen.moveTo(...middle);
      pen.quadraticCurveTo(last[0], last[1], half[0], half[1]);
      pen.stroke();
      middle = half;
    }
    last = next;
  }

  return { add };
}
