// Карта вечера: извилистая дорога с развилками, каждый раз новая. Бывает в один конец — и кольцом, по которому идут
// несколько кругов.
//
// Дорогу сначала намечаем на редкой сетке из треугольников: по ней легко пройти, не наступая на свой
// след, а свободные узлы и рёбра достаются ответвлениям, и пересечься они не могут. Потом углы
// сглаживаем, ставим клетки через равные шаги и расталкиваем те, что оказались слишком близко.
//
// Всё измеряется в шагах — расстояниях между соседними клетками. Клетки главной дороги — от 0 (старт)
// до length (финиш), за ними по порядку идут клетки ответвлений. У кольца старт и финиш — одна площадка: клетка
// length лежит там же, где 0, и кто до неё дошёл, тот закончил круг.

const EDGE = 3.6; // шагов в одном ребре сетки
const ROW = 0.866; // высота ряда в рёбрах
const JITTER = 0.2; // на сколько рёбер узел сдвинут со своего места
const WIDE = 1.95; // во сколько раз карта шире, чем выше: как экран телевизора
const SPARE = 1.7, ROOM = 1.95; // во сколько раз узлов на сетке больше, чем нужно дороге и кольцу: внутри него ещё и улицы
const DOOR = [1.75, 1.5]; // от старта до первой клетки и от последней до финиша: эти площадки больше
const TRIES = 60; // столько дорог намечаем, прежде чем взять лучшую
const STEPS = 14; // точек кривой на одно ребро

const between = (random, a, b) => a + random() * (b - a);
const pick = (random, list) => list[Math.floor(random() * list.length)];
const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const sum = (list) => list.reduce((all, one) => all + one, 0);

function shuffle(random, list) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const k = Math.floor(random() * (i + 1));
    [out[i], out[k]] = [out[k], out[i]];
  }
  return out;
}

// ---------- Сетка и дорога по ней ----------

function makeGrid(edges, spare) {
  // Сетка таких размеров, чтобы и узлов хватило, и карта вышла похожей на экран.
  let rows = 3, cols = 3, best = Infinity;
  for (let r = 3; r < 8; r++) {
    for (let c = 3; c < 14; c++) {
      const off = Math.abs(Math.log((c - 0.5) / ((r - 1) * ROW) / WIDE)) + 0.7 * Math.abs(Math.log((r * c) / ((edges + 1) * spare)));
      if (off < best) [rows, cols, best] = [r, c, off];
    }
  }
  const spots = [], near = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) spots.push([c + (r % 2) / 2, r * ROW]);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const odd = r % 2, beside = [[c - 1, r], [c + 1, r], [c - 1 + odd, r - 1], [c + odd, r - 1], [c - 1 + odd, r + 1], [c + odd, r + 1]];
      near.push(beside.filter(([x, y]) => x >= 0 && x < cols && y >= 0 && y < rows).map(([x, y]) => y * cols + x));
    }
  }
  return { rows, cols, spots, near };
}

/** Насколько прямо идёт дорога a → b → c: 1 — прямо, меньше нуля — почти назад. */
function straight(spots, a, b, c) {
  const [ax, ay] = spots[a], [bx, by] = spots[b], [cx, cy] = spots[c];
  return (bx - ax) * (cx - bx) + (by - ay) * (cy - by);
}

/** Случайная дорога из edges рёбер, которая нигде не наступает на свой след; null — зашла в тупик. */
function wander({ spots, near }, edges, random) {
  const way = [Math.floor(random() * spots.length)], used = new Set(way);
  while (way.length <= edges) {
    const at = way[way.length - 1], before = way[way.length - 2];
    const free = near[at].filter((next) => !used.has(next));
    if (!free.length) return null;
    // Туда, откуда меньше выходов, идём охотнее: дорога петляет и не бросает углы. Прямо и круто назад — реже.
    const weights = free.map((next) => {
      const exits = near[next].filter((one) => !used.has(one)).length, turn = before === undefined ? 0.5 : straight(spots, before, at, next);
      return (turn > 0.9 ? 0.55 : turn < 0 ? 0.5 : 1) / (0.6 + exits);
    });
    let left = random() * sum(weights), k = 0;
    while (k < free.length - 1 && (left -= weights[k]) > 0) k++;
    way.push(free[k]);
    used.add(free[k]);
  }
  return way;
}

