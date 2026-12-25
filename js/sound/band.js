// Ансамбль: берёт такты из tune.js и играет их на пульте, загадывая на полсекунды вперёд.

import { CRISP, WARM, bass, bell, brush, hat, keys, kick, pad, shaker, snap } from './tones.js';
import { TEMPO, createTune } from './tune.js';
import { order, take } from './stock.js';

const STEP = 60 / TEMPO / 4; // шестнадцатая часть такта, секунд
const SWING = 0.26; // нечётные шаги чуть опаздывают: от этого музыка качается
const AHEAD = 0.5; // на столько вперёд ноты уже отданы: картинка может и подвиснуть

// Кто как громко играет, где стоит (−1 слева, 1 справа) и сколько от него отзвука комнаты.
// notes — какие ноты заготовлены; остальные берутся от ближайшей, чуть быстрее или медленнее.
const PLAYERS = {
  keys: { gain: 0.065, pan: -0.18, room: 0.3, make: keys, rate: WARM, notes: [51, 54, 57, 60, 63, 66] },
  pad: { gain: 0.03, pan: 0, room: 0.4, make: pad, rate: WARM, notes: [52, 56, 60, 64] },
  bell: { gain: 0.095, pan: 0.25, room: 0.5, make: bell, rate: WARM, notes: [68, 71, 74, 77, 80, 83, 86] },
  bass: { gain: 0.3, pan: 0, room: 0.05, make: bass, rate: WARM, notes: [32, 35, 38, 41, 44, 48] },
  kick: { gain: 0.21, pan: 0, room: 0.04, make: kick, rate: CRISP },
  brush: { gain: 0.25, pan: 0.08, room: 0.35, make: brush, rate: CRISP },
  hat: { gain: 0.2, pan: 0.22, room: 0.15, make: hat, rate: CRISP },
  shaker: { gain: 0.11, pan: -0.35, room: 0.2, make: shaker, rate: CRISP },
  snap: { gain: 0.19, pan: -0.1, room: 0.6, make: snap, rate: CRISP },
};

/** Чем сыграть ноту: ближайшая заготовленная и во сколько раз её ускорить. */
export function near(voice, note) {
  const { notes = [0] } = PLAYERS[voice];
  const base = notes.reduce((a, b) => (Math.abs(b - note) < Math.abs(a - note) ? b : a));
  return { sample: take(voice + base), rate: note ? 2 ** ((note - base) / 12) : 1 };
}

/** Заготовить инструменты. */
export function tuneUp() {
  Object.keys(PLAYERS).forEach((voice) => {
    const { make, rate, notes = [0] } = PLAYERS[voice];
    notes.forEach((note) => order(voice + note, rate, (r) => make(r, note)));
  });
}

/** desk — пульт из desk.js; random — для проверки, чтобы сыграть одно и то же дважды. */
export function createBand(desk, random = Math.random) {
  const tune = createTune(random);
  const strips = {};
  let mood = 0;
  let bar = null; // текущий такт: списки нот для каждого настроения
  let beat = 0; // какая его доля следующая
  let start = 0; // когда он начался
  let silent = 0; // до какого времени ансамбль молчит
  let timer = 0;

  function play([step, voice, note, gain, hold]) {
    const { sample, rate } = near(voice, note);
    if (!sample) return;
    if (!strips[voice]) strips[voice] = desk.strip(PLAYERS[voice]);
    const late = Math.round(step) % 2 ? SWING : 0;
    desk.play(sample, {
      at: start + (step + late) * STEP + random() * 0.007,
      gain,
      rate: note ? rate : 0.96 + 0.08 * random(),
      hold: hold * STEP,
      strip: strips[voice],
    });
  }

  /** Отдаём пульту доли, до которых осталось меньше полусекунды. */
  function ahead() {
    if (desk.now + AHEAD < silent) return;
    if (start + beat * 4 * STEP < desk.now) bar = null; // отстали: начинаем с нового такта
    for (;;) {
      if (!bar || beat === 4) {
        start = bar ? start + 16 * STEP : Math.max(desk.now + 0.08, silent);
        beat = 0;
        bar = tune.bar(mood);
      }
      if (start + beat * 4 * STEP > desk.now + AHEAD) return;
      bar[mood].filter(([step]) => Math.floor(step / 4) === beat).forEach(play);
      beat++;
    }
  }

  return {
    get playing() {
      return Boolean(timer);
    },

    start() {
      if (timer) return;
      bar = null;
      ahead();
      timer = setInterval(ahead, 110);
    },

    stop() {
      clearInterval(timer);
      timer = 0;
    },

    /** Помолчать time секунд и начать с нового такта. */
    rest(time) {
      bar = null;
      silent = desk.now + time;
    },

    /** Настроение от 0 до 3, см. tune.js. Меняется с ближайшей доли. */
    set mood(next) {
      mood = next;
    },
    get mood() {
      return mood;
    },
  };
}
