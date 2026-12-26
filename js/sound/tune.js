// Музыка игры: такт за тактом складывает из тем (themes.js) живое исполнение. Гармония и строение
// у темы свои, а как взять аккорд, где вздохнуть и что ответить — каждый раз решается заново,
// поэтому музыка не повторяется дословно. Здесь только ноты, играет их band.js.
//
// Музыка фоновая, и правила у неё такие: поют редко и вполголоса, ничего резкого, высокого и
// похожего на стук, а темы сменяются там, где всё и так почти стихло.

import { THEMES } from './themes.js';
import { chord, closest, pitch, rubs, voicing } from './chords.js';

/** Ноты, которые подходят к любому месту музыки, если сдвинуть их на key темы: ими звенят отметки и очки. */
export const SCALE = ['A4', 'C5', 'D5', 'E5', 'G5', 'A5', 'C6', 'D6', 'E6'].map(pitch);

export { pitch };

// Голоса, из которых собран такт. По настроению band.js часть из них приглушает.
export const LAYERS = ['comp', 'bass', 'beat', 'air', 'pulse'];

const BASS = [28, 45]; // от ми контроктавы: ниже динамик телевизора не сыграет
const FADE = 2.7; // секунд тает последний аккорд темы: следующая вступает, пока он ещё слышен

// ---------- Аккомпанемент ----------
// Удары по аккорду: [шаг, сколько держать, сила, какие ноты]. low — две нижние, high — остальные,
// all — всё сразу, roll — снизу вверх друг за другом, bloom — по одной, раскрываясь.

const BLOOM = {
  1: [
    [[0, 16, 0.5, 'low'], [2, 14, 0.42, 'bloom']],
    [[0, 15, 0.5, 'roll']],
    [[0, 16, 0.5, 'low'], [4, 11, 0.42, 'high']],
    [[0, 10, 0.5, 'roll'], [10, 6, 0.3, 'high']],
  ],
  2: [
    [[0, 16, 0.52, 'low'], [3, 5, 0.44, 'high'], [8, 7, 0.34, 'high']],
    [[0, 4, 0.5, 'all'], [4, 4, 0.28, 'high'], [8, 4, 0.36, 'high'], [12, 4, 0.26, 'high']],
    [[0, 16, 0.5, 'low'], [2, 5, 0.42, 'high'], [7, 3, 0.3, 'high'], [10, 6, 0.38, 'high']],
    [[0, 9, 0.5, 'roll'], [6, 3, 0.26, 'high'], [10, 6, 0.36, 'high']],
  ],
  half: [
    [[0, 8, 0.5, 'low'], [2, 6, 0.42, 'high']],
    [[0, 8, 0.48, 'roll']],
    [[0, 8, 0.48, 'low'], [4, 4, 0.38, 'high']],
  ],
};

// Босса и вальс думают парами тактов.
const BOSSA = [
  [[[0, 5, 0.5], [6, 5, 0.42], [12, 6, 0.46]], [[4, 5, 0.46], [10, 5, 0.42]]],
  [[[0, 3, 0.48], [6, 4, 0.44], [12, 3, 0.4]], [[2, 5, 0.42], [8, 5, 0.48], [14, 3, 0.4]]],
  [[[4, 5, 0.46], [10, 5, 0.42]], [[0, 5, 0.5], [6, 5, 0.42], [12, 4, 0.42]]],
  [[[0, 10, 0.48], [12, 4, 0.38]], [[4, 10, 0.44]]],
  [[[0, 14, 0.5]], [[2, 6, 0.4], [10, 5, 0.42]]],
];
const WALTZ = [
  [[[0, 12, 0.46, 'roll']], [[4, 3, 0.36], [8, 3, 0.3]]],
  [[[4, 3, 0.4], [8, 3, 0.32]], [[6, 5, 0.4]]],
  [[[0, 5, 0.44], [6, 5, 0.36]], [[4, 7, 0.36]]],
  [[[2, 9, 0.4]], [[2, 4, 0.36], [8, 3, 0.3]]],
];
const SIX = [
  [[0, 12, 0.5, 'roll']],
  [[0, 6, 0.5, 'roll'], [6, 5, 0.36, 'high']],
  [[0, 8, 0.48, 'all'], [8, 2, 0.28, 'high'], [10, 2, 0.32, 'high']],
  [[0, 5, 0.48, 'roll'], [4, 2, 0.26, 'high'], [6, 6, 0.38, 'all']],
];
// Перебор: какую струну щиплем на каждой восьмой; −1 — вздох.
const PICKS = {
  1: [[0, -1, 2, -1, 1, -1, 3, -1], [0, -1, 1, 2, -1, 3, -1, -1], [0, 2, -1, 3, -1, 1, -1, -1]],
  2: [[0, 2, 1, 3, 0, 2, 1, 3], [0, 1, 2, 3, 2, 1, 2, -1], [0, 2, 3, 1, -1, 2, 3, 1], [0, 3, 2, 1, 0, 2, 3, -1]],
};
const HOPS = [
  [[4, 1.6, 0.42], [12, 1.6, 0.4]],
  [[6, 1.4, 0.38], [14, 1.4, 0.36]],
  [[4, 1.6, 0.42], [10, 1.2, 0.32], [12, 1.6, 0.38]],
  [[2, 1.4, 0.36], [12, 1.6, 0.42]],
];

