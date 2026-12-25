// Рисует кубики и их тени на прозрачном холсте поверх страницы. Под холстом может
// лежать что угодно (фон, цифры, поле мини-игры): тень ляжет на это сама.
//
// Обычно рисует WebGL (brush-gl.js). Но игру открывают и на телевизорах, а они бывают
// слабые: если кадры идут рывками, холст становится мельче, а потом за дело берётся
// простая кисть (brush-flat.js). Она же работает там, где WebGL 2 нет совсем.

import { createCamera } from './camera.js';
import { createGlBrush } from './brush-gl.js';
import { createFlatBrush } from './brush-flat.js';

const LEVELS = [ // от красивого к лёгкому: какая кисть и во сколько раз мельче холст
  { gl: true, ratio: 1 },
  { gl: true, ratio: 0.62 },
  { gl: true, ratio: 0.42 },
  { gl: false, ratio: 1 },
  { gl: false, ratio: 0.6 },
];
const FLAT = 3;
const SLOW = 27; // мс на кадр: дольше — уже заметны рывки
const LOOK = 20; // по стольким кадрам подряд судим о скорости…
const ENOUGH = 450; // …а если за столько мс их и восьми не набралось, то всё и так ясно
const START = 2500; // пока страница загружается, рывки не считаются
const PIXELS = 4.6e6; // больше на холсте не нужно даже на 4K-телевизоре
const HOPE = 1200; // столько ждём, что браузер вернёт отобранную видеопамять

const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255);

/** palette — цвета: table, shade, wave, body, pip, one. */
export function createRenderer(canvas, palette) {
  const colors = {};
  Object.keys(palette).forEach((name) => (colors[name] = hex(palette[name])));
  const camera = createCamera();
  let size = { width: 1, height: 1, bleed: 0 };
  let level = 0;
  let brush = null;
  let rescue = 0;
  let onRestore = () => {};

  // ---------- Кисть ----------

  function take() {
    if (LEVELS[level].gl) {
      try {
        brush = createGlBrush(canvas, camera, colors, { onLost, onBack });
        return;
      } catch (error) {
        console.warn(error.message);
        level = FLAT;
        renew(); // после неудачной попытки этот холст для 2D может не подойти
      }
    }
    brush = createFlatBrush(canvas, camera, colors);
  }

  /** Видеопамять отобрали. Обычно её скоро возвращают, а если нет — берём простую кисть. */
  function onLost() {
    clearTimeout(rescue);
    rescue = setTimeout(() => {
      if (document.visibilityState !== 'visible') onLost();
      else onBack(new Error('Видеопамять не вернулась'));
    }, HOPE);
  }

  function onBack(error) {
    clearTimeout(rescue);
    if (error && LEVELS[level].gl) {
      console.warn(error.message);
      setLevel(FLAT);
    }
    onRestore();
  }

  /** Новый пустой холст на месте старого: сменить кисть на прежнем нельзя. */
  function renew() {
    const next = canvas.cloneNode(false);
    if (canvas.parentNode) canvas.parentNode.replaceChild(next, canvas);
    canvas = next;
  }

  function fit() {
    const { width, height, bleed } = size;
    const full = Math.min(window.devicePixelRatio || 1, 3, Math.sqrt(PIXELS / (width * (height + bleed * 2))));
    camera.resize({ width, height, bleed, ratio: full * LEVELS[level].ratio });
    if (canvas.width !== camera.width) canvas.width = camera.width;
    if (canvas.height !== camera.height) canvas.height = camera.height;
  }

  function setLevel(next) {
    const other = LEVELS[next].gl !== LEVELS[level].gl;
    level = next;
    if (other) {
      if (brush.close) brush.close();
      renew();
      take();
    }
    fit();
  }

  // ---------- Не идут ли кадры рывками ----------

  let last = 0;
  let total = 0;
  let skip = 0;
  let before = 0; // сколько длился кадр до последнего упрощения
  let settled = false;
  const gaps = [];

  function watch() {
    if (settled) return;
    const now = performance.now(), gap = now - last;
    if (gap < 4) return; // второй раз за тот же кадр
    last = now;
    if (gap > 250 || now < START) { // между анимациями была пауза
      gaps.length = total = 0;
      skip = 2;
      return;
    }
    if (skip-- > 0) return;
    gaps.push(gap);
    total += gap;
    if (gaps.length < LOOK && (gaps.length < 8 || total < ENOUGH)) return;
    const typical = gaps.sort((a, b) => a - b)[gaps.length >> 1];
    gaps.length = total = 0;
    if (before && typical > before * 0.85) {
      // Проще рисовать не помогло: значит, кадры редкие не из-за нас (например, экономия заряда).
      settled = true;
      setLevel(level - 1);
    } else if (typical > SLOW && level < LEVELS.length - 1) {
      before = typical;
      skip = 4;
      setLevel(level + 1);
    } else before = 0;
  }

  take();

  return {
    aim: camera.aim,
    spotAt: camera.spotAt,
    toScreen: camera.toScreen,
    fits: camera.fits,

    resize(next) {
      size = next;
      fit();
    },

    /**
     * dice — кубики { x, y, z, rot, size, squash, dim, blur }, blur — что кубик
     * сделал за время кадра { x, y, z, axis, angle };
     * waves и marks — светлые линии под тенью и поверх неё:
     * { x, z, radius, width, color, power, square, angle }.
     */
    draw({ dice, waves = [], marks = [] }) {
      watch();
      brush.draw({ dice, waves, marks });
    },

    /** Видеопамять вернулась, нужно перерисовать. */
    onRestore: (fn) => (onRestore = fn),

    /** Как сейчас рисуем: 0 — в полную силу, 3 и больше — простой кистью. */
    get level() {
      return level;
    },
  };
}
