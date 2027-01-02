// Рисует кубики и их тени на прозрачном холсте поверх страницы. Под холстом может
// лежать что угодно (фон, цифры, поле мини-игры): тень ляжет на это сама.
//
// Обычно рисует главная кисть (brush-gl.js). Но игру открывают и на телевизорах, а у них
// экран большой, а видеокарта слабая. Для них — быстрая кисть (brush-quick.js), картинка у
// неё такая же. Если и с ней кадры идут рывками, холст становится мельче, а потом за дело
// берётся простая кисть (brush-flat.js). Она же работает там, где WebGL 2 нет совсем.

import { createCamera } from './camera.js';
import { createGlBrush } from './brush-gl.js';
import { createQuickBrush } from './brush-quick.js';
import { createFlatBrush } from './brush-flat.js';
import { createStudio } from './portrait.js';
import { memory } from '../memory.js';
import { power } from '../power.js';

// От красивого к лёгкому: какая кисть, во сколько раз мельче холст и во сколько раз кадры
// могут быть длиннее положенного, прежде чем пора рисовать проще. Пока картинка почти не
// теряет, уступаем легко, а простую кисть берём, только когда иначе совсем никак.
const LEVELS = [
  { make: createGlBrush, ratio: 1, bear: 1.2 },
  { make: createQuickBrush, ratio: 1, bear: 1.2 },
  { make: createQuickBrush, ratio: 0.72, bear: 1.2 },
  { make: createQuickBrush, ratio: 0.5, bear: 2.2 },
  { make: createFlatBrush, ratio: 1, bear: 2.2 },
  { make: createFlatBrush, ratio: 0.6, bear: Infinity },
];
const QUICK = 1, FLAT = 4;
const BEAT = [16.5, 20.5]; // мс: экраны показывают от 60 кадров в секунду до 50, чаще нам не нужно
const LOOK = 24; // по стольким кадрам подряд судим о скорости…
const ENOUGH = 450; // …а если за столько мс их и восьми не набралось, то всё и так ясно
const START = 2500, WARM = 7000; // пока страница загружается, рывки не считаются; телевизор грузится дольше
const PIXELS = 4.6e6; // больше на холсте не нужно даже на 4K-телевизоре…
const MODEST = 2.1e6; // …а его видеокарте хватит и обычного Full HD
const HOPE = 1200; // столько ждём, что браузер вернёт отобранную видеопамять
const KEEP = 24 * 60 * 60 * 1000; // столько помним, какая кисть этому экрану по силам
const STILL = 400; // мс без новых кадров — кубики замерли
const LOOK_IN = 600; // мс: раз в столько телевизор проверяет, не потерялись ли картинки, а если всё стоит, ещё и рисует кадр заново
const PORTRAIT = { tv: [2, 1, 0.8], phone: [2, 1.5, 1] }; // точек в пикселе у готовых картинок фигур, см. power.js

const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255);

/**
 * palette — цвета: table, shade, wave, body, pip, one; tv — это телевизор;
 * onMove(да или нет) — кубики пришли в движение или всё замерло.
 */