// ---------- Ответы ----------
// Короткие фразы из ступеней: куда шагнуть от первой ноты и в какие шаги такта. Тема выбирает
// себе две и дальше их только переиначивает: так ответы узнаются, но не надоедают.

const TURNS = [[0, 1, 2], [0, 2, 1], [0, -1, -2], [0, 1, -1, -2], [0, 2, 3, 1], [0, -2, -1, 1], [0, 1, 2, 4], [0, -1, 1]];
const WHENS = { 16: [[6, 8, 10, 14], [4, 6, 8, 12], [8, 10, 12, 14], [2, 4, 8, 10]], 12: [[4, 6, 8, 10], [2, 4, 6, 10], [6, 8, 10, 11]] };

const BOUNCE = {
  1: [[[0, 7, 0.46, 'roll'], [10, 5, 0.36]], [[0, 5, 0.44], [7, 7, 0.36]]],
  2: [[[0, 3, 0.46], [6, 2, 0.32], [10, 4, 0.42]], [[0, 2, 0.42], [3, 3, 0.34], [10, 5, 0.42]], [[2, 3, 0.36], [7, 2, 0.3], [10, 5, 0.44]]],
};
const SKANK = [[[4, 1.3, 0.4], [12, 1.3, 0.4]], [[4, 1.3, 0.4], [12, 1.3, 0.38], [14, 1.1, 0.24]], [[2, 1.1, 0.3], [6, 1.1, 0.34], [10, 1.1, 0.3], [14, 1.1, 0.34]]];
// Ленивый бас: [шаг, ступень, сколько держать, сила]. 1 — основной тон, 3 и 5 — остальные.
const DUB = {
  1: [[[0, 1, 6, 0.6], [10, 5, 4, 0.46]], [[0, 1, 8, 0.6], [12, 1, 3, 0.42]]],
  2: [[[0, 1, 2.6, 0.6], [3, 1, 1.6, 0.4], [6, 5, 2, 0.46], [10, 3, 2, 0.42], [12, 1, 3, 0.5]], [[2, 1, 2, 0.5], [4, 1, 1.6, 0.42], [6, 5, 2, 0.46], [8, 1, 4, 0.58], [14, 5, 1.6, 0.38]], [[0, 1, 4, 0.6], [6, 1, 1.6, 0.36], [8, 5, 3, 0.5], [12, 3, 3, 0.44]]],
};

// Где каждому удобно петь: середина и потолок. Выше уже звенит в ушах.
const SINGERS = { vibes: [73, 82], tines: [72, 80], piano: [70, 80], harp: [74, 84], kalimba: [76, 84], marimba: [72, 82], arch: [69, 77], nylon: [69, 78] };

