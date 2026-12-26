// Точёные фигуры: фишка, шашка, стаканчик, шарик и другие. Каждая — это очертание, которое
// провернули вокруг оси, как на токарном станке. Здесь их форма и сетка, а освещают их те же
// формулы, что и кубик, см. shaders.js.
//
// Всё измеряется в ширинах подошвы, высота — от стола.

const TURNS = 36; // граней по кругу

const smooth = (t) => t * t * (3 - 2 * t);

/**
 * Очертание справа от оси, сверху вниз: lines — [радиус, высота, наклон поверхности r и y, сколько
 * видно неба], folds — после каких строчек начинается другая поверхность. Где неба меньше нуля,
 * там фигура белая, а не своего цвета.
 */
function profile(white = false) {
  const lines = [], folds = [];
  const add = (r, y, nr, ny, sky = 1) => lines.push([r, y, nr, ny, white ? -sky : sky]);
  const self = {
    lines, folds, add,
    /** Дуга радиуса size вокруг точки [r, y]: углы в градусах, 90 — прямо вверх, 0 — вбок. */
    arc(r, y, size, from, to, steps, sky) {
      for (let i = 0; i <= steps; i++) {
        const a = ((from + ((to - from) * i) / steps) * Math.PI) / 180;
        add(r + size * Math.cos(a), y + size * Math.sin(a), Math.cos(a), Math.sin(a), sky);
      }
      return self;
    },
    /** Ровный склон от точки к точке. */
    slope(r0, y0, r1, y1, sky) {
      const k = Math.hypot(r1 - r0, y1 - y0);
      [[r0, y0], [r1, y1]].forEach(([r, y]) => add(r, y, (y0 - y1) / k, (r1 - r0) / k, sky));
      return self;
    },
    /** Дальше — другая поверхность; next — белая ли она. */
    fold(next = false) {
      folds.push(lines.length - 1);
      white = next;
      return self;
    },
  };
  return self;
}

// ---------- Фишка: круглая голова на теле, которое расходится книзу ----------

const HEAD = { y: 1.2, r: 0.335 };

function pawn() {
  const FOOT = 0.5; // половина ширины подошвы
  const EDGE = 0.075; // насколько скруглён её край
  const NECK = 0.185;
  const BODY = 16, SKULL = 14; // колец на теле и на голове
  const chin = HEAD.y - Math.sqrt(HEAD.r ** 2 - NECK ** 2); // здесь голова сидит на шее
  const line = profile();
  // Складка под головой и всё, что под ней, темнее: небо там закрыто.
  const sky = (r, y, nr, ny) => {
    const dy = HEAD.y - y, far = Math.hypot(r, dy);
    const lid = y < chin ? Math.max(0, (ny * dy - nr * r) / far + 0.25) * Math.min(1, (HEAD.r / far) ** 2) : 0;
    const fold = smooth(Math.min(1, Math.hypot(r - NECK, y - chin) / 0.17));
    return (1 - 0.75 * Math.min(1, lid)) * (0.45 + 0.55 * fold);
  };
  const add = (r, y, nr, ny) => line.add(r, y, nr, ny, sky(r, y, nr, ny));

  const low = -Math.acos(NECK / HEAD.r);
  for (let i = 0; i <= SKULL; i++) {
    const a = Math.PI / 2 + ((low - Math.PI / 2) * i) / SKULL;
    add(HEAD.r * Math.cos(a), HEAD.y + HEAD.r * Math.sin(a), Math.cos(a), Math.sin(a));
  }
  line.fold();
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
  return line;
}

// ---------- Остальные ----------

/** Шашка: сверху бортик, внутри него углубление. */
const disc = () => profile()
  .slope(0, 0.215, 0.27, 0.215, 0.9).fold()
  .slope(0.27, 0.215, 0.31, 0.25, 0.8).fold()
  .slope(0.31, 0.25, 0.45, 0.25).arc(0.45, 0.2, 0.05, 90, 0, 4).arc(0.45, 0.05, 0.05, 0, -80, 3);

/** Камень для кёрлинга: светлый, а ручка и крышка — цвета игрока. */
const stone = () => profile()
  .slope(0, 0.54, 0.04, 0.54).arc(0.04, 0.47, 0.07, 90, -30, 5).fold()
  .slope(0.1, 0.42, 0.12, 0.33, 0.8).fold()
  .slope(0.12, 0.325, 0.31, 0.325, 0.85).arc(0.31, 0.295, 0.03, 90, 0, 2).fold(true)
  .slope(0.34, 0.29, 0.38, 0.28, 0.8).arc(0.33, 0.16, 0.17, 62, -58, 9);

/** Стаканчик вверх дном: посередине белый поясок. */
const cup = () => profile()
  .slope(0, 0.955, 0.27, 0.955, 0.75).fold()
  .slope(0.27, 0.955, 0.295, 1, 0.8).arc(0.33, 0.97, 0.03, 90, 8, 4).slope(0.361, 0.96, 0.397, 0.6).fold(true)
  .slope(0.397, 0.6, 0.413, 0.44).fold()
  .slope(0.413, 0.44, 0.446, 0.12).arc(0.45, 0.065, 0.05, 70, -80, 7);

const ball = () => profile().arc(0, 0.5, 0.5, 90, -84, 20);

