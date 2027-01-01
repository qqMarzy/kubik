// Звуки игры и музыка. Остальные файлы сообщают сюда, что случилось: кубики упали, очки
// забрали, ход перешёл, — а как это звучит, решается здесь.

import { CRISP, WARM, bass, bell, boom, brush, clack, drop, firework, flap, keys, knock, peg, sigh, splat, tap, whoosh } from './tones.js';
import { SCALE, pitch } from './tune.js';
import { createBand } from './band.js';
import { desk } from './desk.js';
import { order, take } from './stock.js';
import { memory } from '../memory.js';

const MUSIC = 0.66; // музыка тише кубиков: она фон
const HARD = 0.36; // удары сильнее этого звонче
const DAWN = 0.35; // за столько секунд браузер включает звук после первого касания

const random = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);

const on = Object.assign({ effects: true, music: true }, memory.read('sound'));
const band = createBand(desk);
const watchers = [];
let musical = false; // нужна ли музыка на этом экране, см. music()
let rung = []; // какие заготовки звучали последними: подряд не повторяем

// ---------- Заготовки ----------

const DROPS = [70, 76, 82];
const PEGS = [72, 79];
const VOICES = { // звонкие ноты событий и на какой высоте они заготовлены
  bell: [bell, [68, 71, 74, 77, 80, 83, 86]],
  keys: [keys, [51, 54, 57, 60, 63, 66]],
  bass: [bass, [32, 35, 38, 41, 44, 48]],
};
const CHEERS = { // реакции: какие ступени SCALE и через сколько секунд друг за другом
  laugh: [[5, 3, 5, 3, 5], 0.085],
  wow: [[1, 6], 0.1],
  sad: [[4, 3, 1], 0.17],
  cool: [[2, 5], 0.06],
  luck: [[0, 2, 4, 6, 7], 0.055],
};
const SIGHS = [
  [['E4', 0.17, 0.3], ['Eb4', 0.17, 0.3], ['D4', 0.17, 0.3], ['Db4', 0.75, 2]],
  [['G4', 0.26, 0.6], ['C4', 0.8, 3.5]],
];

/** Сделать все звуки заранее: сначала то, что понадобится раньше. */
function prepare() {
  const several = (name, count, rate, make) => {
    for (let i = 0; i < count; i++) order(name + i, rate, make);
  };
  several('big-hard', 3, CRISP, (rate) => knock(rate, 1, 2.1));
  several('big-soft', 3, CRISP, (rate) => knock(rate, 0.1, 2.1));
  several('tap', 2, CRISP, tap);
  several('hard', 6, CRISP, (rate) => knock(rate, 1));
  several('soft', 6, CRISP, (rate) => knock(rate, 0.1));
  several('clack', 5, CRISP, clack);
  several('whoosh', 2, CRISP, whoosh);
  several('flap', 4, CRISP, flap);
  DROPS.forEach((note) => order(`drop${note}`, CRISP, (rate) => drop(rate, note)));
  PEGS.forEach((note) => order(`peg${note}`, CRISP, (rate) => peg(rate, note)));
  Object.keys(VOICES).forEach((voice) => VOICES[voice][1].forEach((note) => order(voice + note, WARM, (rate) => VOICES[voice][0](rate, note))));
  order('brush', CRISP, brush);
  order('boom', WARM, boom);
  SIGHS.forEach((notes, k) => notes.forEach(([note, time, slide], i) => order(`sigh${k}${i}`, WARM, (rate) => sigh(rate, pitch(note), time, slide))));
  several('splat', 2, CRISP, splat);
  several('firework', 2, CRISP, firework);
}

/** Один из нескольких одинаковых звуков, но не тот, что только что был. */
function one(name, count) {
  const skip = rung.slice(count > 3 ? -2 : -1);
  const fresh = Array.from({ length: count }, (_, i) => name + i).filter((id) => !skip.includes(id));
  const id = fresh[Math.floor(Math.random() * fresh.length)];
  rung = rung.concat(id).slice(-2);
  return take(id);
}

/** Сыграть звук игры через after секунд; остальное — см. play в desk.js. */
const ring = (sample, { after = 0, ...how } = {}) => (on.effects ? desk.play(sample, { at: desk.now + after, ...how }) : null);

/** Нота, для которой есть заготовка name рядом: её чуть ускоряют или замедляют. И сдвигают в тон музыке. */
function tuned(name, notes, plain, how) {
  const note = plain + band.key, base = notes.reduce((a, b) => (Math.abs(b - note) < Math.abs(a - note) ? b : a));
  return ring(take(name + base), Object.assign({ rate: 2 ** ((note - base) / 12) }, how));
}
const chime = (note, after, gain, pan = 0) => tuned('drop', DROPS, note, { after, gain, pan });