/** random — своя случайность: с ней проверка может сыграть одно и то же дважды. */
export function createTune(random = Math.random) {
  const pick = (list) => list[Math.floor(random() * list.length)];
  const some = (chance) => random() < chance;
  const between = (a, b) => a + (b - a) * random();

  let queue = []; // темы, которых сегодня ещё не было
  let theme = null;
  let coming = null; // какая будет следующей: её инструменты везут заранее
  let place = 0; // какой куплет плана
  let count = 0; // какой такт куплета
  let state = null; // память темы: последние аккорды, выбранные рисунки, фразы

  // ---------- Что дальше ----------

  function parse(text) {
    return text.split('|').map((bar) => bar.trim().split(' ').map(chord));
  }

  /**
   * Что играть после old: не то же самое, по возможности в близкой тональности и другого нрава.
   * lively — хочется поживее.
   */
  function choose(old, lively) {
    if (!queue.some((one) => one !== old)) queue = queue.concat(THEMES.filter((one) => !queue.includes(one)));
    let list = queue.filter((one) => one !== old);
    const prefer = (test) => {
      const some = list.filter(test);
      if (some.length) list = some;
    };
    if (lively) prefer(({ pace }) => pace > 0);
    if (old) {
      prefer(({ fifths }) => Math.abs(fifths - old.fifths) < 3);
      prefer(({ pace }) => pace !== old.pace);
    }
    const next = pick(list);
    queue = queue.filter((one) => one !== next);
    return next;
  }

  function change(lively) {
    theme = coming || choose(null, lively);
    coming = choose(theme, lively);
    place = count = 0;
    const parts = {};
    Object.keys(theme.parts).forEach((name) => (parts[name] = parse(theme.parts[name])));
    state = { parts, last: {}, bass: null, turns: [pick(TURNS), pick(TURNS)], when: pick(WHENS[theme.steps]), sung: [], lead: pick(theme.lead) };
  }

  // ---------- Игроки ----------
  // put(кто, шаг, нота, сила, сколько держать, слой)

  /** Взять аккорд этому инструменту рядом с тем, что он держал только что. */
  function grip(part, name, one, { top = null, tune = [] } = {}) {
    const way = voicing(one, { low: part.low, high: part.high, size: part.size, last: state.last[name] || null, top, tune, random });
    if (way.length) state.last[name] = way;
    return way;
  }

  /** Удары hits по аккорду из нот way, начиная с шага from; end — когда аккорд сменится. */
  function strike(put, who, way, from, hits, swell = 1, end = Infinity) {
    for (const [step, hold, gain, what = 'all'] of hits) {
      const low = way.slice(0, way.length > 3 ? 2 : 1), high = way.slice(low.length);
      const notes = what === 'low' ? low : what === 'high' || what === 'bloom' ? high : way;
      const gap = what === 'roll' ? 0.28 : what === 'bloom' ? 2 : 0.05;
      notes.forEach((note, i) => {
        // Верхняя нота чуть слышнее: из верхних складывается мелодия.
        const shade = i === notes.length - 1 ? 1.08 : 0.88 + 0.1 * random();
        put(who, from + step + i * gap, note, gain * swell * shade, Math.min(hold - i * gap, end - from - step - i * gap));
      });
    }
  }

  const COMP = {
    bloom({ slots, level, put, swell, k, hand }) {
      if (k % 4 === 0 || !state.look) state.look = [pick(BLOOM[level]), pick(BLOOM[level])];
      slots.forEach(({ at, len, way }) => strike(put, hand, way, at, len < 16 ? pick(BLOOM.half) : k % 4 === 3 && some(0.4) ? pick(BLOOM[level]) : state.look[k % 2], swell, at + len));
    },
    bossa({ slots, level, put, swell, k, ahead, hand }) {
      if (k % 4 === 0 || !state.look) state.look = pick(level > 1 ? BOSSA.slice(0, 3) : BOSSA.slice(3));
      for (const [step, hold, gain] of state.look[k % 2]) {
        // Удар на последней восьмой уже берёт следующий аккорд: так босса и катится.
        const way = step === 14 && ahead ? grip(theme.comp, 'comp', ahead) : slots[0].way;
        strike(put, hand, way, 0, [[step, some(0.25) ? hold * 0.5 : hold, gain * between(0.88, 1.06), 'all']], swell, step === 14 ? 20 : 16.5);
      }
    },
    waltz({ slots, level, put, swell, k, hand }) {
      if (k % 4 === 0 || !state.look) state.look = pick(level > 1 ? WALTZ.slice(0, 3) : [WALTZ[0], WALTZ[3]]);
      if (slots.length > 1) slots.forEach(({ at, len, way }) => strike(put, hand, way, at, [[0, 5, 0.4, 'all']], swell, at + len));
      else strike(put, hand, slots[0].way, 0, state.look[k % 2], swell, 12);
    },
    pick({ slots, level, put, swell, k, hand }) {
      if (k % 4 === 0 || !state.look) state.look = [pick(PICKS[level]), pick(PICKS[level])];
      state.look[k % 2].forEach((string, i) => {
        if (string < 0 || (i && some(0.07))) return;
        const { way } = slots[slots.length > 1 && i > 3 ? 1 : 0];
        put(hand, i * 2, way[string % way.length], (i % 4 === 0 ? 0.5 : 0.36) * swell * between(0.88, 1.1), Math.min(9 - (i % 4), 16.5 - i * 2));
      });
    },
    six({ slots, level, put, swell, k, hand }) {
      if (k % 4 === 0 || !state.look) state.look = [pick(level > 1 ? SIX.slice(1) : SIX.slice(0, 2)), pick(level > 1 ? SIX.slice(1) : SIX.slice(0, 2))];
      if (slots.length > 1) slots.forEach(({ at, len, way }) => strike(put, hand, way, at, [[0, 6, 0.46, 'roll']], swell, at + len));
      else strike(put, hand, slots[0].way, 0, state.look[k % 2], swell, 12);
    },
    bounce({ slots, level, put, swell, k, hand }) {
      if (k % 4 === 0 || !state.look) state.look = [pick(BOUNCE[level]), pick(BOUNCE[level])];
      strike(put, hand, slots[0].way, 0, state.look[k % 2].map(([step, hold, gain, what]) => [step, hold, gain * between(0.9, 1.06), what]), swell, 16.5);
    },
    skank({ slots, level, put, swell, k, hand }) {
      if (k % 4 === 0 || !state.look) state.look = pick(level > 1 ? SKANK.slice(1) : SKANK.slice(0, 2));
      strike(put, hand, slots[0].way, 0, state.look.map(([step, hold, gain]) => [step, hold, gain * between(0.9, 1.06), 'all']), swell);
    },
    hop({ slots, level, put, swell, k, hand }) {
      if (k % 2 === 0 || !state.look) state.look = pick(level > 1 ? HOPS : HOPS.slice(0, 2));
      for (const [step, hold, gain] of state.look) strike(put, hand, slots[slots.length > 1 && step >= 8 ? 1 : 0].way, 0, [[step, hold, gain, 'all']], swell);
    },
  };

  /** Нота, которая подводит бас к next: на полтона или тон с той стороны, где он сейчас. */
  const lead = (now, next) => (now < next ? next - pick([1, 2]) : now > next ? next + pick([1, 1, 2]) : next + pick([-1, -2, 2]));

  function bassLine({ slots, level, put, swell, ahead, k }) {
    const { steps } = theme, [{ chord: one }] = slots, style = theme.bass;
    const low = (name) => closest(name, state.bass === null ? 36 : state.bass * 0.5 + 18, ...BASS);
    const root = low(one.root), next = ahead ? closest(ahead.root, root, ...BASS) : root;
    const fifthName = (one.root + (one.need.includes((one.root + 6) % 12) && !one.scale.includes((one.root + 7) % 12) ? 6 : 7)) % 12;
    const fifth = closest(fifthName, root < 36 ? root + 5 : root - 5, ...BASS), third = closest(one.need[0], root < 34 ? root + 4 : root - 8, ...BASS);
    const lay = (step, note, hold, gain) => {
      put('bass', step, note, gain * swell, hold);
      state.bass = note;
    };
    if (slots.length > 1) {
      const half = steps / 2, second = closest(slots[1].chord.root, Math.min(root, 37), ...BASS); // повыше бас теряет вес
      lay(0, root, half - 1, 0.62);
      lay(half, second, half - 1.5, 0.58);
      if (level > 1 && ahead && some(0.4)) lay(steps - 2, lead(second, next), 1.8, 0.38);
      state.bass = second;
      return;
    }
    const walkUp = level > 1 && ahead && next !== root;
    if (style === 'ballad') {
      if (level < 2) lay(0, root, some(0.6) ? 14 : 9, 0.62);
      else {
        lay(0, root, 7, 0.64);
        lay(pick([8, 8, 10]), pick([fifth, fifth, third, root]), 5, 0.46);
      }
      if (walkUp && some(0.5)) lay(14, lead(root, next), 1.8, 0.38);
    } else if (style === 'bossa') {
      lay(0, root, 5.4, 0.62);
      if (level > 1 && some(0.8)) lay(6, fifth, 1.7, 0.4);
      lay(8, fifth, 5.4, 0.54);
      if (level > 1 && some(0.8)) lay(14, next, 1.7, 0.42);
    } else if (style === 'waltz') {
      lay(0, root, level > 1 ? 7 : 11, 0.62);
      if (level > 1 && some(0.55)) lay(8, walkUp && some(0.6) ? lead(root, next) : pick([fifth, third]), 3.4, 0.42);
    } else if (style === 'folk') {
      lay(0, root, 7, 0.6);
      if (level > 1 && some(0.4)) lay(6, root, 1.6, 0.3);
      lay(8, pick([fifth, fifth, root, third]), 6, 0.48);
      if (walkUp && some(0.45)) lay(14, lead(root, next), 1.8, 0.38);
    } else if (style === 'six') {
      lay(0, root, level > 1 ? 5 : 10, 0.62);
      if (level > 1) lay(6, pick([fifth, root, third]), 4, 0.46);
      if (walkUp && some(0.6)) lay(10, lead(root, next), 1.8, 0.4);
    } else if (style === 'groove') {
      lay(0, root, level > 1 ? 3 : 7, 0.62);
      const ghost = level > 1 && some(0.7) ? pick([3, 6]) : 0;
      if (ghost) lay(ghost, root, 1.4, 0.32);
      lay(ghost === 6 ? 10 : pick([7, 8, 10]), pick([root, fifth, root]), 4, 0.5);
      if (walkUp && some(0.6)) lay(14, lead(root, next), 1.8, 0.4);
    } else if (style === 'dub') {
      if (k % 4 === 0 || !state.riff) state.riff = [pick(DUB[level]), pick(DUB[level])];
      const steps3 = { 1: root, 3: third, 5: fifth };
      for (const [step, name, hold, gain] of state.riff[k % 2]) lay(step, steps3[name], hold, gain);
    } else {
      // На цыпочках: коротко, на первую и третью долю, а иногда вразвалочку все четыре.
      const stroll = level > 1 && some(0.35);
      lay(0, root, 3, 0.6);
      if (stroll) lay(4, third, 3, 0.46);
      lay(8, fifth, 3, 0.52);
      if (stroll || (walkUp && some(0.35))) lay(12, lead(fifth, next), 3, 0.44);
    }
    state.bass = root;
  }

  /** Ударные: шорохи щёток, шейкер, тарелочка педалью. Стучат в игре только кубики. */
  function drums({ level, put, swell, k }) {
    const add = (who, step, gain, hold = 0) => put(who, step, 0, gain * swell * between(0.82, 1.12), hold);
    const style = theme.beat;
    if (style === 'brushes') {
      add('stir', 0, 0.3, 6.5);
      add('stir', 8, 0.3, 6.5);
      add('tap', 4, level > 1 ? 0.3 : 0.16);
      add('tap', 12, level > 1 ? 0.34 : 0.2);
      if (level > 1) {
        add('kick', 0, 0.42);
        if (some(0.5)) add('kick', 10, 0.24);
        add('foot', 4, 0.16);
        add('foot', 12, 0.16);
        if (some(0.4)) add('tap', pick([7, 15, 14]), 0.1);
      }
    } else if (style === 'shaker') {
      const accents = [0.42, 0.2, 0.3, 0.2, 0.46, 0.2, 0.3, 0.24];
      accents.forEach((gain, i) => add(i % 2 ? 'up' : 'down', i * 2, gain));
      if (level > 1) {
        for (const [step, gain] of [[0, 0.34], [6, 0.16], [8, 0.3], [14, 0.18]]) add('kick', step, gain);
        for (const step of k % 2 ? [4, 10] : [0, 6, 12]) add('tap', step, 0.13);
      }
    } else if (style === 'waltz') {
      add('stir', 0, 0.26, 7);
      add('foot', 4, 0.17);
      if (level > 1) {
        add('ride', 0, 0.15);
        add('ride', 4, 0.11);
        if (some(0.6)) add('ride', 6, 0.07);
        add('ride', 8, 0.12);
        add('tap', 8, 0.13);
        if (k % 2 === 0) add('kick', 0, 0.26);
      }
    } else if (style === 'soft') {
      for (let step = 0; step < 16; step += level > 1 ? 1 : 2) add(step % 2 ? 'up' : step % 4 ? 'up' : 'down', step, step % 2 ? 0.1 : step % 4 ? 0.2 : 0.34);
      add('kick', 0, 0.3);
      if (level > 1) {
        add('kick', 10, 0.2);
        add('tap', 4, 0.14);
        add('tap', 12, 0.18);
      }
    } else if (style === 'groove') {
      add('tap', 4, level > 1 ? 0.34 : 0.2);
      add('tap', 12, level > 1 ? 0.36 : 0.22);
      add('kick', 0, 0.4);
      if (level > 1) {
        add('kick', pick([7, 10, 10]), 0.28);
        for (let step = 0; step < 16; step += 2) add('hat', step, step % 4 ? 0.2 : 0.12);
        if (some(0.4)) add('tap', pick([7, 9, 15]), 0.1);
      } else for (let step = 2; step < 16; step += 4) add('hat', step, 0.14);
    } else if (style === 'drop') {
      add('kick', 8, 0.4);
      add('tap', 8, level > 1 ? 0.26 : 0.16);
      for (let step = 0; step < 16; step += 2) add(step % 4 ? 'up' : 'down', step, step % 4 ? 0.2 : 0.3);
      if (level > 1) {
        add('foot', 4, 0.14);
        add('foot', 12, 0.14);
        if (some(0.5)) add('up', pick([3, 7, 11, 15]), 0.12);
      }
    } else if (style === 'six') {
      add('stir', 0, 0.26, 5.5);
      add('stir', 6, 0.3, 5.5);
      add('tap', 6, level > 1 ? 0.32 : 0.2);
      if (level > 1) {
        add('kick', 0, 0.38);
        if (some(0.5)) add('kick', pick([5, 10]), 0.2);
        for (let step = 0; step < 12; step += 2) add('hat', step, step % 6 ? 0.09 : 0.14);
      }
    } else {
      add('foot', 4, 0.26);
      add('foot', 12, 0.26);
      for (const [step, gain] of [[0, 0.13], [4, 0.17], [6, 0.08], [8, 0.13], [12, 0.17], [14, 0.08]]) if (level > 1 || step % 8 !== 6) add('ride', step, gain);
      if (level > 1) {
        add('kick', 0, 0.24);
        if (some(0.35)) add('tap', pick([6, 14, 10]), 0.12);
      }
    }
  }

  /** Тихий ровный пульс: слышен, только когда в игре напряжённо. */
  function pulse({ put }) {
    const { steps } = theme, beat = theme.pulse || 4;
    for (let step = 0; step < steps; step += 2) put(step % beat ? 'up' : 'down', step, 0, (step % beat ? 0.16 : 0.28) * between(0.85, 1.1), 0);
  }

  /** Ответ в конце фразы: одна из двух фраз темы, подогнанная под аккорд. */
  function answer({ slots, put, k, ahead }) {
    const turn = state.turns[(k >> 2) % 2], when = state.when, who = state.lead;
    const slot = (step) => slots[slots.length > 1 && step >= slots[1].at ? 1 : 0], at = (step) => slot(step).chord;
    const { scale } = at(when[0]), notes = [];
    const [centre, top] = SINGERS[who];
    for (let note = centre - 10; note <= top; note++) if (scale.includes(note % 12)) notes.push(note);
    let index = notes.indexOf(closest(pick(at(when[0]).need.concat(at(when[0]).rest.slice(0, 2))), centre, centre - 5, centre + 5));
    if (index < 0) index = notes.length >> 1;
    turn.forEach((move, i) => {
      const step = when[i], last = i === turn.length - 1;
      let note = notes[Math.min(Math.max(index + move, 0), notes.length - 1)];
      const { chord: here, way } = slot(step), home = last ? here.need.concat(here.rest).filter((name) => !ahead || ahead.scale.includes(name)) : here.scale;
      // Последняя нота длинная: ей надо лечь и на этот аккорд, и на следующий. И нигде не тереться.
      const fits = [0, -1, 1, -2, 2, -3, 3, -4, 4].map((shift) => note + shift).filter((one) => one <= top && home.includes(one % 12) && !way.some((other) => rubs(one, other)));
      if (!fits.length) return;
      [note] = fits;
      put(who, step, note, (last ? 0.4 : 0.32 + 0.05 * i) * between(0.9, 1.08), last ? 8 : when[i + 1] - step + 0.3);
    });
  }

  /** Готовый напев куплета: ноты такта k — [шаг, нота, сколько держать]. */
  function phrase(k) {
    const bar = ((state.tune || '').split('|')[k] || '').trim();
    return bar ? bar.split(' ').map((item) => {
      const [step, name, hold] = item.split(':');
      return [Number(step), pitch(name), Number(hold)];
    }) : [];
  }

  function sing({ put, song }) {
    song.forEach(([step, note, hold]) => put(state.lead, step, note, (step % 8 === 0 ? 0.46 : 0.38) * between(0.9, 1.08), hold + 0.3));
  }

  // ---------- Такты ----------

  function chooseTune(name) {
    const list = (theme.tunes && theme.tunes[name]) || [], fresh = list.filter((one) => !state.sung.includes(one));
    state.tune = pick(fresh.length ? fresh : list) || null;
    if (state.tune) state.sung.push(state.tune);
  }

  function play() {
    const [name, who] = theme.plan[place], bars = state.parts[name], bar = bars[count];
    const last = place === theme.plan.length - 1;
    if (count === 0) {
      state.look = null;
      state.lead = pick(theme.lead);
      state.tune = null;
      if (who.air === 'tune') chooseTune(name);
      state.led = Boolean(theme.line && theme.line[name]) && some(0.6);
      state.sums = 0;
    }
    const nextBar = bars[count + 1] || (last ? null : state.parts[theme.plan[place + 1][0]][0]), ahead = nextBar ? nextBar[0] : chord(theme.home);
    const notes = [];
    const write = (layer) => (voice, at, note, gain, hold) => notes.push({ at, who: voice, note, gain, hold, layer });
    const k = count, half = theme.steps / bar.length;
    const top = () => (state.led ? Number(theme.line[name].split(' ')[state.sums++]) || null : null);
    const song = phrase(k), over = (i) => song.filter(([step]) => step >= i * half && step < (i + 1) * half).map(([, note]) => note);
    const slots = bar.map((one, i) => ({ at: i * half, len: half, chord: one, way: grip(theme.comp, 'comp', one, { top: top(), tune: over(i) }) }));
    // Куплет дышит: к середине чуть громче, к концу тише. Первый и последний куплеты тише остальных.
    const swell = (0.9 + 0.14 * Math.sin((Math.PI * (k + 0.5)) / bars.length)) * (place === 0 ? 0.86 + (0.14 * k) / bars.length : last ? 1 - (0.18 * k) / bars.length : 1);
    const scene = { slots, k, ahead, swell };

    COMP[theme.comp.style](Object.assign({ level: who.comp, hand: who.by || theme.comp.who, put: write('comp') }, scene));
    if (theme.glow && !who.by && (who.glow || (theme.glow.always && (who.comp > 1 || place === 0 || k % 2 === 0)))) slots.forEach(({ at, len, chord: one }) => strike(write('comp'), theme.glow.who, grip(theme.glow, 'glow', one, { tune: song.map(([, note]) => note) }), at, [[0, len, 0.22, 'roll']], swell, at + len));
    // Тема входит понемногу: сначала одни аккорды, с середины куплета — бас, со второго куплета — остальные.
    const low = who.bass || (place === 0 && k >= bars.length / 2 ? 1 : 0);
    if (low) bassLine(Object.assign({ level: low, put: write('bass') }, scene));
    if (who.beat && !(last && k > bars.length - 3)) {
      drums(Object.assign({ level: who.beat, put: write('beat') }, scene));
      // Новый куплет отмечает тарелка, а перед ним щётки чуть торопятся.
      if (k === 0 && place > 1) write('beat')('ride', 0, 0, 0.17, 0);
      if (k === bars.length - 1 && who.beat > 1 && some(0.7)) [0.09, 0.12, 0.15].slice(some(0.5) ? 1 : 0).forEach((gain, i, all) => write('beat')('tap', theme.steps - all.length + i, 0, gain, 0));
    }
    if (state.tune) sing({ put: write('air'), song });
    else if (who.air && (k % 4 === 3 ? some(0.72) : k % 4 === 1 && some(0.22))) answer(Object.assign({ put: write('air') }, scene));
    pulse({ put: write('pulse') });
    // Бас играет по одной ноте: новая глушит прежнюю.
    const line = notes.filter(({ layer }) => layer === 'bass').sort((a, b) => a.at - b.at);
    line.forEach((one, i) => (one.hold = Math.min(one.hold, (line[i + 1] ? line[i + 1].at : theme.steps) - one.at)));
    return notes;
  }

  /**
   * Последний аккорд темы: берём домашний и даём ему растаять. Поверх него тихо вступает тот, кто
   * поведёт следующую тему, — поэтому смена почти не заметна: сменился не звук, а только мелодия.
   */
  function close(long) {
    const home = chord(theme.home), notes = [], put = (who, at, note, gain, hold) => notes.push({ at, who, note, gain, hold, layer: who === 'bass' ? 'bass' : 'comp' });
    strike(put, theme.close || theme.comp.who, grip(theme.comp, 'comp', home), 0, [[0, long * 1.5, 0.42, 'roll']]);
    const { comp } = coming, way = voicing(home, { low: comp.low + 5, high: comp.high, size: 3, random });
    way.forEach((note, i) => put(coming.close || comp.who, long * 0.3 + i * long * 0.12, note, 0.24, long));
    put('bass', 0, closest(home.root, state.bass || 36, ...BASS), 0.5, long * 0.9);
    return notes;
  }

  change(false);

  return {
    /** Что играет сейчас и что будет следом: сами темы из themes.js. */
    get theme() {
      return theme;
    },
    get coming() {
      return coming;
    },

    /**
     * Следующий такт: notes — ноты { at — шаг, who — инструмент, note, gain, hold — шагов, layer },
     * step — секунд на шаг, steps — сколько шагов, swing — насколько опаздывают слабые восьмые.
     */
    bar(lively = false) {
      const step = 60 / theme.tempo / (theme.pulse || 4), { steps, swing } = theme, beat = theme.pulse || 4;
      if (place === theme.plan.length) {
        const bars = Math.max(1, Math.round(FADE / step / steps)), long = bars * steps, out = { theme, notes: close(long), step, steps: long, swing, beat };
        change(lively);
        return out;
      }
      const out = { theme, notes: play(), step, steps, swing, beat, place, count };
      if (++count === state.parts[theme.plan[place][0]].length) {
        count = 0;
        place++;
      }
      return out;
    },

    /** Сразу к другой теме: перед новым вечером или после победы. */
    skip(lively = false) {
      change(lively);
    },
  };
}
