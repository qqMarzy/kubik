// Пульт: всё, что касается звука в самом браузере, — включить, свести вместе, выключить.
//
// Браузер не даёт странице звучать, пока человек сам не нажмёт на неё, поэтому пульт
// просыпается от первого касания, а на телевизоре — от кнопки ОК на пульте.

import { room } from './tones.js';
import { order, take } from './stock.js';

const Context = window.AudioContext || window.webkitAudioContext;

let ctx = null;
let mains = null; // { effects, music, echo, musicEcho }: куда подключаются звуки
let asked = -1e9; // когда последний раз просили проснуться
const sounding = new Set(); // звуки игры, которые ещё не отзвучали: их можно оборвать
const playing = new Set(); // и ноты ансамбля
const watchers = [];

/** Плавно, без щелчка, довести громкость до value за time секунд. */
function fade({ gain }, value, time) {
  gain.cancelScheduledValues(ctx.currentTime);
  gain.setTargetAtTime(value, ctx.currentTime, time / 3);
}

/** Значение сразу, без плавного подъёма, как делали старые браузеры. */
const fix = (param, value) => param.setValueAtTime(value, ctx.currentTime);

/** До 0,6 не трогаем, а выше мягко прижимаем: шесть кубиков разом не перегрузят динамик. */
function limit() {
  const shaper = ctx.createWaveShaper();
  const curve = new Float32Array(2049);
  for (let i = 0; i < curve.length; i++) {
    const x = (i / 1024 - 1) * 2, far = Math.abs(x);
    curve[i] = far < 0.6 ? x : Math.sign(x) * (0.6 + 0.38 * Math.tanh((far - 0.6) / 0.38));
  }
  shaper.curve = curve;
  return shaper;
}

function build() {
  const knob = (value, to) => {
    const node = ctx.createGain();
    fix(node.gain, value);
    node.connect(to);
    return node;
  };
  const shaper = limit();
  shaper.connect(ctx.destination);
  const out = knob(0.5, shaper); // кривая рассчитана на сигнал до двух
  const hall = ctx.createConvolver();
  hall.normalize = false;
  hall.connect(out);
  mains = { hall, effects: knob(1, out), echo: knob(1, hall), music: knob(0, out), musicEcho: knob(0, hall) };
  // Отзвук считается под частоту этого устройства. Пока он не готов, звуки просто суше.
  ['room-left', 'room-right'].forEach((name) => order(name, ctx.sampleRate, room));
}

function furnish() {
  const [left, right] = [take('room-left'), take('room-right')];
  if (!left || !right || mains.hall.buffer) return;
  const buffer = ctx.createBuffer(2, left.data.length, left.rate);
  [left, right].forEach(({ data }, i) => buffer.getChannelData(i).set(data));
  mains.hall.buffer = buffer;
}

/** Поставить звук левее или правее и отдать часть в отзвук. */
function place(node, pan, wet, dry, hall) {
  let output = node;
  if (pan && ctx.createStereoPanner) {
    output = ctx.createStereoPanner();
    fix(output.pan, pan);
    node.connect(output);
  }
  output.connect(dry);
  const echo = ctx.createGain();
  fix(echo.gain, wet);
  output.connect(echo);
  echo.connect(hall);
}

function changed() {
  watchers.forEach((fn) => fn());
}

export const desk = {
  /** Часы пульта, секунды. */
  get now() {
    return ctx ? ctx.currentTime : 0;
  },

  /** Слышно ли сейчас что-нибудь. */
  get live() {
    return Boolean(ctx) && ctx.state === 'running';
  },

  /** Умеет ли этот браузер звучать вообще. */
  able: Boolean(Context),

  /** Проснуться. Браузер разрешит это только в ответ на касание или кнопку. */
  wake() {
    if (!desk.able || document.visibilityState !== 'visible') return;
    if (!ctx) {
      try {
        ctx = new Context();
        build();
      } catch (e) {
        // Без звука играть можно, а из-за него игра ломаться не должна.
        console.warn(e);
        ctx = null;
        desk.able = false;
        return;
      }
      ctx.onstatechange = changed;
    }
    if (ctx.state === 'running') return;
    asked = Date.now();
    const woke = ctx.resume();
    if (woke && woke.catch) woke.catch(() => {});
  },

  /** Страницу спрятали: всё замолкает, а недоигранные звуки игры уже не нужны. */
  sleep() {
    desk.hush();
    if (ctx && ctx.state === 'running') ctx.suspend();
  },

  /** Оборвать звуки игры. */
  hush() {
    sounding.forEach(({ source }) => source.stop());
    sounding.clear();
  },

  /** Громкость музыки: 1 — обычная, 0 — молчит. */
  level(value, time) {
    if (!ctx) return;
    fade(mains.music, value, time);
    fade(mains.musicEcho, value, time);
  },

  /** Музыка замолкает на time секунд и возвращается. sag — ноты ещё и сползают вниз, как у севшей батарейки. */
  pause(time, sag, value) {
    if (!ctx) return;
    const { currentTime } = ctx;
    desk.level(0, sag ? 0.6 : 0.35);
    [mains.music, mains.musicEcho].forEach(({ gain }) => gain.setTargetAtTime(value, currentTime + time - 0.05, 0.12));
    playing.forEach(({ source, start }) => {
      if (sag) source.playbackRate.setTargetAtTime(source.playbackRate.value * 0.45, currentTime, 0.2);
      source.stop(Math.max(start, currentTime + time - 0.1));
    });
  },

  /** Место для инструмента: громкость, где он стоит и сколько от него отзвука. */
  strip({ gain, pan, room: wet }) {
    const input = ctx.createGain();
    fix(input.gain, gain);
    place(input, pan, wet, mains.music, mains.musicEcho);
    return input;
  },

  /**
   * Сыграть звук из запаса. at — когда по часам пульта; rate — во сколько раз быстрее, а
   * значит и выше; hold — через сколько секунд заглушить; strip — инструмент ансамбля, без
   * него это звук игры: у него своё место pan и отзвук wet. Возвращает, чем его оборвать.
   */
  play(sample, { at = 0, gain = 1, rate = 1, hold = 0, strip = null, pan = 0, wet = 0.1 }) {
    if (!sample || !ctx) return null;
    if (ctx.state !== 'running' && Date.now() - asked > 600) return null; // ещё не разрешили — не копим
    if (!sample.buffer) {
      sample.buffer = ctx.createBuffer(1, sample.data.length, sample.rate);
      sample.buffer.getChannelData(0).set(sample.data);
      sample.data = null; // дальше хватит и копии внутри пульта
    }
    furnish();
    const start = Math.max(at, ctx.currentTime);
    const source = ctx.createBufferSource(), volume = ctx.createGain();
    source.buffer = sample.buffer;
    fix(source.playbackRate, rate);
    fix(volume.gain, gain);
    source.connect(volume);
    if (hold) volume.gain.setTargetAtTime(0, start + hold, 0.06);
    if (strip) volume.connect(strip);
    else place(volume, pan, wet, mains.effects, mains.echo);
    source.start(start);
    if (hold) source.stop(start + hold + 0.45);
    const voice = { source, start }, group = strip ? playing : sounding;
    group.add(voice);
    source.onended = () => group.delete(voice);
    return voice;
  },

  /** Звук включился, уснул или прервался звонком. */
  watch: (fn) => watchers.push(fn),
};
