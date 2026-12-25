// Музыка игры: негромкий джаз — контрабас, электропианино, вибрафон и щётки. Записи нет:
// такт за тактом её складывают эти правила, поэтому она не кончается и не повторяется.
//
// Здесь только ноты, играет их band.js. Такт — 16 шагов. Настроений четыре:
//   0 — главный экран и ожидание игроков, 1 — обычная игра,
//   2 — на кону много, 3 — на кону очень много: всё стихает, остаются бас и щелчки.

export const TEMPO = 84; // долей в минуту
export const MOODS = 4;

const NAMES = { C: 0, Db: 1, D: 2, Eb: 3, E: 4, F: 5, Gb: 6, G: 7, Ab: 8, A: 9, Bb: 10, B: 11 };

/** 'A4' → 69: номер ноты, как в MIDI. */
export const pitch = (name) => NAMES[name.slice(0, -1)] + 12 * (Number(name.slice(-1)) + 1);

/** Ноты, которые подходят к любому месту музыки: ими звенят отметки, очки и победа. */
export const SCALE = ['A4', 'C5', 'D5', 'E5', 'G5', 'A5', 'C6', 'D6', 'E6'].map(pitch);

// Аккорды: первая нота — бас, остальные берёт пианино. Соседние аккорды отличаются одной-
// двумя нотами, поэтому гармония не скачет, а перетекает.
const CHORDS = {};
Object.entries({
  Dm: 'D2 F3 A3 C4 E4',
  G: 'G2 F3 A3 B3 E4',
  C: 'C2 E3 G3 B3 D4',
  Am: 'A2 G3 B3 C4 E4',
  A7: 'A2 G3 Bb3 Db4 F4',
  F: 'F2 E3 G3 A3 C4',
  Em: 'E2 G3 B3 D4 E4',
  E7: 'E2 Ab3 B3 D4 G4',
  Gm: 'G2 F3 A3 Bb3 D4',
  C7: 'C2 E3 A3 Bb3 D4',
  D7: 'D2 Gb3 B3 C4 E4',
  G7: 'G2 F3 Ab3 B3 D4',
}).forEach(([name, notes]) => {
  const [root, ...keys] = notes.split(' ').map(pitch);
  CHORDS[name] = { root, keys, third: /m$/.test(name) ? 3 : 4 };
});

// Кусочки по два такта: аккорды (в одном такте их бывает два) и напевы для вибрафона,
// «шаг:нота». Напев опирается на ноты аккорда, иначе на длинных нотах он режет слух.
const PIECES = {
  walk: {
    chords: ['Dm', 'G'],
    songs: [
      '2:A4 4:C5 6:D5 8:F5 11:E5 16:D5 19:B4 22:A4', '6:E5 8:F5 10:A5 16:G5 18:E5 20:D5 23:B4',
      '0:F5 3:E5 6:C5 8:D5 22:F5 24:E5 27:B4', '4:A5 10:E5 20:B4 22:D5 26:E5',
      '8:A5 10:G5 12:F5 14:E5 16:D5 22:E5 24:B4', '0:D5 2:E5 4:F5 10:C5 18:A4 20:B4 22:D5 26:G5', '3:E5 6:A5 19:F5 22:D5 24:E5',
    ],
  },
  home: {
    chords: ['C', 'Am'],
    songs: [
      '0:E5 4:G5 6:B5 8:A5 11:G5 16:E5 20:C5 22:B4', '4:D5 6:E5 10:G5 18:A5 20:G5 22:E5 26:C5',
      '2:B4 4:D5 7:E5 24:B5 26:A5 28:G5', '0:G5 6:E5 16:C5 19:E5 22:B5',
      '0:E5 3:D5 6:B4 10:G4 16:A4 18:C5 20:E5 24:G5', '6:G5 8:B5 12:D6 18:C6 20:B5 22:G5 24:E5', '4:E5 7:B4 20:A4 23:E5 26:B5',
    ],
  },
  turn: {
    chords: ['C', 'A7'],
    songs: ['2:E5 4:G5 8:D5 16:Db5 18:F5 20:G5 24:Bb5', '4:B4 8:E5 22:Bb4 24:Db5 27:F5', '0:G5 4:E5 8:B4 18:Db5 20:F5 24:G5'],
  },
  float: {
    chords: ['F', 'Em'],
    songs: [
      '0:A5 3:G5 6:E5 8:C5 16:B4 20:D5 22:G5', '4:C5 6:E5 8:G5 10:A5 18:G5 20:D5 22:E5', '2:E5 6:C5 8:A4 20:B4 22:D5 26:G5',
      '6:A5 8:G5 10:E5 14:C5 22:D5 24:E5 26:B5', '0:C5 3:G5 6:E5 18:B4 20:D5 24:G5',
    ],
  },
  dusk: {
    chords: ['F', 'E7'],
    songs: ['0:E5 4:C5 6:A4 8:C5 10:E5 16:B4 18:D5 20:E5 22:G5', '2:G5 4:A5 8:E5 20:D5 22:B4 24:E5', '4:A4 6:C5 8:E5 12:G5 18:D5 22:B4'],
  },
  rise: {
    chords: ['Am', 'Gm C7'],
    songs: [
      '0:C5 2:E5 4:G5 6:B5 10:A5 16:Bb5 18:A5 20:F5 22:D5 24:E5', '4:E5 6:G5 8:E5 18:D5 20:F5 24:E5 27:Bb4',
      '6:B4 8:C5 10:E5 12:G5 16:F5 20:D5 26:E5',
    ],
  },
  prowl: {
    chords: ['Am', 'D7'],
    songs: [
      '0:E5 3:D5 6:C5 8:A4 16:Gb5 19:E5 22:C5 24:B4', '8:A4 10:C5 12:E5 14:G5 16:B5 22:A5 26:Gb5',
      '2:A4 3:C5 4:E5 10:D5 18:C5 20:B4 24:A4',
    ],
  },
  lean: {
    chords: ['Dm', 'G7'],
    songs: ['0:F5 2:E5 4:D5 6:C5 8:A4 16:B4 18:D5 20:F5 22:Ab5', '4:A4 6:D5 8:F5 18:Ab5 20:F5 22:D5 24:B4', '2:D5 4:F5 8:A5 16:F5 20:Ab5 24:B5'],
  },
};