/** Случайное кольцо из edges рёбер: сначала оно идёт по краю сетки, потом мнём его, пока не станет извилистым. */
function encircle({ rows, cols, near }, edges, random) {
  const way = [];
  for (let c = 0; c < cols; c++) way.push(c);
  for (let r = 1; r < rows; r++) way.push(r * cols + cols - 1);
  for (let c = cols - 2; c >= 0; c--) way.push((rows - 1) * cols + c);
  for (let r = rows - 2; r > 0; r--) way.push(r * cols);
  const used = new Set(way), at = (i) => way[(i + way.length) % way.length];
  for (let turn = 0; turn < 900; turn++) {
    if (turn > 120 && way.length === edges) return way;
    // Срезать угол или, наоборот, вдавить и вытянуть ребро. Чем дальше от нужной длины, тем охотнее к ней.
    const i = Math.floor(random() * way.length), longer = random() < Math.min(0.85, Math.max(0.15, 0.5 + (edges - way.length) * 0.12));
    if (longer) {
      const one = pick(random, near[at(i)].filter((node) => !used.has(node) && near[at(i + 1)].includes(node)));
      if (one === undefined) continue;
      way.splice(i + 1, 0, one);
      used.add(one);
    } else if (way.length > 6 && near[at(i - 1)].includes(at(i + 1))) used.delete(way.splice(i, 1)[0]);
  }
  return null;
}

/**
 * Все ответвления из узла start: { from, to, via } — откуда и куда (номера узлов дороги), via — свободные
 * узлы по пути. Они всегда ведут вперёд. most — сколько свободных узлов можно занять.
 */
function detours({ near }, at, last, start, from, most) {
  const found = [];
  const walk = (node, via) => {
    for (const next of near[node]) {
      const to = at.get(next);
      if (to === undefined) {
        if (via.length < most && !via.includes(next) && next !== start) walk(next, via.concat(next));
      } else if (to > from && to < last && (via.length || to > from + 1)) found.push({ from, to, via }); // прямиком — только если это и правда короче
    }
  };
  walk(start, []);
  return found;
}

/** На сколько рёбер ответвление длиннее дороги, вместо которой оно ведёт; меньше нуля — короче. */
const extra = ({ from, to, via, deep = 0 }) => deep + via.length + 1 - (to - from);

/** Выбрать ответвления, которые не мешают друг другу; count — сколько хочется, last — номер последнего узла: у кольца это снова первый. */
function branch(grid, way, count, random, last) {
  const at = new Map(way.map((node, i) => [node, i]));
  const chosen = [], busy = new Set(), ends = new Set();
  const most = last > 17 ? 3 : last > 6 ? 2 : 1; // срезать можно немного, иначе пол-карты никто не увидит
  const all = [];
  for (let from = 1; from < last - 1; from++) all.push(...detours(grid, at, last, way[from], from, 3));
  const free = (one) => !one.via.some((node) => busy.has(node)) && !ends.has(one.to) && extra(one) >= -most && extra(one) <= 2;
  for (let i = 0; i < count; i++) {
    // Одно короче, другое длиннее, третье — какое получится.
    const fit = all.filter((one) => free(one) && !ends.has(one.from) && (i % 3 === 0 ? extra(one) < 0 : i % 3 === 1 ? extra(one) > 0 : true));
    // Петли у одного поворота похожи друг на друга: чаще берём такие, где дороги расходятся подальше.
    const far = fit.filter(({ from, to }) => to - from > 1), one = pick(random, far.length && random() < 0.7 ? far : fit);
    if (!one) continue;
    chosen.push(one);
    [one.from, one.to].forEach((end) => ends.add(end));
    one.via.forEach((node) => busy.add(node));
  }
  // Развилка на самом ответвлении: ещё одна дорога с него обратно на главную.
  for (const lane of shuffle(random, chosen.filter(({ via }) => via.length > 1)).slice(0, last > 11 ? 2 : 1)) {
    const mine = chosen.indexOf(lane), k = Math.floor(random() * lane.via.length);
    const fit = detours(grid, at, last, lane.via[k], lane.from, 2).map((one) => Object.assign(one, { deep: k + 1, lane: mine, node: k }))
      .filter((one) => free(one) && Math.abs(one.to - lane.to) > 1);
    const one = pick(random, fit);
    if (!one) continue;
    chosen.push(one);
    ends.add(one.to);
    one.via.forEach((node) => busy.add(node));
  }
  return chosen;
}

