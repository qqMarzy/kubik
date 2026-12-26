// Аккорды: из каких нот они сложены, как их взять рядом с предыдущим и чем петь поверх.

const NAMES = { C: 0, Db: 1, 'C#': 1, D: 2, Eb: 3, 'D#': 3, E: 4, F: 5, Gb: 6, 'F#': 6, G: 7, Ab: 8, 'G#': 8, A: 9, Bb: 10, 'A#': 10, B: 11 };

/** 'A4' → 69: номер ноты, как в MIDI. */
export const pitch = (name) => NAMES[name.slice(0, -1)] + 12 * (Number(name.slice(-1)) + 1);

// Ступени от основного тона, полутонами. need — без них аккорд не узнать, rest — краски, scale —
// ноты, которые звучат поверх аккорда мягко. Основной тон берёт бас, поэтому здесь его почти нет.
const KINDS = {
  maj9: { need: [4, 11], rest: [2, 7, 9], scale: [0, 2, 4, 7, 9, 11] },
  69: { need: [4, 9], rest: [2, 7], scale: [0, 2, 4, 7, 9] },
  m9: { need: [3, 10], rest: [2, 7, 5], scale: [0, 2, 3, 5, 7, 10] },
  m7: { need: [3, 10], rest: [7, 5], scale: [0, 3, 5, 7, 10] },
  m69: { need: [3, 9], rest: [2, 7], scale: [0, 2, 3, 5, 7, 9] },
  13: { need: [4, 10], rest: [9, 2, 7], scale: [0, 2, 4, 7, 9, 10] },
  sus: { need: [5, 10], rest: [2, 9, 7], scale: [0, 2, 5, 7, 9, 10] },
  '7b9': { need: [4, 10], rest: [1, 7, 8], scale: [1, 4, 5, 7, 8, 10] },
  '7b13': { need: [4, 10], rest: [8, 1, 0], scale: [0, 1, 4, 5, 8, 10] },
  '9#11': { need: [4, 10], rest: [2, 6, 9], scale: [0, 2, 4, 6, 9, 10] },
  m7b5: { need: [3, 6, 10], rest: [0, 5], scale: [0, 3, 5, 6, 10] },
  dim: { need: [0, 3, 6, 9], rest: [], scale: [0, 3, 6, 9] },
};

const chords = {};

/** 'F#m7' → { name, root: 6, need, rest, scale }: ступени уже переведены в ноты от до. */
export function chord(name) {
  if (!chords[name]) {
    const [, root, kind] = /^([A-G][b#]?)(.*)$/.exec(name);
    const { need, rest, scale } = KINDS[kind], base = NAMES[root], shift = (list) => list.map((v) => (v + base) % 12);
    chords[name] = { name, root: base, need: shift(need), rest: shift(rest), scale: shift(scale) };
  }
  return chords[name];
}

/** Ближайшая к near нота с таким именем (0–11) от low до high. */
export function closest(name, near, low, high) {
  let best = null;
  for (let note = low; note <= high; note++) if (note % 12 === name && (best === null || Math.abs(note - near) < Math.abs(best - near))) best = note;
  return best === null ? near : best;
}

/** Трутся ли две ноты друг о друга: полутон или малая нона. */
export const rubs = (a, b) => Math.abs(a - b) === 1 || Math.abs(a - b) === 13;

/** Все способы взять ноты names между low и high, не ближе и не шире, чем удобно руке и слуху. */
function ways(names, low, high) {
  const out = [];
  const grow = (taken, left) => {
    if (!left.length) {
      out.push(taken);
      return;
    }
    const floor = taken.length ? taken[taken.length - 1] : low - 1;
    left.forEach((name, i) => {
      for (let note = floor + 1; note <= high; note++) {
        if (note % 12 !== name) continue;
        const gap = note - floor;
        if (taken.length && gap > 9) break; // дыра в середине
        if (taken.length && gap < 3 && note < 57) break; // внизу тесно — каша
        if (taken.length && gap === 1 && left.length === 1) break; // полутон сверху режет слух
        if (taken.some((one) => note - one === 13)) break;
        grow(taken.concat(note), left.filter((other, k) => k !== i));
        break;
      }
    });
  };
  grow([], names);
  return out;
}

/**
 * Взять аккорд size нотами рядом с last — тем, что звучало до него: так гармония перетекает,
 * а не скачет. top — куда хочется привести верхнюю ноту: из верхних нот складывается мелодия.
 * tune — ноты, которые будут петь поверх: с ними аккорд не должен тереться.
 */
export function voicing({ need, rest }, { low, high, size = 4, last = null, top = null, tune = [], random = Math.random }) {
  const middle = (low + high) / 2, options = [];
  const spare = size - need.length;
  const colours = spare <= 0 ? [[]] : rest.length <= spare ? [rest] : pickings(rest, spare);
  colours.forEach((some, rank) => {
    for (const way of ways(need.slice(0, size).concat(some), low, high)) {
      const above = way[way.length - 1], centre = way.reduce((sum, v) => sum + v, 0) / way.length;
      let cost = rank * 0.7 + Math.abs(centre - middle) * 0.35 + random() * 1.4;
      way.forEach((note, i) => {
        if (i && note - way[i - 1] === 1) cost += note < 61 ? 2.6 : 1.1; // полутон внизу мутит
        cost += tune.filter((one) => rubs(one, note)).length * 2.5;
      });
      if (last) {
        const old = last[last.length - 1];
        cost += way.reduce((sum, v) => sum + Math.min(...last.map((one) => Math.abs(one - v))), 0) * 0.55 + Math.abs(above - old) * 0.45;
        if (above === old) cost += 0.5;
      }
      if (top !== null) cost += Math.abs(above - top) * 1.3;
      options.push({ way, cost });
    }
  });
  if (!options.length) return [];
  return options.reduce((a, b) => (b.cost < a.cost ? b : a)).way;
}

function pickings(list, count) {
  if (!count) return [[]];
  const out = [];
  list.forEach((one, i) => pickings(list.slice(i + 1), count - 1).forEach((more) => out.push([one].concat(more))));
  return out;
}
