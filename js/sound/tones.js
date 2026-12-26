// Из чего сделаны звуки. Готовых записей в игре нет: каждый звук считается по формулам,
// пока страница открывается. Поэтому они ничего не весят и ничьи, кроме этой игры.
//
// Всё, по чему стукнули, — стол, кубик, струна, пластина вибрафона — звенит сразу на
// нескольких высотах, и каждая затухает за своё время. Разница только в этом списке.
//
// Каждая функция возвращает отсчёты от −1 до 1. pitch — номер ноты, как в MIDI: 69 — это
// ля 440 Гц, а плюс 12 — на октаву выше.

export const CRISP = 48000; // отсчётов в секунду для стука и шума
export const WARM = 24000; // для нот хватает и вдвое меньше

const TAU = 2 * Math.PI;

export const hertz = (pitch) => 440 * 2 ** ((pitch - 69) / 12);
const random = (a, b) => a + Math.random() * (b - a);
const power = (db) => 10 ** (db / 10);
const blank = (rate, seconds) => new Float32Array(Math.ceil(rate * seconds));

/** Добавляет затухающие звоны: [высота в герцах, сила, время затухания, начальная фаза]. */
function ring(out, rate, modes) {
  for (const [freq, gain, decay, phase = 0] of modes) {
    if (freq > rate * 0.45) continue;
    const w = (TAU * freq) / rate, r = Math.exp(-1 / (decay * rate));
    const a = 2 * r * Math.cos(w), b = -r * r;
    let y1 = (gain * Math.sin(phase - w)) / r, y2 = (gain * Math.sin(phase - 2 * w)) / (r * r);
    const end = Math.min(out.length, Math.ceil(decay * rate * 9)); // дальше уже не слышно
    for (let i = 0; i < end; i++) {
      const y = a * y1 + b * y2;
      out[i] += y;
      y2 = y1;
      y1 = y;
    }
  }
  return out;
}

/** Фильтр: 'low' оставляет низ, 'high' — верх, 'band' — полосу вокруг freq. */
function filter(data, rate, kind, freq, q = 0.7) {
  const w = (TAU * Math.min(freq, rate * 0.45)) / rate, cos = Math.cos(w), alpha = Math.sin(w) / (2 * q);
  const top = kind === 'low' ? 1 - cos : 1 + cos, a0 = 1 + alpha;
  const b0 = (kind === 'band' ? alpha : top / 2) / a0;
  const b1 = (kind === 'band' ? 0 : kind === 'low' ? top : -top) / a0;
  const b2 = kind === 'band' ? -b0 : b0;
  const a1 = (-2 * cos) / a0, a2 = (1 - alpha) / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < data.length; i++) {
    const x = data[i], y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    data[i] = y;
  }
  return data;
}

/** Шум с нарастанием и затуханием. */
function hiss(rate, seconds, rise, decay) {
  const out = blank(rate, seconds);
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    out[i] = random(-1, 1) * (t < rise ? t / rise : Math.exp((rise - t) / decay));
  }
  return out;
}

function mix(into, from, gain, at = 0) {
  for (let i = 0; i < from.length && at + i < into.length; i++) into[at + i] += from[i] * gain;
  return into;
}

/** Края сходят на нет, иначе там щелчки, а самый громкий отсчёт становится единицей. */
function finish(data, rate) {
  const last = data.length - 1, tail = Math.round(rate * 0.012), start = rate * 0.0002;
  let top = 1e-9;
  for (let i = 0; i <= last; i++) {
    data[i] *= Math.min(1, i / start, (last - i) / tail);
    top = Math.max(top, Math.abs(data[i]));
  }
  for (let i = 0; i <= last; i++) data[i] /= top;
  return data;
}

// ---------- Кубики ----------

/**
 * Стук: в каждой полосе [от, до, громкость в децибелах] несколько случайных звонов. Высоты
 * каждый раз чуть другие — будто кубик упал на другое место стола.
 */
function rattle(bands, count, decay) {
  const modes = [];
  for (const [low, high, db] of bands) {
    for (let i = 0; i < count; i++) {
      const freq = low * (high / low) ** ((i + random(0.1, 0.9)) / count);
      const time = decay(freq) * random(0.8, 1.25);
      modes.push([freq, Math.sqrt(power(db) / count / time) * random(0.75, 1.3), time, random(0, TAU)]);
    }
  }
  return modes;
}

