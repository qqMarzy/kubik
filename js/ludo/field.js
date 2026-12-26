// Поле Лудо: какая клетка где. Всё в клетках, от левого верхнего угла поля.
//
// Поле — крест 11 на 11. По краю идёт дорожка из сорока клеток, от середины каждой стороны
// к центру — четыре клетки дома, а по углам стоят фишки, которые ещё не вышли. Углы
// считаются по часовой стрелке от левого верхнего, туда же идут и фишки.

export const TRACK = 40; // клеток в дорожке
export const LAST = 38; // столько клеток от старта до поворота в свой дом
export const HOUSE = 4; // клеток в доме
export const YARD = -1; // фишка ещё не вышла

const SIDE = [[0, 3], [1, 3], [2, 3], [3, 3], [3, 2], [3, 1], [3, 0], [4, 0], [5, 0], [6, 0]];
const HOME = [[1, 5], [2, 5], [3, 5], [4, 5]];
const WAIT = [[0.05, 0.05], [1.2, 0.05], [0.05, 1.2], [1.2, 1.2]];

/** Повернуть поле на четверть: угол переходит в следующий. */
function turn([x, y], times) {
  for (let i = 0; i < times; i++) [x, y] = [10 - y, x];
  return [x, y];
}

const CORNERS = [0, 1, 2, 3];
export const TRAIL = Array.from({ length: TRACK }, (_, i) => turn(SIDE[i % 10], Math.floor(i / 10)));
export const HOUSES = CORNERS.map((corner) => HOME.map((spot) => turn(spot, corner)));
export const YARDS = CORNERS.map((corner) => WAIT.map((spot) => turn(spot, corner)));

/** Клетка дорожки, на которой стоит фишка угла corner, если прошла place клеток от старта. */
export const cellOf = (corner, place) => (corner * 10 + place) % TRACK;

/** Где стоит фишка number угла corner: place — YARD, 0…38 на дорожке, 39…42 в доме. */
export function spotOf(corner, place, number) {
  if (place === YARD) return YARDS[corner][number];
  return place > LAST ? HOUSES[corner][place - LAST - 1] : TRAIL[cellOf(corner, place)];
}