/** Насколько хороша намеченная карта; ring — это кольцо. */
function judge(grid, way, lanes, count, ring) {
  const { spots, cols, rows } = grid, nodes = way.concat(...lanes.map(({ via }) => via));
  const xs = nodes.map((node) => spots[node][0]), ys = nodes.map((node) => spots[node][1]);
  const wide = (Math.max(...xs) - Math.min(...xs)) / (cols - 0.5), tall = (Math.max(...ys) - Math.min(...ys)) / ((rows - 1) * ROW);
  const [a, b] = [spots[way[0]], spots[way[way.length - 1]]];
  let runs = 0; // длинные прямые скучны
  const line = ring ? way.concat(way.slice(0, 3)) : way;
  for (let i = 3; i < line.length; i++) if (straight(spots, line[i - 3], line[i - 2], line[i - 1]) > 0.9 && straight(spots, line[i - 2], line[i - 1], line[i]) > 0.9) runs++;
  const kinds = new Set(lanes.map((one) => Math.sign(extra(one)))).size;
  // Кольцу старт и финиш рядом не мешают, зато улиц на нём нужно больше: по нему ходят не один раз.
  if (ring) return 2 * wide + 2 * tall - 0.35 * runs + (5 * lanes.length) / count + 0.4 * kinds;
  return 2 * wide + 2 * tall + 1.2 * Math.min(1, gap(a, b) / (cols * 0.55)) - 0.35 * runs + (3 * lanes.length) / count + 0.4 * kinds - (a[0] > b[0] ? 0.5 : 0);
}

// ---------- Гладкие линии ----------

/** Плавная кривая через точки: частая ломаная. closed — последняя точка соединяется с первой. */
export function smooth(points, steps = STEPS, closed = false) {
  if (closed) return smooth([points[points.length - 1]].concat(points, [points[0], points[1]]), steps).slice(steps, (points.length + 1) * steps + 1);
  const out = [], n = points.length;
  const at = (i) => (i < 0 ? [0, 1].map((x) => 2 * points[0][x] - points[1][x]) : i < n ? points[i] : [0, 1].map((x) => 2 * points[n - 1][x] - points[n - 2][x]));
  for (let i = 0; i < n - 1; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      out.push([0, 1].map((x) => 0.5 * (2 * b[x] + (c[x] - a[x]) * t + (2 * a[x] - 5 * b[x] + 4 * c[x] - d[x]) * t * t + (3 * b[x] - a[x] - 3 * c[x] + d[x]) * t * t * t)));
    }
  }
  return out.concat([points[n - 1]]);
}

/** count + 1 точек через равные промежутки вдоль ломаной; sums — сколько пройдено до каждой её точки. */
function spread(line, count) {
  const sums = [0];
  for (let i = 1; i < line.length; i++) sums.push(sums[i - 1] + gap(line[i - 1], line[i]));
  const all = sums[sums.length - 1], spots = [];
  for (let i = 0, k = 1; i <= count; i++) {
    const far = (all * i) / count;
    while (k < line.length - 1 && sums[k] < far) k++;
    const t = (far - sums[k - 1]) / (sums[k] - sums[k - 1] || 1);
    spots.push([0, 1].map((x) => line[k - 1][x] + (line[k][x] - line[k - 1][x]) * t));
  }
  return { spots, all, sums };
}

