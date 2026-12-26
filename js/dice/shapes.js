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

// ---------- Фигурки для вечера игр ----------

/** Подставка под фигуркой: по ней видно, чья она. */
const stand = () => profile()
  .slope(0, 0.12, 0.42, 0.12, 0.85).arc(0.42, 0.075, 0.045, 90, 0, 4).slope(0.465, 0.075, 0.49, 0.03).arc(0.48, 0.025, 0.02, 20, -80, 2);

/** Ракета: цветные нос, поясок и хвост, остальное белое. */
const rocket = () => {
  const line = profile(), nose = (t) => [0.3 * Math.sin((t * Math.PI) / 2) ** 0.85, 1.78 - 0.6 * t];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10, [r, y] = nose(t), [a, b] = nose(Math.max(0.001, t - 0.02)), [c, d] = nose(Math.min(1, t + 0.02)), k = Math.hypot(c - a, d - b);
    line.add(r, y, i ? (b - d) / k : 0, i ? (c - a) / k : 1);
  }
  return line.fold(true).slope(0.3, 1.18, 0.325, 0.86).fold()
    .slope(0.325, 0.86, 0.322, 0.74).fold(true)
    .slope(0.322, 0.74, 0.25, 0.42, 0.9).fold()
    .slope(0.25, 0.42, 0.3, 0.26, 0.7).slope(0.3, 0.26, 0.42, 0.06).arc(0.4, 0.04, 0.035, 20, -80, 3);
};

/** Гриб: цветная шляпка на белой ножке. */
const mushroom = () => {
  const line = profile();
  for (let i = 0; i <= 14; i++) {
    const a = (Math.PI / 2) * (1 - i / 14) - (i > 12 ? 0.14 * (i - 12) : 0), nx = Math.cos(a) / 0.56, ny = Math.sin(a) / 0.46, k = Math.hypot(nx, ny);
    line.add(0.56 * Math.cos(a), 0.86 + 0.46 * Math.sin(a), nx / k, ny / k);
  }
  return line.fold(true).slope(0.53, 0.77, 0.24, 0.83, 0.4).fold(true).slope(0.18, 0.83, 0.2, 0.5, 0.55).slope(0.2, 0.5, 0.29, 0.08, 0.9).arc(0.27, 0.05, 0.05, 20, -80, 4);
};

/** Снеговик: шапка и шарф цветные, остальное белое. */
const snowman = () => profile()
  .slope(0, 1.72, 0.13, 1.72).arc(0.13, 1.695, 0.025, 90, 10, 3).slope(0.158, 1.69, 0.17, 1.5).fold()
  .slope(0.17, 1.5, 0.25, 1.49, 0.8).arc(0.25, 1.465, 0.025, 90, -60, 4).fold(true)
  .arc(0, 1.3, 0.235, 34, -40, 7, 0.9).fold()
  .slope(0.18, 1.15, 0.24, 1.13, 0.8).arc(0.24, 1.08, 0.05, 90, -80, 5).fold(true)
  .arc(0, 0.84, 0.315, 46, -46, 9).fold(true)
  .arc(0, 0.37, 0.44, 52, -56, 12);

/** Маяк: полосатая башня, фонарь и крыша. */
const lighthouse = () => profile()
  .slope(0, 1.72, 0.03, 1.7).slope(0.03, 1.7, 0.24, 1.46).arc(0.23, 1.445, 0.02, 40, -80, 3).fold(true)
  .slope(0.16, 1.44, 0.16, 1.24, 0.8).fold()
  .slope(0.16, 1.24, 0.31, 1.24, 0.75).arc(0.31, 1.2, 0.04, 90, -60, 4).fold(true)
  .slope(0.26, 1.16, 0.3, 0.88, 0.8).fold()
  .slope(0.3, 0.88, 0.345, 0.6).fold(true)
  .slope(0.345, 0.6, 0.39, 0.32).fold()
  .slope(0.39, 0.32, 0.43, 0.08).arc(0.42, 0.05, 0.05, 20, -80, 4);

/** Кегля: белая, с цветными шейкой и поясом. */
const pin = () => {
  const line = profile(true), shape = [[0, 1.68], [0.1, 1.665], [0.19, 1.59], [0.225, 1.46], [0.205, 1.32], [0.178, 1.2], [0.185, 1.08], [0.23, 0.94], [0.32, 0.76], [0.385, 0.58], [0.4, 0.42], [0.37, 0.24], [0.29, 0.03]];
  const paint = { 4: false, 7: true, 9: false, 10: true }; // после каких точек цвет меняется и белый ли он дальше
  shape.forEach(([r, y], i) => {
    const [a, b] = shape[Math.max(0, i - 1)], [c, d] = shape[Math.min(shape.length - 1, i + 1)], k = Math.hypot(c - a, d - b);
    const put = () => line.add(r, y, i ? (b - d) / k : 0, i ? (c - a) / k : 1);
    put();
    if (!(i in paint)) return;
    line.fold(paint[i]);
    put();
  });
  return line;
};