/**
 * Кубик о деревянный стол. hard — от 0 (опустили) до 1 (упал со всей силы); size — во
 * сколько раз кубик больше обычного: чем больше, тем ниже и дольше звук. Громкость полос
 * и скорость затухания сверены с записями настоящих кубиков.
 */
export function knock(rate, hard = 1, size = 1) {
  const dull = (1 - hard) * 9;
  const bands = [
    [170, 420, -17 + dull * 0.5], [420, 900, -8 + dull * 0.3], [900, 2100, -3], [2100, 4600, -7 - dull],
    [4600, 9500, -19 - dull * 1.6],
  ].map(([low, high, db]) => [low / size, high / size, db]);
  const fade = (f) => 0.0095 * size * (1000 / size / f) ** 0.65;
  return finish(ring(blank(rate, 0.16 * size), rate, rattle(bands, 11, fade)), rate);
}

/** Кубик о кубик: короткий сухой щелчок. */
export function clack(rate) {
  const bands = [[1300, 2600, -16], [2600, 4900, -5], [4900, 9000, -3], [9000, 15000, -13]];
  return finish(ring(blank(rate, 0.04), rate, rattle(bands, 9, (f) => 0.0016 * (5000 / f) ** 0.4)), rate);
}

/** Фишка прыгнула на клетку: деревянный стук с намёком на ноту. Высоты — как у бруска, по которому ударили посередине. */
export function peg(rate, pitch) {
  const f = hertz(pitch);
  const out = ring(blank(rate, 0.2), rate, [[f, 1, 0.034], [f * 2.76, 0.42, 0.013], [f * 5.4, 0.25, 0.006], [f * 0.5, 0.3, 0.026]]);
  return finish(mix(out, filter(hiss(rate, 0.02, 0.0004, 0.0028), rate, 'band', 2500, 0.8), 0.55), rate);
}

/** Кубики полетели: шум пробегает снизу вверх и обратно. */
export function whoosh(rate, seconds = 0.42) {
  const out = blank(rate, seconds);
  let low = 0, band = 0;
  for (let i = 0; i < out.length; i++) {
    const k = i / out.length, bump = Math.sin(Math.PI * k ** 0.8);
    const f = 2 * Math.sin((Math.PI * (320 + 1500 * bump * bump)) / rate);
    low += f * band;
    band += f * (random(-1, 1) - low - 0.75 * band);
    out[i] = band * bump * bump;
  }
  return finish(out, rate);
}

// ---------- Кнопки и события ----------

/** Нажали плитку-кнопку. */
export function tap(rate) {
  const bands = [[260, 560, -9], [560, 1200, -3], [1200, 2600, -8], [2600, 5200, -17]];
  return finish(ring(blank(rate, 0.09), rate, rattle(bands, 5, (f) => 0.0085 * (800 / f) ** 0.6)), rate);
}

/** Короткая звонкая капля: отметили кубик, прибавились очки. */
export function drop(rate, pitch) {
  const f = hertz(pitch), long = 0.2 * (440 / f) ** 0.45;
  const out = ring(blank(rate, 0.9), rate, [[f, 1, long], [f * 2.01, 0.16, long * 0.5], [f * 3.93, 0.2, long * 0.22], [f * 9.2, 0.05, 0.012]]);
  return finish(mix(out, filter(hiss(rate, 0.02, 0.0005, 0.003), rate, 'low', 1800), 0.25), rate);
}

/** Глухой низкий толчок: «Фаркл!» и последний круг. */
export function boom(rate) {
  const out = blank(rate, 0.9);
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    phase += (TAU * (62 + 90 * Math.exp(-t / 0.035))) / rate;
    // Телефон ниже двухсот герц почти не играет: добавляем обертоны, чтобы удар был слышен и на нём.
    out[i] = Math.tanh(2.2 * Math.sin(phase) * Math.exp(-t / 0.17)) * Math.min(1, t / 0.002);
  }
  return finish(mix(out, filter(hiss(rate, 0.12, 0.001, 0.02), rate, 'low', 700), 0.5), rate);
}

