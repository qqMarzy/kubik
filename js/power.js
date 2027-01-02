// Сколько графики по силам этому устройству. Телефоны и телевизоры отличаются в десятки раз, а браузер о своей скорости не
// расскажет. Поэтому меряем настоящие кадры, пока на экране что-то движется, и сами выбираем уровень:
//   FULL  — всё как задумано: фигуры и холсты в полную чёткость;
//   EASY  — холсты чуть мельче, с другого конца комнаты разницы не видно. С этого начинает телевизор;
//   LIGHT — самое простое: мельче холсты, вдвое меньше конфетти, фигуры без теней.
// Тяжело — упрощаем за пару секунд. Полминуты легко — пробуем богаче, а если не вышло, до завтра больше не пробуем.
//
// Кубики судят о себе сами и похожим способом, см. dice/render.js: у них своя лестница из шести ступеней.

import { memory } from './memory.js';

export const FULL = 0, EASY = 1, LIGHT = 2;

/**
 * Перо холста, который живёт в обычной памяти, а не в видеокарте. Нужен там, где рисуют один раз, а смотрят долго: видеокарта,
 * когда ей тесно, свои холсты забывает, молча и насовсем, и фигура пропала бы до следующей перемены экрана. Картинку с холста
 * WebGL переносить на такой только через getImageData и putImageData: после drawImage браузер и его отдаёт видеокарте.
 */
export const steady = (canvas) => canvas.getContext('2d', { willReadFrequently: true });

const HEART = 16.5; // мс: чаще шестидесяти кадров в секунду нам не нужно
const LOOK = 60; // по стольким кадрам подряд судим о скорости
const HEAVY = 1.4, FINE = 1.12; // во сколько раз кадр дольше положенного, когда устройству тяжело и когда легко
const TWICE = 2; // столько раз подряд должно быть тяжело…
const PROVEN = 25; // …и столько — легко: это почти полминуты движения
const GAP = 250; // мс: дольше кадра не бывает, значит, на экране просто ничего не двигалось
const WARM = 6000; // мс: пока страница загружается, рывки не в счёт
const KEEP = 24 * 60 * 60 * 1000; // столько помним, на чём остановились
const IDLE = 20; // по стольким пустым кадрам узнаём, сколько их показывает сам экран

let level = FULL;
let best = FULL; // богаче этого сегодня уже пробовали, и не вышло
let beat = 1000 / 60; // мс между кадрами у самого экрана: бывает и 33, если телефон бережёт заряд
let last = 0;
let gaps = [];
let hard = 0, easy = 0; // сколько раз подряд было тяжело и легко
let tried = false; // только что стали богаче, и ещё не ясно, по силам ли это

function set(next) {
  if (next > level && tried) best = next;
  tried = next < level;
  level = next;
  hard = easy = 0;
  memory.write('power', { level, best, time: Date.now() });
  show();
}

/** Что убирает css, см. «Слабое устройство» в marathon.css. */
const show = () => document.documentElement.classList.toggle('frugal', level === LIGHT);

/** Сколько обычно проходит между кадрами. Самый долгий не в счёт: одна заминка бывает и не из-за рисования. */
function typical(list) {
  const sorted = list.slice().sort((a, b) => a - b);
  return sorted.slice(0, -1).reduce((sum, gap) => sum + gap, 0) / (sorted.length - 1);
}

function judge() {
  const slow = typical(gaps) / Math.max(HEART, beat);
  gaps = [];
  hard = slow > HEAVY ? hard + 1 : 0;
  easy = slow < FINE ? easy + 1 : 0;
  if (hard >= TWICE && level < LIGHT) set(level + 1);
  else if (easy >= PROVEN) {
    tried = false;
    if (level > best) set(level - 1);
    easy = 0;
  }
}

/** Как часто показывает кадры сам экран, когда рисовать нечего. Берём лучшее из нескольких раз: вдруг страница как раз занята. */
function listen(times, first = true) {
  let before = 0;
  const list = [], step = (now) => {
    if (before) list.push(now - before);
    before = now;
    if (list.length < IDLE) {
      requestAnimationFrame(step);
      return;
    }
    const middle = list.sort((a, b) => a - b)[IDLE >> 1];
    beat = first ? middle : Math.min(beat, middle);
    if (times > 1) setTimeout(listen, WARM, times - 1, false);
  };
  requestAnimationFrame(step);
}

export const power = {
  /** Страница открылась. tv — это телевизор: экран у него большой, а видеокарта слабее, чем в телефоне. */
  start(tv) {
    const known = memory.read('power'), fits = (value) => [FULL, EASY, LIGHT].includes(value);
    if (known && Date.now() - known.time < KEEP && fits(known.level) && fits(known.best)) ({ level, best } = known);
    else level = tv ? EASY : FULL;
    show();
    setTimeout(listen, WARM / 2, 3);
  },

  get level() {
    return level;
  },

  /** Значение для нынешнего уровня: [полный, полегче, самый простой]. */
  pick: (values) => values[level],

  /** Очередной кадр чего-нибудь, что сейчас движется; now — время, с которым его позвал requestAnimationFrame. */
  tick(now) {
    const gap = now - last;
    last = now;
    if (gap < 4) return; // второй раз за тот же кадр
    if (gap > GAP || now < WARM) {
      gaps = [];
      return;
    }
    gaps.push(gap);
    if (gaps.length >= LOOK) judge();
  },
};
