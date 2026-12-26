// Фишка для настольных игр, точёная, как пешка: круглая голова на теле, которое расходится
// книзу. Здесь её форма и сетка, а освещают её те же формулы, что и кубик, см. shaders.js.
//
// Всё измеряется в ширинах подошвы, высота — от стола.

export const HEAD = { y: 1.2, r: 0.335 };
export const TALL = HEAD.y + HEAD.r;

const FOOT = 0.5; // половина ширины подошвы
const EDGE = 0.075; // насколько скруглён её край
const NECK = 0.185;
const TURNS = 36; // граней по кругу
const BODY = 16, SKULL = 14; // колец на теле и на голове

// Из этих шаров складывается тень: высота середины и радиус.
export const BALLS = [[0.17, 0.43], [0.42, 0.36], [0.7, 0.24], [HEAD.y, HEAD.r]];

const smooth = (t) => t * t * (3 - 2 * t);

/**
 * Очертание справа от оси, сверху вниз: lines — [радиус, высота, наклон поверхности r и y,
 * сколько видно неба], crease — на какой строчке кончается голова и дальше начинается тело.
 */
export function outline() {
  const chin = HEAD.y - Math.sqrt(HEAD.r ** 2 - NECK ** 2); // здесь голова сидит на шее
  const lines = [];
  // Складка под головой и всё, что под ней, темнее: небо там закрыто.
  const sky = (r, y, nr, ny) => {
    const dy = HEAD.y - y, far = Math.hypot(r, dy);
    const lid = y < chin ? Math.max(0, (ny * dy - nr * r) / far + 0.25) * Math.min(1, (HEAD.r / far) ** 2) : 0;
    const fold = smooth(Math.min(1, Math.hypot(r - NECK, y - chin) / 0.17));
    return (1 - 0.75 * Math.min(1, lid)) * (0.45 + 0.55 * fold);
  };
  const add = (r, y, nr, ny) => lines.push([r, y, nr, ny, sky(r, y, nr, ny)]);

  const low = -Math.acos(NECK / HEAD.r);
  for (let i = 0; i <= SKULL; i++) {
    const a = Math.PI / 2 + ((low - Math.PI / 2) * i) / SKULL;
    add(HEAD.r * Math.cos(a), HEAD.y + HEAD.r * Math.sin(a), Math.cos(a), Math.sin(a));
  }
  // Тело — колокольчик: у шеи и у подошвы стенки почти отвесные.
  const wide = (y) => NECK + (FOOT - NECK) * smooth(1 - ((y - EDGE) / (chin - EDGE)) ** 0.8);
  for (let i = 0; i <= BODY; i++) {
    const y = chin + ((EDGE - chin) * i) / BODY, e = 1e-3;
    const top = Math.min(y + e, chin), bottom = Math.max(y - e, EDGE);
    const slope = (wide(top) - wide(bottom)) / (top - bottom), k = Math.hypot(1, slope);
    add(wide(y), y, 1 / k, -slope / k);
  }
  for (let i = 1; i <= 3; i++) {
    const a = (-Math.PI / 2) * (i / 4);
    add(FOOT - EDGE + EDGE * Math.cos(a), EDGE + EDGE * Math.sin(a), Math.cos(a), Math.sin(a));
  }
  return { lines, crease: SKULL };
}

/** Сетка: по семь чисел на точку — место, наклон поверхности, сколько видно неба, — и треугольники. */
export function lathe() {
  const { lines, crease } = outline();
  const spots = [], order = [];
  for (const [r, y, nr, ny, sky] of lines) {
    for (let k = 0; k < TURNS; k++) {
      const a = (k / TURNS) * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a);
      spots.push(r * c, y, r * s, nr * c, ny, nr * s, sky);
    }
  }
  // Сверху вниз: то, что ближе к камере, рисуется раньше, см. лист в sheet.js.
  for (let i = 0; i < lines.length - 1; i++) {
    if (i === crease) continue; // здесь голова сидит на шее: между ними ничего нет
    for (let k = 0; k < TURNS; k++) {
      const a = i * TURNS + k, b = i * TURNS + ((k + 1) % TURNS);
      order.push(a, b, a + TURNS, b, b + TURNS, a + TURNS);
    }
  }
  return { spots: new Float32Array(spots), order: new Uint16Array(order) };
}