// ---------- Клетки ----------

/** Расставить клетки по намеченным дорогам и растолкать тесные. ring — дорога замыкается. */
function settle(grid, way, plan, length, random, ring) {
  const nudge = grid.spots.map(([x, y]) => [(x + between(random, -JITTER, JITTER)) * EDGE, (y + between(random, -JITTER, JITTER)) * EDGE]);
  const main = spread(smooth(way.map((node) => nudge[node]), STEPS, ring), length), k = length / main.all; // теперь соседние клетки ровно в шаге друг от друга
  let spots = main.spots.map(([x, y]) => [x * k, y * k]);
  const cellAt = (i) => Math.round((main.sums[i * STEPS] / main.all) * length);
  const lanes = [];
  plan.forEach(({ from, to, via, lane, node }) => {
    const inner = lane === undefined ? null : lanes[lane];
    const a = inner ? inner.first + Math.min(inner.count - 1, Math.max(0, inner.knots[node] - 1)) : cellAt(from), b = cellAt(to);
    const curve = spread(smooth([spots[a]].concat(via.map((one) => nudge[one].map((v) => v * k)), [spots[b]])), 1), count = Math.max(2, Math.round(curve.all) - 1);
    const line = spread(smooth([spots[a]].concat(via.map((one) => nudge[one].map((v) => v * k)), [spots[b]])), count + 1);
    lanes.push({ from: a, to: b, first: spots.length, count, knots: via.map((one, i) => Math.round((line.sums[(i + 1) * STEPS] / line.all) * (count + 1))) });
    spots.push(...line.spots.slice(1, -1));
  });

  // Соседи по дороге держатся на расстоянии шага, чужие отталкиваются, повороты распрямляются.
  const links = [], beside = spots.map(() => []);
  const link = (a, b, want = 1) => {
    links.push([a, b, want]);
    beside[a].push(b);
    beside[b].push(a);
  };
  for (let i = 0; i < length; i++) link(i, ring && i === length - 1 ? 0 : i + 1, i ? (i < length - 1 ? 1 : DOOR[ring ? 0 : 1]) : DOOR[0]);
  lanes.forEach(({ from, to, first, count }) => {
    link(from, first);
    for (let i = 1; i < count; i++) link(first + i - 1, first + i);
    link(first + count - 1, to);
  });
  const close = beside.map((list) => new Set(list.concat(...list.map((one) => beside[one])))); // соседи и соседи соседей
  const room = (a, b) => (a && a !== length ? 2.3 : 2.9) + (b === length ? 0.6 : 0);
  const ghost = ring ? length : -1; // финиш кольца — та же площадка, что и старт: отдельного места ему не нужно
  for (let turn = 0; turn < 170; turn++) {
    const force = spots.map(() => [0, 0]);
    const push = (a, b, want, stiff) => {
      const dx = spots[b][0] - spots[a][0], dy = spots[b][1] - spots[a][1], far = Math.hypot(dx, dy) || 0.01, f = (stiff * (far - want)) / far / 2;
      force[a][0] += dx * f;
      force[a][1] += dy * f;
      force[b][0] -= dx * f;
      force[b][1] -= dy * f;
    };
    links.forEach(([a, b, want]) => push(a, b, want, 0.5));
    for (let a = 0; a < spots.length; a++) {
      if (a === ghost) continue;
      for (let b = a + 1; b < spots.length; b++) {
        if (b === ghost || Math.abs(spots[a][0] - spots[b][0]) > 2.9 || Math.abs(spots[a][1] - spots[b][1]) > 2.9) continue;
        const far = gap(spots[a], spots[b]);
        if (!close[a].has(b)) far < room(a, b) && push(a, b, room(a, b), 0.22);
        else if (far < 1.6 && !beside[a].includes(b)) push(a, b, 1.6, 0.3);
      }
      if (beside[a].length === 2) {
        const [p, q] = beside[a];
        [0, 1].forEach((x) => (force[a][x] += 0.12 * ((spots[p][x] + spots[q][x]) / 2 - spots[a][x])));
      }
    }
    spots = spots.map(([x, y], i) => [x + force[i][0], y + force[i][1]]);
  }

  if (ring) spots[length] = spots[0].slice();
  const xs = spots.map(([x]) => x), ys = spots.map(([, y]) => y);
  const width = Math.max(...xs) - Math.min(...xs), height = Math.max(...ys) - Math.min(...ys);
  let near = 9;
  for (let a = 0; a < spots.length; a++) for (let b = a + 1; b < spots.length; b++) if (a !== ghost && b !== ghost && !beside[a].includes(b)) near = Math.min(near, gap(spots[a], spots[b]));
  const stretch = Math.max(...links.map(([a, b, want]) => Math.abs(gap(spots[a], spots[b]) - want)));
  return {
    length, ring, width, height, near, stretch,
    spots: spots.map(([x, y]) => [x - Math.min(...xs) - width / 2, y - Math.min(...ys) - height / 2]),
    lanes: lanes.map(({ from, to, first, count }) => ({ from, to, first, count })),
  };
}