const solo = (voice, note, after, gain, hold = 0) => tuned(voice, VOICES[voice][1], note, { after, gain, hold, wet: 0.3 });

// ---------- Музыка ----------

function tend() {
  const wanted = on.music && musical && desk.live;
  if (wanted && !band.playing) {
    band.start();
    desk.level(MUSIC, 2.5);
  } else if (!wanted && band.playing) {
    band.stop();
    desk.level(0, 0.4);
  }
}

/** Музыка замолкает на time секунд: сейчас прозвучит что-то поважнее. Дальше будет другая тема. */
function rest(time) {
  if (!band.playing) return;
  band.rest(time);
  desk.pause(time, MUSIC);
}

// ---------- События ----------

/** Где слышен звук, если на экране это место x пикселей от левого края. */
export const panAt = (x) => clamp((x / document.documentElement.clientWidth - 0.5) * 1.3, -0.65, 0.65);

export const sound = {
  /** Включены ли звуки и музыка: { effects, music }. */
  get on() {
    return Object.assign({}, on);
  },

  /** Умеет ли браузер звучать, но ждёт касания. */
  get locked() {
    return desk.able && (on.effects || on.music) && !desk.live;
  },

  /** Сообщать, когда звук включили, выключили или браузер его разрешил. */
  watch: (fn) => watchers.push(fn),

  turn(key, value) {
    on[key] = value;
    memory.write('sound', on);
    if (!on.effects) desk.hush();
    if (on.effects || on.music) desk.wake();
    tend();
    if (!on.effects && !on.music) desk.sleep();
    watchers.forEach((fn) => fn());
  },

  /** Попробовать зазвучать сразу: некоторые телевизоры разрешают это и без нажатия. */
  open() {
    if (on.effects || on.music) desk.wake();
  },

  /**
   * Нужна ли сейчас музыка. Она звучит там, где идёт игра: на приставке — только на телевизоре, а на телефоне — лишь когда играют
   * на нём самом. В меню и на джойстике её нет. Каким будет настроение, скажет сама игра, см. mood.
   */
  music(wanted) {
    musical = wanted;
    tend();
  },

  /** Настроение: 0 — ждём игроков, 1 — обычная игра, 2 — на кону много, 3 — очень много: остаются бас и тихий пульс. */
  set mood(level) {
    band.mood = level;
  },

  /**
   * Удары одного броска: { after — через сколько секунд, force — сила от 0 до 1, pan — где
   * на экране (−1…1), die — о другой кубик, big — большой }. Вернёт, как их оборвать.
   */
  racket(hits) {
    let voices = [];
    const strike = (late) => {
      voices = hits.filter(({ after }) => after > late).map(({ after, force, pan = 0, die = false, big = false }) => {
        const how = { after: after - late, pan };
        if (die) return ring(one('clack', 5), Object.assign(how, { gain: 0.4 * force ** 0.8, rate: random(0.9, 1.2) }));
        const hard = force > HARD;
        const sample = big ? one(hard ? 'big-hard' : 'big-soft', 3) : one(hard ? 'hard' : 'soft', 6);
        return ring(sample, Object.assign(how, { gain: 0.8 * force ** 0.85, rate: random(0.93, 1.07) }));
      }).filter(Boolean);
    };
    // Самое первое касание страницы только включает звук, но упасть кубик успеет уже со стуком.
    const wait = desk.live ? 0 : setTimeout(() => strike(DAWN), DAWN * 1000);
    if (!wait) strike(0);
    return () => {
      clearTimeout(wait);
      voices.forEach(({ source }) => source.stop());
    };
  },

  /** Кубик поставили на место. */
  land(pan = 0) {
    ring(one('soft', 6), { pan, gain: random(0.09, 0.15), rate: random(1.05, 1.3) });
  },

  /** Кубики полетели. */
  whoosh(gain = 0.14, pan = 0) {
    ring(one('whoosh', 2), { gain, pan, rate: random(0.9, 1.15) });
  },

  /** Коснулись большого кубика: он прижимается и подпрыгивает. */
  hop(pan = 0) {
    ring(one('big-soft', 3), { gain: 0.2, pan, rate: 1.5 });
    ring(one('whoosh', 2), { after: 0.05, gain: 0.07, pan, rate: 0.8 });
  },

  /** Нажали кнопку. */
  key: () => ring(one('tap', 2), { gain: 0.3, rate: random(0.96, 1.04) }),

  /** Отметку поставили или сняли; count — сколько кубиков отмечено теперь. */
  mark(set, count) {
    chime(SCALE[clamp(count - (set ? 1 : 0), 0, 7)], 0, set ? 0.2 : 0.09);
  },

  /** Очки летят на плитку, и счёт растёт: чем больше очков, тем дольше и выше бежит. */
  gain(points, delay = 0.52) {
    const steps = clamp(Math.round(2 + points / 130), 3, 8);
    for (let i = 0; i < steps; i++) chime(SCALE[i], delay + i * 0.055, 0.09 + 0.006 * i);
    solo('bell', SCALE[steps], delay + steps * 0.055, 0.1, 0.7);
    solo('bell', SCALE[steps] - 5, delay + steps * 0.055, 0.06, 0.7);
  },

  /** Сыграли все шесть кубиков. */
  hot() {
    ['C5', 'D5', 'E5', 'G5', 'A5', 'C6'].forEach((note, i) => solo('bell', pitch(note), i * 0.06, 0.07 + 0.006 * i, i < 5 ? 0.25 : 0.8));
  },

  /** Фаркл: музыка на пару секунд глохнет, будто за дверью. */
  bust() {
    if (band.playing) desk.duck(1.7, MUSIC);
    ring(take('boom'), { gain: 0.42 });
    const k = Math.random() < 0.65 ? 0 : 1;
    let after = 0.14;
    SIGHS[k].forEach(([, time], i) => {
      ring(take(`sigh${k}${i}`), { after, gain: 0.15, rate: 2 ** (band.key / 12) });
      after += time + 0.02;
    });
  },

  /** Ход перешёл к следующему. */
  next() {
    solo('bell', pitch('E5'), 0, 0.07, 0.4);
    solo('bell', pitch('A5'), 0.12, 0.08, 0.6);
  },

  /** Кто-то набрал сколько нужно: начинается последний круг. */
  last() {
    ring(take('boom'), { gain: 0.42 });
    ['A4', 'E5', 'B5'].forEach((note, i) => solo('bell', pitch(note), 0.02 + i * 0.02, 0.09));
    solo('bell', pitch('E6'), 0.42, 0.08);
  },

  /** Победа. */
  win() {
    rest(3.4);
    const beat = 0.13;
    const chord = (at, root, notes, gain, hold) => {
      solo('bass', pitch(root), at * beat, gain * 3, hold);
      notes.split(' ').forEach((note, i) => solo('keys', pitch(note), at * beat + i * 0.012, gain, hold));
    };
    chord(0, 'C2', 'E3 G3 C4 E4', 0.05, 0.3);
    chord(3, 'F2', 'F3 A3 C4 F4', 0.05, 0.3);
    chord(6, 'G2', 'F3 G3 B3 D4', 0.05, 0.2);
    chord(8, 'C2', 'E3 A3 D4 G4', 0.06, 0);
    [[0, 'G4'], [1, 'C5'], [2, 'E5'], [3, 'G5'], [4.5, 'E5'], [6, 'G5'], [8, 'C6'], [8, 'E5']].forEach(([at, note]) => solo('bell', pitch(note), at * beat, 0.1));
    ring(take('brush'), { after: 8 * beat, gain: 0.2, wet: 0.4 });
  },

  /** Фишка идёт: прыжок n-й из of, с каждым нота выше, а последний звонче. */
  step(n, of, pan = 0) {
    tuned('peg', PEGS, SCALE[clamp(n, 0, 8)], { gain: n === of ? 0.42 : 0.3, pan });
  },

  /** Фишку съели: удар, и она улетает. */
  eat(pan = 0) {
    ring(take('boom'), { gain: 0.36, pan });
    ring(one('splat', 2), { gain: 0.2, pan, rate: 1.25 });
    ring(one('whoosh', 2), { after: 0.05, gain: 0.16, pan, rate: 0.8 });
    [7, 5, 4, 2, 0].forEach((note, i) => chime(SCALE[note], 0.1 + i * 0.085, 0.1, pan));
  },

  /** Выпала шестёрка: можно бросить ещё. */
  six() {
    solo('bell', pitch('G5'), 0, 0.08, 0.2);
    solo('bell', pitch('C6'), 0.09, 0.09, 0.7);
  },

  // ---------- Марафон ----------

  /** Отсчёт перед игрой: n-й щелчок. */
  tick(gain = 1, n = 0) {
    tuned('peg', PEGS, SCALE[3 + n], { gain: 0.34 * gain });
  },

  /** Поехали! */
  go() {
    ['A5', 'E6'].forEach((note, i) => solo('bell', pitch(note), i * 0.05, 0.1, 0.5));
    ring(one('whoosh', 2), { gain: 0.1 });
  },

  /** Подобрали монету или подарок. */
  coin(pan = 0, n = 0) {
    chime(SCALE[clamp(5 + n, 0, 8)], 0, 0.15, pan);
    chime(SCALE[clamp(7 + n, 0, 8)], 0.07, 0.17, pan);
  },

  /** Карта легла на стопку; best — особенная. */
  card(pan = 0, best = false) {
    ring(one('flap', 4), { gain: 0.3, pan, rate: random(0.88, 1.12) });
    if (best) [4, 6, 8].forEach((note, i) => chime(SCALE[note], 0.03 + i * 0.06, 0.12, pan));
  },

  /** Столкнулись камни, шашки или головы: force от 0 до 1. */
  thud(force = 1, pan = 0) {
    ring(one(force > 0.5 ? 'hard' : 'soft', 6), { gain: 0.12 + 0.5 * force, pan, rate: random(0.8, 1) });
    ring(one('clack', 5), { gain: 0.1 + 0.25 * force, pan, rate: random(0.7, 0.9) });
  },

  /** Кто-то свалился: свист вниз. */
  fall(pan = 0) {
    ring(one('whoosh', 2), { gain: 0.16, pan, rate: 0.75 });
    [6, 4, 3, 1, 0].forEach((note, i) => chime(SCALE[note], 0.03 + i * 0.07, 0.09, pan));
  },

  /** Мимо или нельзя. */
  wrong(pan = 0) {
    ring(take('sigh00'), { gain: 0.1, pan });
  },

  /** Звонок: пора! */
  alarm() {
    [0, 0.11, 0.22].forEach((after) => solo('bell', pitch('B5'), after, 0.15, 0.3));
    solo('bell', pitch('E6'), 0.33, 0.12);
  },

  /** Чем выше k (от 0 до 1), тем выше нота: растёт ставка или напряжение. */
  rise(k, gain = 0.12) {
    chime(62 + Math.round(26 * k), 0, gain);
  },

  /** Кубики стучат в руке, пока их трясут: один стук силой от 0 до 1. */
  rattle(force, pan = 0) {
    ring(one('clack', 5), { gain: 0.05 + 0.2 * force, pan, rate: random(0.8, 1.1) });
  },

  /** Реакция с телефона. */
  cheer(id, pan = 0) {
    const [notes, step] = CHEERS[id];
    notes.forEach((note, i) => chime(SCALE[note], i * step, 0.13, pan));
  },

  /** Помидор попал. */
  splat(pan = 0) {
    ring(one('splat', 2), { gain: 0.34, pan, rate: random(0.9, 1.12) });
  },

  /** Салют хлопнул. */
  firework(pan = 0) {
    ring(one('firework', 2), { gain: 0.3, pan, rate: random(0.85, 1.15), wet: 0.35 });
  },

  /** Телефон подключился; count — сколько их стало. */
  join(count) {
    ring(one('tap', 2), { gain: 0.25 });
    chime(SCALE[clamp(count - 1, 0, 7)], 0.03, 0.22);
  },

  /** Телефон отключился. */
  leave() {
    chime(pitch('D5'), 0, 0.12);
    chime(pitch('A4'), 0.1, 0.12);
  },
};

// ---------- Включение ----------

if (desk.able) {
  // На айфоне не перебиваем чужую музыку и слушаемся рычажка «Без звука».
  if (navigator.audioSession) navigator.audioSession.type = 'ambient';
  prepare();

  const wake = () => {
    const touch = navigator.userActivation;
    if (touch && !touch.hasBeenActive) return; // палец ещё не поднялся: разрешат чуть позже
    if (on.effects || on.music) desk.wake();
  };
  ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'].forEach((name) => window.addEventListener(name, wake, true));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') desk.sleep();
    else if (desk.now) wake();
  });
  desk.watch(() => {
    tend();
    watchers.forEach((fn) => fn());
  });

  // Все кнопки-плитки стучат одинаково, где бы они ни были.
  document.addEventListener('pointerdown', (event) => {
    const key = event.target.closest && event.target.closest('.key, .tile.game, .icon, .other, .cheer, .crew button');
    if (key && !key.disabled && event.isPrimary) sound.key();
  });
}