// Куплеты по четыре такта и что может идти следом: конец каждого просится именно туда.
const VERSES = {
  sunny: { pieces: ['walk', 'home'], next: ['open', 'smoke', 'loop'] },
  loop: { pieces: ['walk', 'turn'], next: ['sunny'] },
  open: { pieces: ['float', 'walk'], next: ['yard', 'sunny'] },
  smoke: { pieces: ['dusk', 'rise'], next: ['open', 'smoke'] },
  yard: { pieces: ['home', 'walk'], next: ['sunny', 'smoke'] },
  // Эти два — для напряжённых мест, крадущиеся.
  creep: { pieces: ['prowl', 'dusk'], next: ['open', 'smoke'], tense: true },
  hunt: { pieces: ['prowl', 'lean'], next: ['yard'], tense: true },
};

// Чем аккомпанирует пианино: [шаг, сколько шагов держать, сила].
const COMPS = [
  [[[0, 15, 0.8]], [[0, 9, 0.8], [10, 6, 0.5]]],
  [[[0, 6, 0.8], [7, 6, 0.5]], [[0, 3, 0.7], [6, 9, 0.75]], [[2, 5, 0.6], [10, 5, 0.65]], [[0, 14, 0.8]]],
  [[[0, 2, 0.75], [6, 2, 0.8], [10, 3, 0.6]], [[3, 2, 0.65], [6, 2, 0.8], [14, 2, 0.7]], [[0, 5, 0.75], [11, 3, 0.7]]],
  [[], [[6, 1, 0.45]]],
];

