// Запас готовых звуков. Считать звук в ту секунду, когда он нужен, поздно, поэтому всё
// готовится заранее, по одному и пока браузеру нечем заняться: иначе на телевизоре
// дёргалась бы картинка. Здесь же — ленты с записями инструментов: их скачивают, когда до
// них дойдёт очередь в музыке.

import { KIT, MARK } from './kit.js';

const shelf = {};
const queue = [];
let busy = false;

const idle = (fn) => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 400 }) : setTimeout(fn, 16));

function cook() {
  const next = queue.shift();
  if (!next) {
    busy = false;
    return;
  }
  next();
  idle(cook);
}

/** Заказать звук: make(rate) вернёт отсчёты, rate — сколько их в секунду. */
export function order(name, rate, make) {
  queue.push(() => (shelf[name] = { data: make(rate), rate, buffer: null }));
  if (!busy) {
    busy = true;
    idle(cook);
  }
}

/** Готовый звук или undefined, если до него ещё не дошла очередь. */
export const take = (name) => shelf[name];

// ---------- Ленты ----------

const AGAIN = 20000; // мс: через столько пробуем скачать ещё раз, если не вышло
const tapes = {}; // { buffer, notes } — готовая лента, null — ещё едет
const decoders = {};

/** Расшифровать ленту в её собственной частоте: в частоте пульта она заняла бы вдвое больше памяти. */
function decode(data, rate) {
  if (!decoders[rate]) {
    const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    try {
      decoders[rate] = new Offline(1, 1, rate);
    } catch (e) {
      decoders[rate] = new Offline(1, 1, 44100); // старый айфон других не умеет
    }
  }
  return new Promise((done, fail) => decoders[rate].decodeAudioData(data, done, fail));
}

async function load(name) {
  const { rate, notes } = KIT[name];
  const response = await fetch(`music/${name}.mp3`);
  if (!response.ok) throw new Error(`${name}: ${response.status}`);
  const buffer = await decode(await response.arrayBuffer(), rate), start = buffer.getChannelData(0).subarray(0, Math.round(buffer.sampleRate * 0.19));
  let click = 0;
  for (let i = 0; i < start.length; i++) if (Math.abs(start[i]) > Math.abs(start[click])) click = i;
  const shift = click / buffer.sampleRate - MARK;
  tapes[name] = { buffer, notes: notes.map(([note, at, length]) => ({ note, at: at + shift, length })) };
}

/** Привезти ленты names, если их ещё нет. Вернёт, все ли уже здесь. */
export function bring(names) {
  names.forEach((name) => {
    if (name in tapes) return;
    tapes[name] = null;
    load(name).catch(() => setTimeout(() => delete tapes[name], AGAIN)); // без музыки играть можно
  });
  return names.every((name) => tapes[name]);
}

/** Лента инструмента: { buffer, notes: [{ note, at, length }] }. */
export const tape = (name) => tapes[name];