/** Кекс: цветная корзинка, белый крем и вишенка. */
const cupcake = () => profile()
  .arc(0, 1.24, 0.13, 90, -50, 8).fold(true)
  .slope(0.07, 1.15, 0.12, 1.12, 0.7).arc(0.12, 1.03, 0.1, 80, -50, 6).fold(true)
  .slope(0.18, 0.95, 0.28, 0.94, 0.6).arc(0.27, 0.83, 0.12, 84, -50, 6).fold(true)
  .slope(0.34, 0.74, 0.42, 0.73, 0.55).arc(0.4, 0.6, 0.14, 84, -60, 7).fold()
  .slope(0.47, 0.49, 0.36, 0.04, 0.9).arc(0.34, 0.04, 0.03, 0, -80, 2);

/** Воздушный шар: купол с белым поясом и корзина. */
const balloon = () => profile()
  .arc(0, 1.18, 0.54, 90, 18, 12).fold(true)
  .arc(0, 1.18, 0.54, 18, -12, 5).fold()
  .arc(0, 1.18, 0.54, -12, -44, 5, 0.8).slope(0.388, 0.805, 0.17, 0.46, 0.6).fold(true)
  .slope(0.17, 0.46, 0.15, 0.36, 0.45).fold()
  .slope(0.2, 0.36, 0.215, 0.34, 0.7).slope(0.215, 0.34, 0.185, 0.05, 0.8).arc(0.165, 0.045, 0.03, 0, -80, 2);

/** Летающая тарелка: белая кабина, цветной диск и луч, на котором она стоит. */
const saucer = () => profile(true)
  .arc(0, 0.86, 0.25, 90, 4, 9).fold()
  .slope(0.25, 0.86, 0.32, 0.83, 0.75).slope(0.32, 0.83, 0.57, 0.69).arc(0.565, 0.65, 0.045, 70, -60, 5).slope(0.585, 0.61, 0.26, 0.48, 0.45).fold(true)
  .slope(0.2, 0.48, 0.34, 0.06, 0.6).arc(0.33, 0.04, 0.03, 20, -80, 3);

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
  stand: { draw: stand, tall: 0.12, middle: 0.06, flat: 5, balls: [[0.06, 0.48]], ends: [[0.06, 0.52]] },
  rocket: { draw: rocket, tall: 1.78, middle: 0.8, flat: 1, balls: [[0.14, 0.36], [0.5, 0.29], [0.92, 0.32], [1.36, 0.2]], ends: [[0.2, 0.47], [0.9, 0.34], [1.55, 0.24]] },
  mushroom: { draw: mushroom, tall: 1.32, middle: 0.7, flat: 1, head: [0.94, 0.46], balls: [[0.14, 0.24], [0.5, 0.2], [0.98, 0.45]], ends: [[0.15, 0.34], [0.94, 0.58]] },
  snowman: { draw: snowman, tall: 1.72, middle: 0.8, flat: 1, head: [1.3, 0.24], balls: [[0.37, 0.44], [0.84, 0.315], [1.3, 0.25], [1.6, 0.17]], ends: [[0.4, 0.47], [1.1, 0.4], [1.55, 0.27]] },
  lighthouse: { draw: lighthouse, tall: 1.72, middle: 0.8, flat: 1, balls: [[0.2, 0.42], [0.6, 0.35], [1.02, 0.29], [1.42, 0.22]], ends: [[0.2, 0.5], [0.9, 0.36], [1.5, 0.27]] },
  pin: { draw: pin, tall: 1.68, middle: 0.75, flat: 1, head: [1.46, 0.22], balls: [[0.22, 0.33], [0.5, 0.4], [0.86, 0.26], [1.46, 0.225]], ends: [[0.4, 0.44], [1.45, 0.25]] },
  cupcake: { draw: cupcake, tall: 1.37, middle: 0.6, flat: 1, balls: [[0.2, 0.38], [0.52, 0.48], [0.84, 0.36], [1.14, 0.2]], ends: [[0.3, 0.5], [0.62, 0.56], [1.2, 0.2]] },
  balloon: { draw: balloon, tall: 1.72, middle: 0.95, flat: 1, head: [1.18, 0.54], balls: [[0.2, 0.2], [0.6, 0.26], [1.18, 0.54]], ends: [[0.2, 0.26], [1.18, 0.57]] },
  saucer: { draw: saucer, tall: 1.11, middle: 0.6, flat: 1, head: [0.66, 0.5], balls: [[0.12, 0.3], [0.64, 0.42], [0.9, 0.24]], ends: [[0.15, 0.36], [0.68, 0.62], [0.88, 0.27]] },
};

/** Фигурки, которые выбирают себе игроки: в вечере игр и в «Магнате». */
export const FIGURES = ['rocket', 'mushroom', 'snowman', 'lighthouse', 'pin', 'cupcake', 'balloon', 'saucer'];

/** Из чего сложена такая фигурка: подставка и сама она. size — ширина подставки в клетках. */
export const pawnOf = (shape, color, size) => [{ shape: 'stand', color, size }, { shape, color, size: size * 0.87, y: size * 0.12 }];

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