/** Засурдиненная нота, которая сползает вниз: из них сложено разочарование. */
export function sigh(rate, pitch, seconds, slide) {
  const out = blank(rate, seconds), f = hertz(pitch);
  let phase = 0, low = 0, band = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate, k = t / seconds;
    const wave = seconds > 0.4 ? 0.012 * Math.sin(TAU * 6 * t) * Math.min(1, k * 2) : 0;
    phase += (f * 2 ** ((-slide * k * k) / 12) * (1 + wave)) / rate;
    phase -= Math.floor(phase);
    const reed = Math.tanh(3 * (phase - 0.5)) - 1.8 * (phase - 0.5); // мягкая пила
    // «Уа»: фильтр приоткрывается и закрывается.
    const open = 2 * Math.sin((Math.PI * (380 + 950 * Math.sin(Math.PI * Math.min(1, k * 1.15)) ** 1.5)) / rate);
    low += open * band;
    band += open * (reed - low - 0.42 * band);
    out[i] = (low * 0.6 + band) * Math.min(1, t / 0.018) * Math.min(1, (1 - k) * 5);
  }
  return finish(out, rate);
}

/** Помидор попал: шлепок и мокрые брызги. */
export function splat(rate) {
  const out = blank(rate, 0.34);
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    phase += (TAU * (75 + 130 * Math.exp(-t / 0.03))) / rate;
    out[i] = 0.7 * Math.sin(phase) * Math.exp(-t / 0.05) * Math.min(1, t / 0.002);
  }
  mix(out, filter(hiss(rate, 0.12, 0.001, 0.02), rate, 'band', random(900, 1300), 0.6), 1.5);
  for (let i = 0; i < 9; i++) {
    const at = 0.02 + 0.2 * Math.random() ** 1.5;
    mix(out, filter(hiss(rate, 0.05, 0.003, random(0.006, 0.014)), rate, 'band', random(700, 2600), 2.5), 1.6 * (1 - at * 3), Math.round(at * rate));
  }
  return finish(out, rate);
}

/** Салют: мягкий хлопок вдалеке и треск искр. */
export function firework(rate) {
  const out = blank(rate, 1.1);
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    phase += (TAU * (48 + 90 * Math.exp(-t / 0.04))) / rate;
    out[i] = 0.9 * Math.tanh(1.6 * Math.sin(phase) * Math.exp(-t / 0.13)) * Math.min(1, t / 0.003);
  }
  mix(out, filter(hiss(rate, 0.4, 0.002, 0.07), rate, 'low', 1000), 1.1);
  for (let i = 0; i < 46; i++) {
    const at = 0.1 + 0.85 * Math.random() ** 1.6;
    mix(out, filter(hiss(rate, 0.02, 0.0004, random(0.0015, 0.004)), rate, 'high', random(2600, 5200)), 0.5 * (1.05 - at), Math.round(at * rate));
  }
  return finish(out, rate);
}

// ---------- Ансамбль ----------

/** Вибрафон: чистая нота, звон двумя октавами выше и медленное дрожание. */
export function bell(rate, pitch) {
  const f = hertz(pitch), long = 1.25 * (440 / f) ** 0.5;
  const out = ring(blank(rate, 2.4), rate, [[f, 1, long], [f * 1.0011, 0.35, long * 0.8], [f * 3.99, 0.2, 0.24], [f * 9.9, 0.045, 0.03]]);
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    out[i] *= Math.min(1, t / 0.0025) * (1 - 0.13 * Math.min(1, t / 0.25) * (1 - Math.cos(TAU * 4.8 * t)));
  }
  return finish(mix(out, filter(hiss(rate, 0.03, 0.001, 0.005), rate, 'low', 900), 0.25), rate);
}

/** Электропианино: мягкий низ и короткий «дзинь» молоточка в начале. */
export function keys(rate, pitch) {
  const f = hertz(pitch), long = 1.05 * (262 / f) ** 0.35;
  const out = ring(blank(rate, 2.9), rate, [
    [f, 1, long], [f * 1.0016, 0.4, long * 1.1], [f * 2, 0.3, long * 0.5], [f * 3, 0.1, long * 0.3], [f * 4.01, 0.04, 0.2],
    [f * 6.3, 0.07, 0.06], [f * 13.9, 0.035, 0.028],
  ]);
  for (let i = 0; i < out.length; i++) out[i] *= Math.min(1, i / rate / 0.003);
  return finish(mix(out, filter(hiss(rate, 0.03, 0.001, 0.006), rate, 'low', 500), 0.35), rate);
}