/** Наметить карту: length — сколько шагов от старта до финиша по главной дороге, а у кольца — в одном круге. */
export function outline(length, random = Math.random, ring = false) {
  const edges = Math.max(ring ? 8 : 4, Math.round(length / EDGE)), count = Math.max(1, Math.round(edges / (ring ? 2.2 : 3))), grid = makeGrid(edges, ring ? ROOM : SPARE);
  let best = null;
  for (let i = 0, found = 0; i < 4000 && found < TRIES; i++) {
    let way = ring ? encircle(grid, edges, random) : wander(grid, edges, random);
    if (!way) continue;
    found++;
    if (ring) {
      // С какого узла начать и в какую сторону идти — как выйдет.
      const from = Math.floor(random() * way.length);
      way = way.slice(from).concat(way.slice(0, from));
      if (random() < 0.5) way.reverse();
    }
    const lanes = branch(grid, way, count, random, ring ? way.length : way.length - 1), mark = judge(grid, way, lanes, count, ring);
    if (!best || mark > best.mark) best = { way, lanes, mark };
  }
  return settle(grid, best.way, best.lanes, length, random, ring);
}

// ---------- Что на клетках ----------
//
// Виды клеток: start и finish — площадки, plain — пустая, fork — развилка, plus и minus — монеты,
// game — мини-игра для всех, duel — дуэль, what — сюрприз, again — ещё бросок, ahead и behind — вперёд и
// назад. worth — сколько монет или шагов.

/**
 * Какими бывают ответвления: more — на сколько клеток оно может быть длиннее дороги, вместо которой ведёт;
 * fill(i, сколько клеток) — что на i-й. toll — сколько стоит вход.
 */
export const THEMES = {
  gold: { more: [1, 99], fill: (i, n) => ['plus', Math.min(6, 2 + Math.min(i, n - 1 - i))] },
  what: { more: [-1, 99], fill: (i, n) => (i % 2 && i < n - 1 ? ['plain'] : ['what']) },
  game: { more: [-1, 99], fill: (i, n) => (i % 3 === 0 ? ['game'] : i % 3 === 1 ? ['plus', 2] : n - i > 1 ? ['again'] : ['plain']) },
  duel: { more: [-2, 3], fill: (i) => (i % 2 ? ['plus', 2] : ['duel']) },
  dark: { more: [-99, -2], fill: (i) => (i % 3 === 2 ? ['what'] : ['minus', 2 + Math.min(2, i)]) },
  toll: { more: [-99, -3], toll: 4, fill: () => ['plain'] },
  maze: { more: [-99, 1], fill: (i, n) => (i % 3 === 0 ? ['ahead', 2] : i % 3 === 1 ? ['behind', 2] : n - i > 1 ? ['again'] : ['what']) },
};

