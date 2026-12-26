// Поле Лудо: какая клетка где. Всё в клетках, середина поля — [5, 5], а углы (у каждого игрока
// свой) считаются по часовой стрелке, туда же идут и фишки.
//
// Вдвоём, втроём и вчетвером играют на кресте 11 на 11: по краю идёт дорожка из сорока клеток, от
// середины каждой стороны к центру — четыре клетки дома, а по углам стоят фишки, которые ещё не
// вышли. Впятером и больше — на звезде: лучей у неё столько же, сколько игроков, посередине каждого
// луча — дом, а фишки ждут между лучами. Лучи короче и уже, чем у креста, иначе партия длилась бы
// вечно, а клетки на телефоне были бы с булавочную головку.

export const YARD = -1; // фишка ещё не вышла
export const MOST = 8; // столько игроков помещается

const MIDDLE = 5;
const TAU = 2 * Math.PI;

/** Точка в far клетках от середины; angle — направление, 0 — вверх, дальше по часовой стрелке. aside — сдвиг вбок, вправо. */
const polar = (angle, far, aside = 0) => [
  MIDDLE + far * Math.sin(angle) + aside * Math.cos(angle),
  MIDDLE - far * Math.cos(angle) + aside * Math.sin(angle),
];

function cross() {
  const side = [[0, 3], [1, 3], [2, 3], [3, 3], [3, 2], [3, 1], [3, 0], [4, 0], [5, 0], [6, 0]];
  const home = [[1, 5], [2, 5], [3, 5], [4, 5]];
  const wait = [[0.05, 0.05], [1.2, 0.05], [0.05, 1.2], [1.2, 1.2]];
  const corners = [0, 1, 2, 3];
  // Повернуть поле на четверть: угол переходит в следующий.
  const turn = ([x, y], times) => (times ? turn([10 - y, x], times - 1) : [x, y]);
  return {
    part: side.length,
    last: 38,
    trail: [].concat(...corners.map((corner) => side.map((spot) => turn(spot, corner)))),
    houses: corners.map((corner) => home.map((spot) => turn(spot, corner))),
    yards: corners.map((corner) => wait.map((spot) => turn(spot, corner))),
    lean: corners.map((corner) => ((corner + 3.5) % 4) * 90),
    heads: corners.map((corner) => (corner + 1) * 90),
    colors: ['green', 'blue', 'yellow', 'red'],
    // Вдвоём играют красные с синими, они напротив друг друга.
    seats: { 1: [3], 2: [3, 1], 3: [3, 1, 2], 4: [3, 0, 1, 2] },
  };
}

// Что отличает звёзды: сколько клеток в луче дальше развилки и где фишки ждут — одна ближе к
// середине, две за ней. step — сколько до следующей клетки: восьми лучам у развилки тесно. Соседние
// цвета непохожи, а белый, который легко спутать с дорожкой, — последний.
const STARS = {
  5: { long: 3, wait: 3.7, colors: ['green', 'red', 'blue', 'yellow', 'pink'] },
  6: { long: 3, wait: 4.15, colors: ['green', 'red', 'teal', 'yellow', 'pink', 'blue'] },
  7: { long: 2, wait: 4.75, colors: ['green', 'red', 'teal', 'yellow', 'pink', 'blue', 'orange'] },
  8: { long: 2, wait: 5.35, step: 1.07, colors: ['green', 'red', 'teal', 'yellow', 'pink', 'blue', 'orange', 'snow'] },
};
const HOUSE = 3; // клеток в доме звезды: столько и фишек у каждого, больше не бывает

function star(arms) {
  const { long, wait, step = 1, colors } = STARS[arms];
  const fork = 1 / Math.tan(Math.PI / arms); // на этом расстоянии от середины встречаются дорожки соседних лучей
  const corners = colors.map((color, i) => i), ray = (k) => (k * TAU) / arms, between = (k) => ((k + 0.5) * TAU) / arms;
  const steps = Array.from({ length: long }, (_, i) => (i + 1) * step), end = fork + long * step;
  return {
    part: 2 * long + 2,
    last: arms * (2 * long + 2) - 1,
    trail: [].concat(...corners.map((k) => [].concat(
      steps.slice().reverse().map((far) => polar(ray(k), fork + far, 1)), // от старта к середине
      [polar(ray(k), fork, 1)],
      steps.map((far) => polar(ray(k + 1), fork + far, -1)), // и обратно, по соседнему лучу
      [polar(ray(k + 1), end)]
    ))),
    houses: corners.map((k) => Array.from({ length: HOUSE }, (_, i) => polar(ray(k), end - 1 - i))),
    yards: corners.map((k) => [polar(between(k), wait), polar(between(k), wait + 0.95, -0.56), polar(between(k), wait + 0.95, 0.56)]),
    lean: corners.map((k) => (between(k) * 360) / TAU),
    heads: corners.map((k) => (ray(k) * 360) / TAU + 180),
    colors,
    // Первый — внизу слева, дальше по кругу.
    seats: { [arms]: corners.map((k) => (k + Math.floor(arms / 2)) % arms) },
  };
}

const ready = {};

/**
 * Поле для count игроков:
 * arms — сколько на нём углов; track — клеток в дорожке; part — из них на один угол; last — столько
 * клеток от старта до поворота в свой дом; house — клеток в доме; trail, houses[угол] и
 * yards[угол] — где они все; lean[угол] — в какой стороне от середины ждут фишки, а heads[угол] —
 * куда идут со старта, в градусах от верха по часовой стрелке; colors[угол] — цвета, как в
 * css/style.css; seats[count] — кто из игроков в каком углу.
 */
export function fieldFor(count) {
  const arms = Math.min(Math.max(count, 4), MOST);
  if (!ready[arms]) {
    const field = arms > 4 ? star(arms) : cross();
    ready[arms] = Object.assign(field, { arms, track: field.trail.length, house: field.houses[0].length });
  }
  return ready[arms];
}

/** Клетка дорожки, на которой стоит фишка угла corner, если прошла place клеток от старта. */
export const cellOf = ({ part, track }, corner, place) => (corner * part + place) % track;

/** Где стоит фишка number угла corner: place — YARD, 0…last на дорожке, дальше — в доме. */
export function spotOf(field, corner, place, number) {
  if (place === YARD) return field.yards[corner][number];
  return place > field.last ? field.houses[corner][place - field.last - 1] : field.trail[cellOf(field, corner, place)];
}