/** Тихий тянущийся фон: наплывает и тает, пока поверх играют остальные. */
export function pad(rate, pitch) {
  const f = hertz(pitch), modes = [];
  for (let k = 1; k <= 5; k++) {
    for (const drift of [-0.0022, 0.0004, 0.0025]) modes.push([f * k * (1 + drift), 1 / k ** 1.7, 1e3, random(0, TAU)]);
  }
  const out = ring(blank(rate, 3.7), rate, modes);
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    out[i] *= Math.sin((Math.PI / 2) * Math.min(1, t / 0.7)) ** 2 * Math.sin((Math.PI / 2) * Math.min(1, (3.7 - t) / 1.1)) ** 2;
  }
  return finish(filter(out, rate, 'low', 1100), rate);
}

/** Контрабас щипком. Обертоны сильные: на динамике телефона слышны только они. */
export function bass(rate, pitch) {
  const f = hertz(pitch), modes = [];
  for (let k = 1; k <= 16; k++) {
    const pluck = Math.abs(Math.sin(Math.PI * k * 0.19));
    modes.push([f * k * Math.sqrt(1 + 0.0002 * k * k), (pluck * (k < 3 ? 0.8 : 1.25)) / k ** 1.15, 0.62 / (1 + 0.3 * (k - 1)), 0.4 * k]);
  }
  const out = ring(blank(rate, 1.7), rate, modes);
  for (let i = 0; i < out.length; i++) out[i] *= Math.min(1, i / rate / 0.006);
  const finger = filter(hiss(rate, 0.06, 0.004, 0.012), rate, 'low', 650);
  return finish(mix(filter(out, rate, 'low', 1500), finger, 0.8), rate);
}

/** Мягкая бочка. */
export function kick(rate) {
  const out = blank(rate, 0.34);
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    phase += (TAU * (50 + 85 * Math.exp(-t / 0.022))) / rate;
    out[i] = Math.sin(phase) * Math.exp(-t / 0.085) * Math.min(1, t / 0.0015);
  }
  return finish(mix(out, filter(hiss(rate, 0.02, 0.0005, 0.003), rate, 'low', 1600), 0.25), rate);
}

/** Щётка по малому барабану. */
export function brush(rate) {
  const out = filter(filter(hiss(rate, 0.3, 0.006, 0.055), rate, 'high', 900), rate, 'low', 6500);
  return finish(ring(out, rate, [[185, 0.12, 0.05, 1.2], [331, 0.07, 0.03, 0.6]]), rate);
}

/** Тарелочка. */
export const hat = (rate) => finish(filter(filter(hiss(rate, 0.09, 0.0008, 0.018), rate, 'high', 6200), rate, 'high', 5200), rate);

/** Шейкер: зёрна сначала летят, потом ударяются. */
export const shaker = (rate) => finish(filter(filter(hiss(rate, 0.12, 0.028, 0.02), rate, 'high', 3800), rate, 'low', 9500), rate);

/** Щелчок пальцами. */
export function snap(rate) {
  const out = blank(rate, 0.16);
  const crack = () => filter(hiss(rate, 0.1, 0.0006, 0.011), rate, 'band', random(1650, 1950), 1.6);
  mix(out, crack(), 0.5);
  mix(out, crack(), 1, Math.round(rate * 0.011));
  return finish(ring(out, rate, [[2350, 0.05, 0.012], [1180, 0.04, 0.014]]), rate);
}

/** Отзвук комнаты для одного уха: в другом он должен быть чуть иным, иначе комнаты не слышно. */
export function room(rate) {
  const out = blank(rate, 1.1), late = Math.round(rate * 0.009);
  mix(out, filter(hiss(rate, 1.05, 0.004, 0.17), rate, 'low', 2100), 1, late);
  mix(out, filter(hiss(rate, 0.5, 0.002, 0.06), rate, 'band', 3600, 0.5), 0.5, late);
  filter(out, rate, 'high', 180);
  let sum = 0;
  for (let i = 0; i < out.length; i++) sum += out[i] * out[i];
  const level = 1 / Math.sqrt(sum); // отзвук такой же силы, как сам звук
  return out.map((v) => v * level);
}
