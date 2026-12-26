// Ансамбль: берёт такты из tune.js и играет их записями настоящих инструментов, загадывая на
// полсекунды вперёд.

import { createTune } from './tune.js';
import { cast } from './themes.js';
import { bring, tape } from './stock.js';

const AHEAD = 0.6; // на столько вперёд ноты уже отданы: картинка может и подвиснуть
const REST = 1.2; // секунд тишины, прежде чем заиграет новая тема

// Кто как громко играет, где сидит (−1 слева, 1 справа), насколько широк (низкие ноты левее,
// высокие правее), сколько от него отзвука комнаты и за сколько секунд гаснет отпущенная нота.
const PLAYERS = {
  piano: { gain: 0.5, pan: -0.1, wide: 0.3, room: 0.3, damp: 0.16 },
  tines: { gain: 0.32, pan: -0.08, wide: 0.25, room: 0.32, damp: 0.14 },
  nylon: { gain: 0.42, pan: -0.16, wide: 0.12, room: 0.26, damp: 0.09 },
  arch: { gain: 0.42, pan: -0.15, wide: 0.1, room: 0.28, damp: 0.1 },
  vibes: { gain: 0.13, pan: 0.24, wide: 0.15, room: 0.45, damp: 0.25 },
  marimba: { gain: 0.2, pan: 0.2, wide: 0.15, room: 0.35, damp: 0.2 },
  kalimba: { gain: 0.46, pan: 0.22, wide: 0.12, room: 0.38, damp: 0.2 },
  harp: { gain: 0.3, pan: 0.24, wide: 0.2, room: 0.42, damp: 0.3 },
  pizz: { gain: 0.42, pan: -0.12, wide: 0.2, room: 0.34, damp: 0.2 },
  bass: { gain: 0.6, pan: 0, room: 0.06, damp: 0.07 },
  tap: { gain: 0.42, pan: 0.06, room: 0.3 },
  stir: { gain: 0.16, pan: 0.1, room: 0.3 },
  foot: { gain: 0.3, pan: 0.18, room: 0.2 },
  hat: { gain: 0.36, pan: 0.2, room: 0.2 },
  ride: { gain: 0.32, pan: 0.22, room: 0.3 },
  kick: { gain: 0.5, pan: 0, room: 0.08 },
  down: { gain: 0.34, pan: -0.26, room: 0.2 },
  up: { gain: 0.5, pan: -0.26, room: 0.2 },
};

// Насколько слышен каждый голос при каждом настроении, см. sound.js. Когда на кону много, музыка
// не громче, а собраннее: напевы уходят, появляется ровный пульс.
const MOODS = [
  { comp: 0.95, bass: 0.8, beat: 0.6, air: 1, pulse: 0 },
  { comp: 1, bass: 1, beat: 1, air: 0.9, pulse: 0 },
  { comp: 0.92, bass: 1.05, beat: 1.1, air: 0.3, pulse: 0.8 },
  { comp: 0.5, bass: 0.9, beat: 0.35, air: 0, pulse: 1 },
];
const DRIFT = 0.16; // за долю такта голос меняет громкость не больше чем на столько