/** Сколько клеток от at до финиша, если больше никуда не сворачивать. */
export function left(map, at) {
  let n = 0;
  for (; at !== map.length; n++) at = exits(map, at)[0].cell;
  return n;
}

/** Куда можно пойти с клетки: [{ cell, lane }], первой — главная дорога; lane — номер ответвления или −1. */
export function exits({ length, lanes }, at) {
  const out = [];
  if (at < length) out.push({ cell: at + 1, lane: -1 });
  lanes.forEach(({ from, to, first, count }, lane) => {
    if (at >= first && at < first + count) out.push({ cell: at === first + count - 1 ? to : at + 1, lane });
  });
  lanes.forEach(({ from, first }, lane) => from === at && out.push({ cell: first, lane }));
  return out;
}

/** Развесить всё по клеткам. players — чем их меньше, тем чаще должны попадаться игры. */
export function furnish(map, players, random = Math.random) {
  const { length, spots, lanes } = map, forks = new Set(lanes.map(({ from }) => from));
  const kinds = spots.map(() => ['plain']);
  kinds[0] = ['start'];
  kinds[length] = ['finish'];

  // Главная дорога. Мини-игры — на равных расстояниях, остальное — вперемешку, но не подряд одно и то же.
  const every = 2.9 + 0.36 * players; // через сколько клеток мини-игра
  const games = new Set();
  for (let at = between(random, 2, 3.4); at < length - 0.5; at += every * between(random, 0.8, 1.2)) {
    let cell = Math.round(at);
    if (forks.has(cell)) cell += cell + 1 < length ? 1 : -1;
    if (cell > 0 && cell < length) games.add(cell);
  }
  const free = [];
  for (let i = 1; i < length; i++) if (!games.has(i) && !forks.has(i)) free.push(i);
  games.forEach((i) => (kinds[i] = ['game']));
  const share = [['plus', 0.25], ['what', 0.22], ['minus', 0.15], ['duel', 0.09], ['again', 0.07], ['ahead', 0.05], ['behind', 0.05]];
  const bag = [];
  share.forEach(([kind, part]) => {
    for (let k = Math.round(part * free.length + between(random, -0.3, 0.3)); k > 0; k--) bag.push(kind);
  });
  while (bag.length < free.length) bag.push('plain');
  let best = null, least = Infinity;
  for (let k = 0; k < 60 && least; k++) {
    const order = shuffle(random, bag.slice(0, free.length)), at = new Map(free.map((cell, i) => [cell, order[i]]));
    let off = 0;
    free.forEach((cell) => {
      const kind = at.get(cell);
      if (kind !== 'plain' && at.get(cell + 1) === kind) off += 2;
      if (kind === 'plain' && at.get(cell + 1) === kind && at.get(cell + 2) === kind) off++;
      if (kind === 'behind' && (cell < 4 || at.get(cell - 2) === 'ahead' || at.get(cell - 3) === 'ahead')) off += 2;
      if (kind === 'ahead' && cell > length - 4) off += 2;
      if (cell === 1 && (kind === 'minus' || kind === 'duel')) off++;
    });
    if (off < least) [best, least] = [at, off];
  }
  best.forEach((kind, cell) => (kinds[cell] = kind === 'plus' ? [kind, pick(random, [2, 3, 3, 4])] : kind === 'minus' ? [kind, pick(random, [2, 3, 3])] : kind === 'ahead' || kind === 'behind' ? [kind, pick(random, [2, 3])] : [kind]));

  // Ответвления: у каждого свой характер, и повторяться они начинают, только когда все уже были.
  const used = {};
  const themed = lanes.map((lane) => {
    const { from, to, first, count } = lane, more = count + 1 + left(map, to) - left(map, from);
    const fit = Object.keys(THEMES).filter((id) => more >= THEMES[id].more[0] && more <= THEMES[id].more[1] && !(THEMES[id].toll && from > length));
    const rare = Math.min(...fit.map((id) => used[id] || 0)), theme = pick(random, fit.filter((id) => (used[id] || 0) === rare));
    used[theme] = rare + 1;
    for (let i = 0; i < count; i++) kinds[first + i] = forks.has(first + i) ? ['plain'] : THEMES[theme].fill(i, count);
    return Object.assign({}, lane, { theme, more, toll: THEMES[theme].toll || 0 });
  });
  forks.forEach((cell) => (kinds[cell] = ['fork']));
  return Object.assign({}, map, { lanes: themed, kinds: kinds.map(([kind]) => kind), worth: kinds.map(([, worth = 0]) => worth) });
}