/** random — своя случайность: с ней проверка может сыграть одно и то же дважды. */
export function createTune(random = Math.random) {
  const pick = (list) => list[Math.floor(random() * list.length)];
  const some = (chance) => random() < chance;

  let verse = 'sunny';
  let count = 0; // сколько тактов куплета уже сыграно
  let again = true; // куплет обычно повторяется с другими напевами
  let song = [];
  let sung = []; // последние напевы: скоро их не повторяем
  let breath = 0; // сколько кусочков подряд пел вибрафон: и ему надо передохнуть

  const chordsOf = (name, bar) => PIECES[VERSES[name].pieces[(bar >> 1) % 2]].chords[bar % 2].split(' ').map((one) => CHORDS[one]);

  /** Что будет после этого куплета. */
  function follow(mood) {
    const { next, tense } = VERSES[verse];
    if (mood >= 2) return tense ? (verse === 'creep' ? 'hunt' : 'creep') : pick(['creep', 'hunt']);
    return pick(next);
  }

  /** Напев, которого давно не было, иногда без одной ноты: так он каждый раз чуть другой. */
  function sing(songs) {
    const text = pick(songs.filter((one) => !sung.includes(one)).concat(sung.length < 4 ? [] : songs.filter((one) => one === sung[0])));
    if (!text) return [];
    sung = sung.concat(text).slice(-4);
    const notes = text.split(' ').map((item) => {
      const [step, name] = item.split(':');
      return [Number(step), pitch(name)];
    });
    if (notes.length > 5 && some(0.35)) notes.splice(1 + Math.floor(random() * (notes.length - 2)), 1);
    return notes;
  }

  /** Бас: спокойно держит ноту, а чем напряжённее, тем ровнее шагает. */
  function walk(mood, chord, second, ahead) {
    const { root, third } = chord;
    // Последняя нота такта подводит к следующему аккорду, на полтона или тон.
    const lead = ahead + pick(ahead > root ? [-1, -2] : [1, 2, -1]);
    if (second) {
      const shift = second.root;
      return mood ? [[0, root, 6, 0.9], [6, root, 1.5, 0.4], [8, shift, 5, 0.85], [14, lead, 2, 0.6]] : [[0, root, 7, 0.85], [8, shift, 7, 0.8]];
    }
    const fifth = root + (root > 40 ? -5 : 7);
    if (mood === 0) return some(0.5) ? [[0, root, 14, 0.85]] : [[0, root, 9, 0.85], [10, fifth, 5, 0.55]];
    if (mood === 1) {
      return pick([
        [[0, root, 5, 0.95], [6, root, 1.5, 0.4], [10, fifth, 3, 0.75], [14, lead, 2, 0.6]],
        [[0, root, 6, 0.95], [7, fifth, 2, 0.5], [10, root, 4, 0.75]],
        [[0, root, 3, 0.95], [3, root, 3, 0.5], [8, fifth, 4, 0.7], [12, root + third - (root > 40 ? 12 : 0), 3, 0.55], [15, lead, 1, 0.5]],
      ]);
    }
    const steps = [[0, root, 3.6, 0.95], [4, root + pick([third, 2, 7 - (root > 40 ? 12 : 0)]), 3.6, 0.8], [8, fifth, 3.6, 0.85], [12, lead, 3.6, 0.8]];
    if (some(0.5)) steps.push([pick([3, 7, 11]), root, 0.8, 0.35]);
    return steps;
  }

  /** Ударные: только шорохи и щелчки пальцами. Стучат в игре кубики. */
  function beat(mood, odd) {
    const out = [];
    const add = (voice, step, gain) => out.push([step, voice, 0, gain * (0.88 + 0.24 * random()), 0]);
    if (mood === 0) {
      add('brush', 4, 0.22);
      add('brush', 12, 0.26);
      return out;
    }
    if (mood === 3) {
      add('kick', 0, 0.5);
      for (const step of [4, 12]) add('snap', step, 0.8);
      for (let step = 0; step < 16; step += 2) add('hat', step, step % 4 ? 0.55 : 0.3);
      return out;
    }
    add('kick', 0, 0.9);
    add('kick', 10, 0.6);
    if (odd) add('kick', 7, 0.35);
    add('brush', 4, 0.75);
    add('brush', 12, 0.8);
    if (some(0.5)) add('brush', pick([7, 9, 15]), 0.22);
    for (let step = 0; step < 16; step += 2) add('hat', step, step % 4 ? 0.62 : 0.36);
    if (some(0.4)) add('hat', pick([3, 7, 11, 15]), 0.25);
    if (mood === 2) {
      for (let step = 0; step < 16; step++) add('shaker', step, step % 4 === 0 ? 0.6 : step % 2 ? 0.28 : 0.45);
      add('snap', 4, 0.55);
      add('snap', 12, 0.6);
    }
    return out;
  }

  return {
    /**
     * Следующий такт: для каждого настроения свой список нот
     * [шаг, инструмент, высота, сила, сколько шагов держать].
     */
    bar(mood) {
      if (count === 4) {
        if (again && mood < 2 === !VERSES[verse].tense) again = false;
        else {
          verse = follow(mood);
          again = some(0.6);
        }
        count = 0;
      }
      const bar = count++;
      const chords = chordsOf(verse, bar);
      const [chord, second] = chords;
      // Куда вести бас: первый аккорд следующего такта. В конце куплета — обычно домой.
      const ahead = bar < 3 ? chordsOf(verse, bar + 1)[0].root : chordsOf(again ? verse : VERSES[verse].next[0], 0)[0].root;

      if (bar % 2 === 0) {
        song = some(breath < 2 ? 0.6 : 0.2) ? sing(PIECES[VERSES[verse].pieces[bar >> 1]].songs) : [];
        breath = song.length ? breath + 1 : 0;
      }
      const now = song.filter(([step]) => step >> 4 === bar % 2);
      const melody = now.map(([step, note], i) => {
        const next = song[song.findIndex((one) => one[0] === step) + 1];
        return [step % 16, 'bell', note, step % 8 === 0 ? 0.85 : 0.66 + 0.1 * (i % 2), next ? next[0] - step + 1 : 12];
      });

      return Array.from({ length: MOODS }, (_, m) => {
        const notes = beat(m, bar % 2);
        for (const [step, note, hold, gain] of walk(m, chord, second, ahead)) notes.push([step, 'bass', note, gain, hold]);
        let comp = pick(COMPS[m]);
        if (second && m < 3) comp = [[0, 6, 0.75], [8, 6, 0.7]];
        for (const [step, hold, gain] of comp) {
          (step >= 8 && second ? second : chord).keys.forEach((note, i) => notes.push([step + i * 0.09, 'keys', note, gain * (0.9 + 0.2 * random()), hold]));
        }
        if (m < 3) {
          for (const note of chord.keys.slice(0, 3)) notes.push([0, 'pad', note, second ? 0.5 : 0.8, second ? 7 : 0]);
          if (second) for (const note of second.keys.slice(0, 3)) notes.push([8, 'pad', note, 0.6, 0]);
        }
        // Чем напряжённее, тем реже поёт вибрафон.
        if (m < 2 || (m === 2 && song.length < 7)) notes.push(...melody);
        return notes.sort((a, b) => a[0] - b[0]);
      });
    },
  };
}
