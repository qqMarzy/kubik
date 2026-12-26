// Темы: восемь небольших пьес, которые идут одна за другой. Здесь то, что сочинено заранее, —
// аккорды, темп, кто играет и как всё развивается; сами ноты каждый раз чуть другие, их
// складывает tune.js.
//
// parts — куплеты: такты через «|», в одном такте аккордов бывает два. plan — порядок куплетов и
// кто в них играет: comp — аккорды, bass, beat, air — ответы и напевы поверх. Числа — насколько
// густо играть. by — в этом куплете аккорды берёт другой инструмент, glow — под ними тянется ещё
// один. key — на сколько полутонов сдвинуть звуки игры, чтобы они были в тон, gain — поправка
// громкости, чтобы темы звучали вровень. fifths — тональность: сколько в ней диезов, а со знаком
// минус — бемолей; соседние темы берутся из близких тональностей.
// tunes — готовые напевы, «шаг:нота:сколько держать»; в такте 16 шагов, на три — 12.

export const THEMES = [
  {
    // Плед: медленный, с ленцой. Пианино, контрабас, щётки.
    id: 'plaid', fifths: -1, gain: 0.83, pace: 0, tempo: 74, steps: 16, swing: 0.3, key: 0, home: 'Fmaj9',
    parts: {
      A: 'Fmaj9 | Em7b5 A7b13 | Dm9 | Cm9 F13 | Bbmaj9 | Bbm69 | Am7 D7b9 | Gm9 Csus',
      B: 'Bbmaj9 | Csus | Am7 | Dm9 | Gm9 | Csus | Fmaj9 | Cm9 F13',
      C: 'Bbmaj9 | Csus | Am7 | Dm9 | Gm9 | Bbm69 | Fmaj9 | Gm9 Csus',
    },
    comp: { who: 'piano', style: 'bloom', low: 48, high: 76, size: 5 },
    glow: { who: 'tines', low: 52, high: 71, size: 3 },
    lead: ['vibes', 'tines'],
    bass: 'ballad', beat: 'brushes',
    line: { A: '76 74 73 72 70 69 69 67 67 66 65 65' }, // верхние ноты аккордов: сползают по полтона
    tunes: {
      A: [
        '4:A4:2 6:C5:2 8:E5:7|0:D5:7 8:C#5:7|2:C5:2 4:A4:9|4:G4:2 6:Bb4:2 8:A4:7|2:D5:2 4:C5:2 6:A4:8|4:G4:2 6:Bb4:2 8:C5:7|0:C5:6 8:A4:3 12:F#4:4|2:Bb4:2 4:A4:3 8:G4:7',
        '2:C5:2 4:E5:9||6:F5:2 8:E5:2 10:C5:6|0:Bb4:6 8:A4:7||4:Db5:2 6:C5:2 8:G4:7|4:G4:4 8:F#4:6|',
      ],
      B: ['0:D5:4 6:C5:2 8:A4:7|4:G4:2 6:A4:2 8:Bb4:7|2:C5:2 4:G4:9|4:A4:2 6:C5:2 8:E5:7|0:D5:4 6:Bb4:2 8:A4:7|2:G4:2 4:D5:3 8:Bb4:7|0:A4:13|'],
    },
    plan: [
      ['A', { comp: 1 }], ['A', { comp: 2, bass: 1, beat: 1 }], ['B', { comp: 1, bass: 2, beat: 2, air: 1, glow: 1 }], ['A', { comp: 2, bass: 2, beat: 2, air: 'tune' }],
      ['B', { comp: 1, bass: 1, beat: 2, by: 'tines', air: 1 }], ['C', { comp: 2, bass: 2, beat: 2, glow: 1 }], ['A', { comp: 2, bass: 1, beat: 1, air: 1 }],
    ],
  },
  {
    // Веранда: летняя босса. Нейлоновая гитара, контрабас, шейкер.
    id: 'veranda', fifths: 2, gain: 0.77, pace: 1, tempo: 122, steps: 16, swing: 0, key: 2, home: 'D69',
    parts: {
      A: 'Dmaj9 | Dmaj9 | Bm9 | Bm9 | Em9 | A13 | F#m7 | B7b9 | Em9 | Gm69 | F#m7 | Fdim | Em9 | Asus | D69 | Asus',
      B: 'Gmaj9 | Gmaj9 | C9#11 | C9#11 | F#m7 | F#m7 | B7b9 | B7b9 | Em9 | Em9 | Gm69 | Gm69 | Dmaj9 | Bm9 | Em9 | Asus',
    },
    comp: { who: 'nylon', style: 'bossa', low: 50, high: 72, size: 4 },
    glow: { who: 'tines', low: 53, high: 72, size: 3 },
    lead: ['vibes', 'piano'],
    bass: 'bossa', beat: 'shaker',
    tunes: {
      A: [
        '2:A4:2 4:B4:2 6:C#5:7 14:E5:2|0:C#5:12|2:A4:2 4:B4:2 6:D5:7 14:F#5:2|0:C#5:12|2:B4:2 4:D5:2 6:F#5:7 14:E5:2|0:F#5:7 8:E5:2 10:C#5:6|0:E5:11|2:D#5:5 8:C5:7|0:B4:6 6:D5:2 8:F#5:8|0:E5:7 8:D5:2 10:Bb4:6|0:A4:6 6:C#5:2 8:E5:8|0:D5:7 8:B4:7|0:D5:4 4:B4:2 6:G4:9|2:B4:2 4:D5:2 6:F#5:9|0:E5:14|',
        '||6:F#5:2 8:E5:2 10:D5:6|0:C#5:10|||4:C#5:2 6:E5:9|0:D#5:6 8:C5:7|||6:A4:2 8:C#5:2 10:E5:6|0:D5:13||6:F#5:2 8:E5:2 10:D5:6|0:B4:13|',
      ],
      B: ['|4:F#5:2 6:D5:8|0:E5:6 6:D5:2 8:F#5:8|0:E5:12||4:C#5:2 6:E5:2 8:A5:7|0:A5:6 6:F#5:2 8:D#5:7|0:C5:12||4:B4:2 6:D5:2 8:G5:7|0:G5:6 6:E5:2 8:D5:7|0:Bb4:12|0:A4:6 6:C#5:8|||'],
    },
    plan: [
      ['A', { comp: 1, beat: 1 }], ['A', { comp: 2, bass: 1, beat: 1, air: 1 }], ['B', { comp: 2, bass: 2, beat: 2, glow: 1 }], ['A', { comp: 1, bass: 2, beat: 2, air: 'tune' }],
      ['B', { comp: 1, bass: 1, beat: 1, by: 'tines', air: 1 }], ['A', { comp: 2, bass: 2, beat: 2, air: 1 }],
    ],
  },
  {
    // Карусель: неспешный джазовый вальс. Электропианино, арфа, контрабас, щётки.
    id: 'carousel', fifths: 1, gain: 1.06, pace: 1, tempo: 112, steps: 12, swing: 0.2, key: 0, home: 'Gmaj9',
    parts: {
      A: 'Gmaj9 | Gmaj9 | Cmaj9 | Cmaj9 | Bm7 | E7b9 | Am9 | Dsus | Gmaj9 | Dm9 | Cmaj9 | F9#11 | Bm7 | E7b9 | Am9 Dsus | G69',
      B: 'Em9 | Em9 | Cmaj9 | Cmaj9 | Am9 | Am9 | Dsus | Dsus | Bm7 | Em9 | Cmaj9 | Cm69 | Bm7 | E7b9 | Am9 | Dsus',
    },
    comp: { who: 'tines', style: 'waltz', low: 53, high: 76, size: 4 },
    lead: ['harp', 'vibes'],
    bass: 'waltz', beat: 'waltz',
    tunes: {
      A: ['0:B4:6 6:D5:2 8:F#5:4|0:E5:10|0:D5:4 4:E5:2 6:G5:6|0:B4:10|0:D5:6 6:F#5:6|0:F5:4 4:D5:2 6:B4:6|0:C5:6 6:E5:6|0:B4:11|0:D5:6 6:B4:2 8:A4:4|0:C5:4 4:A4:2 6:F4:6|0:G4:6 6:B4:2 8:E5:4|0:D5:10|0:F#5:6 6:D5:6|0:G#4:6 6:B4:6|0:C5:6 6:A4:6|0:B4:11'],
      B: ['0:G5:6 6:F#5:6|0:B4:11|0:E5:6 6:D5:6|0:G4:11|0:B4:4 4:C5:2 6:E5:6|0:G5:11||0:E5:4 4:D5:2 6:B4:6|0:A4:11||0:B4:6 6:D5:6|0:Eb5:6 6:D5:2 8:C5:4|0:D5:11|0:B4:6 6:F5:6|0:E5:4 4:C5:2 6:B4:6|0:A4:11'],
    },
    plan: [
      ['A', { comp: 1 }], ['A', { comp: 2, bass: 1, beat: 1 }], ['B', { comp: 2, bass: 2, beat: 1, air: 1 }], ['A', { comp: 1, bass: 2, beat: 2, air: 'tune' }],
      ['B', { comp: 1, bass: 1, beat: 2, by: 'piano' }], ['A', { comp: 2, bass: 2, beat: 2, air: 1 }],
    ],
  },
  {
    // Фонарики: светлая и простая. Гитара перебором, калимба, контрабас.
    id: 'lanterns', fifths: 0, gain: 0.95, pace: 1, tempo: 92, steps: 16, swing: 0.1, key: 0, home: 'Cmaj9',
    parts: {
      A: 'Cmaj9 | Am9 | Fmaj9 | Gsus | Em7 | Am9 | Dm9 | Gsus',
      B: 'Fmaj9 | G69 | Em7 | Am9 | Dm9 | Em7 | Fmaj9 | Gsus',
      C: 'Am9 | Em7 | Fmaj9 | C69 | Dm9 | Am9 | Fmaj9 | Gsus',
    },
    comp: { who: 'nylon', style: 'pick', low: 50, high: 71, size: 4 },
    lead: ['kalimba', 'marimba'],
    bass: 'folk', beat: 'soft',
    tunes: {
      A: ['0:E5:2 2:G5:2 4:D5:4 10:B4:2 12:E5:4|2:C5:2 4:B4:2 6:G4:6|0:A4:2 2:C5:2 4:G5:4 10:E5:2 12:C5:4|2:D5:2 4:E5:2 6:D5:8|0:B4:2 2:D5:2 4:G5:4 10:E5:2 12:D5:4|2:C5:2 4:B4:2 6:E5:6|0:F5:2 2:E5:2 4:C5:4 10:A4:2 12:E5:4|2:D5:2 4:C5:2 6:D5:8'],
      B: ['0:A4:4 6:C5:2 8:E5:6|0:D5:4 6:B4:2 8:G4:6|0:G4:4 6:B4:2 8:D5:6|0:C5:10|0:F5:4 6:E5:2 8:C5:6|0:D5:4 6:B4:2 8:G4:6|0:A4:4 6:C5:2 8:G5:6|0:E5:4 6:D5:8'],
    },
    plan: [
      ['A', { comp: 1 }], ['A', { comp: 2, air: 1 }], ['B', { comp: 2, bass: 1, beat: 1 }], ['A', { comp: 2, bass: 1, beat: 1, air: 'tune' }], ['C', { comp: 1, bass: 2, beat: 2, air: 1 }],
      ['B', { comp: 2, bass: 2, beat: 2, air: 'tune' }], ['A', { comp: 1, bass: 1, beat: 2, by: 'harp' }], ['C', { comp: 2, bass: 2, beat: 1, air: 1 }], ['A', { comp: 1, bass: 1, air: 1 }],
    ],
  },
  {
    // Поздний чай: тягучие шесть восьмых. Джазовая гитара, электропианино, щётки.
    id: 'tea', fifths: -3, gain: 1.09, pace: 0, tempo: 56, steps: 12, pulse: 6, swing: 0, key: -2, home: 'Ebmaj9',
    parts: {
      A: 'Ebmaj9 | Cm9 | Abmaj9 | Abm69 | Gm7 | C7b9 | Fm9 | Bbsus',
      B: 'Abmaj9 | Bbsus | Gm7 | Cm9 | Fm9 | Gm7 C7b9 | Fm9 | Bbsus',
    },
    comp: { who: 'arch', style: 'six', low: 51, high: 72, size: 4 },
    glow: { who: 'tines', low: 51, high: 70, size: 3, always: true },
    lead: ['tines', 'vibes'],
    bass: 'six', beat: 'six',
    tunes: {
      A: ['2:Bb4:2 4:C5:2 6:D5:6|0:Eb5:2 2:D5:2 4:Bb4:8|2:C5:2 4:Eb5:2 6:G5:6|0:F5:5 6:Eb5:2 8:B4:4|0:Bb4:5 6:D5:6|0:Db5:4 4:Bb4:2 6:G4:6|0:Ab4:4 4:C5:2 6:Eb5:6|0:C5:11'],
      B: ['0:C5:5 6:Eb5:2 8:G5:4|0:F5:4 4:Eb5:2 6:C5:6|0:D5:5 6:F5:6|0:Eb5:4 4:D5:2 6:Bb4:6|0:Ab4:5 6:C5:2 8:Eb5:4|0:D5:5 6:Db5:6|0:C5:4 4:Ab4:2 6:G4:6|0:F4:11'],
    },
    plan: [
      ['A', { comp: 1 }], ['A', { comp: 2, bass: 1 }], ['B', { comp: 1, bass: 2, beat: 1, air: 1 }], ['A', { comp: 2, bass: 2, beat: 2, air: 'tune' }], ['A', { comp: 1, bass: 1, beat: 2 }],
      ['B', { comp: 2, bass: 2, beat: 2, air: 1 }], ['A', { comp: 1, bass: 2, beat: 2 }], ['B', { comp: 1, bass: 1, beat: 1, air: 'tune' }], ['A', { comp: 2, bass: 1, beat: 1, air: 1 }],
    ],
  },
  {
    // Огни: мягкий вечерний грув. Джазовая гитара, электропианино, вибрафон.
    id: 'lights', fifths: -1, gain: 1.08, pace: 2, tempo: 90, steps: 16, swing: 0.34, key: 0, home: 'Dm9',
    parts: {
      A: 'Gm9 | C13 | Fmaj9 | Bbmaj9 | Em7b5 | A7b13 | Dm9 | Dm9',
      B: 'Bbmaj9 | Am7 | Gm9 | Fmaj9 | Bbmaj9 | Am7 | Gm9 | Csus',
    },
    comp: { who: 'arch', style: 'bounce', low: 51, high: 72, size: 4 },
    glow: { who: 'tines', low: 50, high: 70, size: 3, always: true },
    lead: ['vibes', 'tines'],
    bass: 'groove', beat: 'groove',
    tunes: {
      A: [
        '4:D5:2 6:F5:2 8:A5:5 14:G5:2|0:E5:10|4:C5:2 6:E5:2 8:G5:5 14:F5:2|0:D5:10|4:Bb4:2 6:D5:2 8:G5:5 14:F5:2|0:C#5:10|2:C5:2 4:D5:2 6:F5:2 8:A5:7|',
        '0:A4:3 4:Bb4:2 6:D5:8|2:C5:2 4:A4:9||0:F5:3 4:D5:2 6:A4:8|4:G4:2 6:Bb4:2 8:D5:6|0:Db5:3 4:Bb4:2 6:G4:8|0:F4:12|',
      ],
      B: ['0:D5:6 8:F5:6|0:E5:6 8:C5:6|0:Bb4:6 8:D5:6|0:C5:12|0:D5:6 8:F5:6|0:G5:6 8:E5:6|0:F5:4 6:D5:2 8:Bb4:6|0:C5:12'],
    },
    plan: [
      ['A', { comp: 1 }], ['A', { comp: 2, bass: 1, beat: 1 }], ['B', { comp: 1, bass: 2, beat: 2, air: 1 }], ['A', { comp: 1, bass: 2, beat: 2, air: 'tune' }], ['B', { comp: 2, bass: 2, beat: 2 }],
      ['A', { comp: 2, bass: 2, beat: 2, air: 1 }], ['B', { comp: 1, bass: 1, beat: 1, by: 'tines', air: 1 }], ['A', { comp: 2, bass: 2, beat: 2 }], ['A', { comp: 1, bass: 1, beat: 1, air: 1 }],
    ],
  },
  {
    // Гамак: ленивый островной ритм. Гитара коротко и на слабую долю, маримба, контрабас.
    id: 'hammock', fifths: 1, gain: 1.02, pace: 1, tempo: 76, steps: 16, swing: 0.22, key: 0, home: 'Gmaj9',
    parts: {
      A: 'Gmaj9 | Em9 | Cmaj9 | Dsus | Gmaj9 | Em9 | Am9 | Dsus',
      B: 'Cmaj9 | Bm7 | Am9 | G69 | Cmaj9 | Bm7 | Am9 | Dsus',
    },
    comp: { who: 'nylon', style: 'skank', low: 54, high: 74, size: 4 },
    glow: { who: 'tines', low: 50, high: 69, size: 3, always: true },
    lead: ['marimba', 'nylon'],
    bass: 'dub', beat: 'drop',
    tunes: {
      A: ['2:B4:2 4:D5:2 6:B4:3 10:A4:2 12:F#4:4|2:G4:2 4:B4:2 6:F#4:8|2:E4:2 4:G4:2 6:B4:3 10:A4:2 12:G4:4|2:E4:2 4:G4:2 6:A4:8|2:B4:2 4:D5:2 6:F#5:3 10:E5:2 12:D5:4|2:B4:2 4:G4:2 6:F#4:8|2:G4:2 4:C5:2 6:E5:3 10:D5:2 12:C5:4|2:B4:2 4:A4:2 6:E4:8'],
      B: ['0:E5:3 4:D5:2 6:B4:8|0:D5:3 4:A4:2 6:F#4:8|0:C5:3 4:B4:2 6:G4:8|0:A4:3 4:B4:2 6:D5:8|0:E5:3 4:G5:2 6:D5:8|0:D5:3 4:F#5:2 6:A4:8|0:C5:3 4:E5:2 6:B4:8|0:A4:10'],
    },
    plan: [
      ['A', { comp: 1 }], ['A', { comp: 1, bass: 1, beat: 1 }], ['B', { comp: 2, bass: 2, beat: 2, air: 1 }], ['A', { comp: 1, bass: 2, beat: 2, air: 'tune' }], ['B', { comp: 1, bass: 1, beat: 2 }],
      ['A', { comp: 2, bass: 2, beat: 2, air: 1 }], ['B', { comp: 1, bass: 2, beat: 2, air: 'tune' }], ['A', { comp: 1, bass: 1, beat: 1 }],
    ],
  },
  {
    // Кошачий шаг: лёгкий свинг на цыпочках. Струнные щипком, маримба, контрабас.
    id: 'cat', fifths: 0, gain: 1.13, pace: 2, tempo: 104, steps: 16, swing: 0.62, key: 0, home: 'Am69',
    parts: {
      A: 'Am69 | Am69 | D13 | D13 | Am69 | Fmaj9 | Bm7b5 E7b9 | Am69',
      B: 'Dm69 | Dm69 | Am69 | Am69 | Bm7b5 | E7b9 | Am69 | E7b9',
      C: 'Fmaj9 | Fmaj9 | Cmaj9 | Cmaj9 | Dm9 | Bm7b5 E7b9 | Am69 | Am69',
    },
    comp: { who: 'pizz', style: 'hop', low: 52, high: 74, size: 3 },
    close: 'marimba', // щипок не тянется, поэтому последний аккорд за маримбой
    lead: ['marimba', 'arch'],
    bass: 'two', beat: 'tip',
    tunes: {
      A: ['0:E4:2 2:A4:2 4:B4:2 6:C5:3 12:B4:2 14:A4:2|2:F#4:2 4:A4:6|0:F#4:2 2:A4:2 4:B4:2 6:C5:3 12:B4:2 14:A4:2|4:E4:8|0:E4:2 2:A4:2 4:B4:2 6:C5:3 12:E5:3|0:D5:2 2:C5:2 4:A4:8|4:F4:2 6:D4:2 8:E4:2 10:G#4:2 12:B4:3|0:A4:8'],
      C: ['4:A4:2 6:C5:2 8:E5:4|0:G5:3 6:E5:6|4:G4:2 6:B4:2 8:D5:4|0:E5:10|4:F4:2 6:A4:2 8:C5:4|0:D5:4 8:B4:2 10:G#4:4|0:A4:10|'],
    },
    plan: [
      ['A', { comp: 1, bass: 1 }], ['A', { comp: 2, bass: 1, beat: 1 }], ['B', { comp: 1, bass: 2, beat: 2 }], ['A', { comp: 1, bass: 2, beat: 2, air: 'tune' }], ['C', { comp: 2, bass: 2, beat: 2, air: 1 }],
      ['A', { comp: 2, bass: 1, beat: 1, by: 'arch' }], ['B', { comp: 1, bass: 2, beat: 2, air: 1 }], ['C', { comp: 1, bass: 1, beat: 2, air: 'tune' }], ['A', { comp: 1, bass: 2, beat: 1, air: 1 }],
    ],
  },
];

/** Какие инструменты нужны теме: по одной ленте на каждый. */
export function cast({ comp, glow, lead, close, plan }) {
  const names = [comp.who, 'bass', 'beat'].concat(glow ? glow.who : [], close || [], lead, ...plan.map(([, { by }]) => by || []));
  return names.filter((name, i) => names.indexOf(name) === i);
}