export function createRenderer(canvas, palette, { tv = false, onMove = () => {} } = {}) {
  const colors = {};
  Object.keys(palette).forEach((name) => (colors[name] = hex(palette[name])));
  const camera = createCamera();
  let size = { width: 1, height: 1, bleed: 0 };
  const known = memory.read('brush');
  let level = known && Date.now() - known.time < KEEP && LEVELS[known.level] ? known.level : tv ? QUICK : 0;
  let brush = null;
  let rescue = 0;
  let onRestore = () => {};
  const shoot = createStudio(colors, () => level >= FLAT, tv);

  // ---------- Кисть ----------

  function take() {
    try {
      brush = LEVELS[level].make(canvas, camera, colors, { onLost, onBack });
    } catch (error) {
      if (level >= FLAT) throw error;
      console.warn(error.message);
      level = FLAT;
      renew(); // после неудачной попытки этот холст для 2D может не подойти
      take();
    }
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
    if (error && level < FLAT) {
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
    const full = Math.min(window.devicePixelRatio || 1, 3, Math.sqrt((tv ? MODEST : PIXELS) / (width * (height + bleed * 2))));
    camera.resize({ width, height, bleed, ratio: full * LEVELS[level].ratio });
    if (canvas.width !== camera.width) canvas.width = camera.width;
    if (canvas.height !== camera.height) canvas.height = camera.height;
  }

  function setLevel(next) {
    const other = LEVELS[next].make !== LEVELS[level].make;
    level = next;
    memory.write('brush', { level, time: Date.now() });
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

  function watch(fresh) {
    if (settled) return;
    const now = performance.now(), gap = now - last;
    if (gap < 4) return; // второй раз за тот же кадр
    last = now;
    if (gap > 250 || now < (tv ? WARM : START)) {
      gaps.length = total = 0;
      skip = 2;
      return;
    }
    if (fresh || skip-- > 0) return; // между анимациями была пауза
    gaps.push(gap);
    total += gap;
    if (gaps.length < LOOK && (gaps.length < 8 || total < ENOUGH)) return;
    // Самый долгий кадр не в счёт: одна заминка могла случиться и не из-за рисования.
    gaps.sort((a, b) => a - b);
    const typical = (total - gaps[gaps.length - 1]) / (gaps.length - 1);
    const beat = Math.min(Math.max(gaps[Math.floor(gaps.length / 5)], BEAT[0]), BEAT[1]);
    gaps.length = total = 0;
    if (before && typical > before * 0.93) {
      // Проще рисовать не помогло: значит, кадры редкие не из-за нас (например, экономия заряда).
      settled = true;
      setLevel(level - 1);
    } else if (typical > beat * LEVELS[level].bear) {
      before = typical;
      skip = 4;
      setLevel(level + 1);
    } else before = 0;
  }

  // ---------- Картинка ----------

  let scene = { dice: [], pawns: [], waves: [], marks: [] };
  let later = 0;
  let moving = 0;
  let rest = 0;

  /** Кадр за кадром — это движение, а если их какое-то время нет, всё замерло. */
  function stir() {
    if (!moving) onMove(true);
    clearTimeout(moving);
    moving = setTimeout(() => {
      moving = 0;
      onMove(false);
    }, STILL);
  }

  const busy = () => [scene.dice, scene.pawns, scene.waves, scene.marks].some((list) => list.length);

  /**
   * Пока всё лежит, рисовать незачем: последний кадр и готовые картинки остаются надолго. Если телевизор, которому тесно в видеопамяти,
   * их испортит, кубиков и фишек не будет видно, одни тени, пока не сменится экран. Поэтому понемногу проверяем сами.
   */
  function lookIn() {
    rest = busy() ? setTimeout(lookIn, LOOK_IN) : 0;
    if (!rest || document.visibilityState !== 'visible') return;
    if (brush.check) brush.check();
    if (!moving && !later) later = requestAnimationFrame(show);
  }

  /**
   * Нарисовать; если кисть ещё не закончила наводить красоту, она продолжит в следующих кадрах. Пустой холст прячем: он во весь
   * экран, и видеокарта накладывала бы его на страницу в каждом кадре мини-игры.
   */
  function show() {
    let more = false;
    canvas.style.visibility = busy() ? '' : 'hidden';
    try {
      more = brush.draw(scene);
    } catch (error) {
      if (level >= FLAT) throw error;
      onBack(error); // видеокарта не поняла то, что понадобилось впервые: рисуем проще
    }
    later = more ? requestAnimationFrame(show) : 0;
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
     * сделал за время кадра { x, y, z, axis, angle }; pawns — фишки, см. pawns.js;
     * waves и marks — светлые линии под тенью и поверх неё:
     * { x, z, radius, width, color, power, square, angle };
     * fresh — это первый кадр нового движения.
     */
    draw({ dice, pawns = [], waves = [], marks = [], fresh = false }) {
      watch(fresh);
      stir();
      scene = { dice, pawns, waves, marks };
      cancelAnimationFrame(later);
      show();
      if (tv && !rest) rest = setTimeout(lookIn, LOOK_IN);
    },

    /** Готовые картинки фигуры, см. portrait.js. aim — камера: { unit, tilt, far }. */
    portrait: (parts, aim) => shoot(parts, Object.assign({ ratio: Math.min(window.devicePixelRatio || 1, power.pick(tv ? PORTRAIT.tv : PORTRAIT.phone)) }, aim)),

    /** Видеопамять вернулась, нужно перерисовать. */
    onRestore: (fn) => (onRestore = fn),

    /** Как сейчас рисуем: 0 — главной кистью, 1–3 — быстрой, дальше — простой. */
    get level() {
      return level;
    },
  };
}