/** Новая карта для стольких игроков: ring — кольцом. Очень редко клеткам не хватает места: тогда рисуем другую. */
export function makeMap(length, players, random = Math.random, ring = false) {
  let map = null;
  for (let i = 0; i < 5 && (!map || map.near < 1.32 || map.stretch > 0.42); i++) map = outline(length, random, ring);
  return furnish(map, players, random);
}

/** Где стоят фишки, если на клетке их n: сдвиги от её середины в шагах. */
export function crowd(n, kind) {
  const ring = (count, r) => Array.from({ length: count }, (_, k) => {
    const a = Math.PI * (count === 2 ? 1 + k : -0.5 + (2 * k) / count);
    return [r * Math.cos(a), r * Math.sin(a)];
  });
  if (n < 2) return [[0, 0]];
  if (kind === 'start') return n > 6 ? [[0, 0]].concat(ring(n - 1, 0.74)) : ring(n, 0.58);
  return ring(n, (kind === 'finish' ? 0.34 : 0.2) + 0.035 * (n - 2));
}

// ---------- Карта одной строкой ----------

const LETTERS = { start: 's', finish: 'f', plain: 'p', fork: 'k', plus: 'c', minus: 'm', game: 'g', duel: 'd', what: 'w', again: 'a', ahead: 'u', behind: 'b' };
const FINE = 20; // точнее двадцатой доли шага телефонам не нужно
const HALF = 648; // чтобы не было отрицательных чисел
const RING = 'o'; // с этого начинается запись кольца

/** Карта в виде короткой строки: в таком виде её получают телефоны. */
export function pack({ length, ring, spots, kinds, worth, lanes }) {
  const code = (v) => (Math.round(v * FINE) + HALF).toString(36).padStart(2, '0');
  return [`${ring ? RING : ''}${length}`, spots.map(([x, y], i) => code(x) + code(y) + LETTERS[kinds[i]] + worth[i]).join(''), lanes.map(({ from, to, first, count, theme, more, toll }) => [from, to, first, count, theme, more, toll].join()).join(';')].join('|');
}

export function unpack(text) {
  const [long, cells, roads] = text.split('|'), names = {}, ring = long[0] === RING, length = ring ? long.slice(1) : long;
  Object.keys(LETTERS).forEach((kind) => (names[LETTERS[kind]] = kind));
  const all = cells.match(/.{6}/g), read = (part) => (parseInt(part, 36) - HALF) / FINE;
  const spots = all.map((one) => [read(one.slice(0, 2)), read(one.slice(2, 4))]);
  const lanes = roads ? roads.split(';').map((one) => {
    const [from, to, first, count, theme, more, toll] = one.split(',');
    return { from: Number(from), to: Number(to), first: Number(first), count: Number(count), theme, more: Number(more), toll: Number(toll) };
  }) : [];
  const xs = spots.map(([x]) => x), ys = spots.map(([, y]) => y);
  return { length: Number(length), ring, spots, kinds: all.map((one) => names[one[4]]), worth: all.map((one) => Number(one[5])), lanes, width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
}