/** Шайба для хоккея: низкая, с пояском. */
const puck = () => profile()
  .slope(0, 0.27, 0.42, 0.27).arc(0.42, 0.21, 0.06, 90, 0, 5).fold(true)
  .slope(0.48, 0.2, 0.48, 0.1).fold()
  .arc(0.42, 0.06, 0.06, 0, -80, 4);

/** Бочонок лото: на крышке белый кружок под число. */
const barrel = () => profile(true)
  .slope(0, 0.98, 0.35, 0.98).fold()
  .slope(0.35, 0.98, 0.37, 1, 0.9).arc(0.38, 0.97, 0.03, 90, 20, 3).arc(-0.55, 0.5, 1.05, 26, -26, 14).arc(0.36, 0.05, 0.05, -20, -80, 3);

/** Монета. */
const coin = () => profile()
  .slope(0, 0.115, 0.33, 0.115, 0.92).fold()
  .slope(0.33, 0.115, 0.36, 0.14, 0.85).fold()
  .slope(0.36, 0.14, 0.46, 0.14).arc(0.46, 0.1, 0.04, 90, 0, 3).arc(0.46, 0.04, 0.04, 0, -80, 3);

/** Ковбойская шляпа: поля и тулья с белой лентой; её надевают фишке на голову. */
const hat = () => profile()
  .slope(0, 0.36, 0.1, 0.37, 0.85).arc(0.1, 0.31, 0.06, 90, 10, 4).slope(0.16, 0.31, 0.2, 0.16).fold(true)
  .slope(0.2, 0.16, 0.215, 0.09, 0.8).fold()
  .slope(0.215, 0.09, 0.38, 0.05, 0.75).slope(0.38, 0.05, 0.47, 0.075, 0.95).arc(0.47, 0.055, 0.02, 90, -80, 4);

/**
 * tall — высота, middle — где середина, ends — шары [высота, радиус], внутри которых помещается вся
 * фигура, balls — шары, из которых складывается её тень (не больше четырёх), flat — во сколько раз
 * они сплюснуты; head — шар, который бросает тень на саму фигуру.
 */
export const SHAPES = {
  pawn: {
    draw: pawn, tall: HEAD.y + HEAD.r, middle: 0.6, flat: 1, head: [HEAD.y, HEAD.r],
    balls: [[0.17, 0.43], [0.42, 0.36], [0.7, 0.24], [HEAD.y, HEAD.r]], ends: [[0.17, 0.53], [HEAD.y, HEAD.r]],
  },
  disc: { draw: disc, tall: 0.25, middle: 0.12, flat: 3.4, balls: [[0.12, 0.49]], ends: [[0.12, 0.53]] },
  stone: { draw: stone, tall: 0.54, middle: 0.2, flat: 2.6, balls: [[0.16, 0.49], [0.4, 0.13]], ends: [[0.16, 0.54], [0.4, 0.17]] },
  cup: { draw: cup, tall: 1, middle: 0.45, flat: 1, balls: [[0.14, 0.44], [0.4, 0.42], [0.68, 0.36]], ends: [[0.1, 0.53], [0.8, 0.44]] },
  ball: { draw: ball, tall: 1, middle: 0.5, flat: 1, balls: [[0.5, 0.5]], ends: [[0.5, 0.52]] },
  puck: { draw: puck, tall: 0.27, middle: 0.13, flat: 3.2, balls: [[0.13, 0.48]], ends: [[0.13, 0.53]] },
  barrel: { draw: barrel, tall: 1, middle: 0.5, flat: 1, balls: [[0.18, 0.42], [0.45, 0.49], [0.74, 0.44]], ends: [[0.2, 0.52], [0.75, 0.5]] },
  coin: { draw: coin, tall: 0.14, middle: 0.07, flat: 5, balls: [[0.07, 0.5]], ends: [[0.07, 0.53]] },
  hat: { draw: hat, tall: 0.37, middle: 0.15, flat: 3, balls: [[0.06, 0.47], [0.25, 0.2]], ends: [[0.06, 0.53], [0.25, 0.27]] },
};

export const MOST_BALLS = 4;
export const TALL = SHAPES.pawn.tall; // высота фишки

/** Очертание фигуры по её названию. */
export const outline = (name) => SHAPES[name].draw();

/** Сетка: по семь чисел на точку — место, наклон поверхности, сколько видно неба, — и треугольники. */
export function lathe(name) {
  const { lines, folds } = outline(name);
  const spots = [], order = [];
  for (const [r, y, nr, ny, sky] of lines) {
    for (let k = 0; k < TURNS; k++) {
      const a = (k / TURNS) * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a);
      spots.push(r * c, y, r * s, nr * c, ny, nr * s, sky);
    }
  }
  // Сверху вниз: то, что ближе к камере, рисуется раньше, см. лист в sheet.js.
  for (let i = 0; i < lines.length - 1; i++) {
    if (folds.includes(i)) continue; // здесь одна поверхность кончилась и началась другая
    for (let k = 0; k < TURNS; k++) {
      const a = i * TURNS + k, b = i * TURNS + ((k + 1) % TURNS);
      order.push(a, b, a + TURNS, b, b + TURNS, a + TURNS);
    }
  }
  return { spots: new Float32Array(spots), order: new Uint16Array(order) };
}