/** desk — пульт из desk.js; random — для проверки, чтобы сыграть одно и то же дважды. */
export function createBand(desk, random = Math.random) {
  const tune = createTune(random);
  const strips = {};
  const levels = Object.assign({}, MOODS[0]);
  const recent = {}; // какая нота и какая запись звучали последними у каждого инструмента
  let mood = 0;
  let lively = 0; // сколько последних тактов в игре было напряжённо: тогда и темы нужны поживее
  let bar = null; // текущий такт
  let beat = 0; // какая его доля следующая
  let start = 0; // когда он начался
  let silent = 0; // до какого времени ансамбль молчит
  let timer = 0;

  /** Место за пультом: у широких инструментов их три, по высоте ноты. */
  function strip(who, note) {
    const { wide } = PLAYERS[who], side = wide ? (note < 58 ? -1 : note < 67 ? 0 : 1) : 0, key = who + side;
    if (!strips[key]) strips[key] = desk.strip(Object.assign({}, PLAYERS[who], { pan: PLAYERS[who].pan + side * (wide || 0) }));
    return strips[key];
  }

  /** Чем сыграть ноту: ближайшая запись. Если нота повторяется, берём другую: два одинаковых звука подряд выдают машину. */
  function record(who, note) {
    const found = tape(who) || tape('beat');
    if (!found) return null;
    const fits = tape(who) ? found.notes : found.notes.filter((one) => one.note === who);
    const far = (one) => (note ? Math.abs(one.note - note) : 0), least = Math.min(...fits.map(far));
    const last = recent[who], again = last && last.note === note;
    let near = fits.filter((one) => far(one) <= least + (again ? 1.5 : 0));
    if (near.length > 1 && last) near = near.filter((one) => one !== last.one);
    const one = near[Math.floor(random() * near.length)];
    recent[who] = { note, one };
    return { sample: found, one, rate: note ? 2 ** ((note - one.note) / 12) : 0.97 + 0.06 * random() };
  }

  /** Слабые восьмые чуть опаздывают: от этого музыка качается. */
  function late(at) {
    const { swing, beat: size } = bar;
    if (!swing || size !== 4) return at;
    const whole = Math.floor(at / 4) * 4, part = at - whole;
    return whole + (part < 2 ? (part * (2 + swing)) / 2 : 2 + swing + ((part - 2) * (2 - swing)) / 2);
  }

  function play({ at, who, note, gain, hold, layer }) {
    const loud = gain * levels[layer] * bar.theme.gain;
    if (loud < 0.02) return;
    const found = record(who, note);
    if (!found) return;
    const { sample, one, rate } = found;
    desk.play(sample, {
      at: start + late(at) * bar.step + random() * 0.008,
      offset: one.at,
      length: one.length,
      gain: loud,
      rate,
      hold: hold * bar.step,
      damp: PLAYERS[who].damp,
      swell: who === 'stir',
      strip: strip(who, note),
    });
  }

  /** Отдаём пульту доли, до которых осталось меньше полусекунды. */
  function ahead() {
    if (!desk.live || desk.now + AHEAD < silent) return;
    if (bar && start + beat * bar.beat * bar.step < desk.now) bar = null; // отстали: начинаем с нового такта
    for (;;) {
      if (!bar || beat * bar.beat >= bar.steps) {
        // Инструменты следующей темы едут заранее, а без нынешних не начинаем вовсе.
        const ready = bring(cast(tune.theme));
        if (ready) bring(cast(tune.coming));
        if (!ready) return;
        start = bar ? start + bar.steps * bar.step : Math.max(desk.now + 0.1, silent);
        beat = 0;
        lively = Math.max(0, Math.min(24, lively + (mood > 1 ? 2 : -1)));
        bar = tune.bar(lively > 8);
      }
      if (start + beat * bar.beat * bar.step > desk.now + AHEAD) return;
      Object.keys(levels).forEach((layer) => {
        const gap = MOODS[mood][layer] - levels[layer];
        levels[layer] += Math.sign(gap) * Math.min(Math.abs(gap), DRIFT);
      });
      const from = beat * bar.beat;
      bar.notes.filter(({ at }) => at >= from && at < from + bar.beat).forEach(play);
      beat++;
    }
  }

  return {
    get playing() {
      return Boolean(timer);
    },

    /** На сколько полутонов сдвинуть звуки игры, чтобы они были в тон музыке. */
    get key() {
      return timer && bar ? bar.theme.key : 0;
    },

    /** Что играет: для проверок. */
    get theme() {
      return tune.theme;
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

    /** Помолчать time секунд и начать с другой темы. */
    rest(time) {
      bar = null;
      silent = desk.now + time + REST;
      tune.skip(lively > 8);
    },

    /** Настроение от 0 до 3, см. sound.js. Меняется плавно, за несколько долей. */
    set mood(next) {
      mood = next;
    },
    get mood() {
      return mood;
    },
  };
}
