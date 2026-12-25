// QR-код для ссылки на комнату: qrCells(текст) возвращает квадрат из 0 и 1.
//
// Версии 1–6 с уровнем M: до 106 байт, и часть кода может быть закрыта пальцем
// или бликом. У всех этих версий блоки данных одинаковой длины, это и упрощает код.

const SIZES = [ // байт данных в блоке, байт исправления ошибок, сколько блоков
  [16, 10, 1], [28, 16, 1], [44, 26, 1], [32, 18, 2], [43, 24, 2], [27, 16, 4],
];

// Арифметика поля GF(256), на которой держится исправление ошибок.
const EXP = [], LOG = [];
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = x;
  LOG[x] = i;
  x = x < 128 ? x * 2 : (x * 2) ^ 0x11d;
}
const times = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);

/** Байты исправления ошибок: остаток от деления данных на порождающий многочлен. */
function checkBytes(data, count) {
  let poly = [1];
  for (let i = 0; i < count; i++) {
    const next = poly.concat(0);
    poly.forEach((c, j) => (next[j + 1] ^= times(c, EXP[i])));
    poly = next;
  }
  const rest = data.concat(new Array(count).fill(0));
  for (let i = 0; i < data.length; i++) {
    const lead = rest[i];
    poly.forEach((c, j) => (rest[i + j] ^= times(c, lead)));
  }
  return rest.slice(data.length);
}

/** Текст → байты в том порядке, в каком они ложатся в картинку. */
function pack(bytes, [length, checks, blocks]) {
  const bits = [];
  const put = (value, n) => {
    for (let i = n - 1; i >= 0; i--) bits.push((value >> i) & 1);
  };
  put(4, 4); // дальше идут просто байты
  put(bytes.length, 8);
  bytes.forEach((b) => put(b, 8));
  const total = length * blocks * 8;
  put(0, Math.min(4, total - bits.length));
  while (bits.length % 8) bits.push(0);
  for (let i = 0; bits.length < total; i++) put(i % 2 ? 0x11 : 0xec, 8);

  const data = [];
  for (let i = 0; i < total; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  const parts = Array.from({ length: blocks }, (_, i) => data.slice(i * length, (i + 1) * length));
  const extras = parts.map((part) => checkBytes(part, checks));
  const mix = (list, n) => Array.from({ length: n * blocks }, (_, i) => list[i % blocks][Math.floor(i / blocks)]);
  return mix(parts, length).concat(mix(extras, checks));
}

const MASKS = [
  (r, c) => (r + c) % 2 === 0,
  (r) => r % 2 === 0,
  (r, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

export function qrCells(text) {
  const bytes = Array.from(new TextEncoder().encode(text));
  const version = SIZES.findIndex(([length, , blocks]) => bytes.length + 2 <= length * blocks) + 1;
  if (!version) throw new Error('Ссылка для QR-кода слишком длинная');
  const size = version * 4 + 17;
  const cells = Array.from({ length: size }, () => new Array(size).fill(null)); // null — место для данных
  const set = (r, c, on) => {
    if (r >= 0 && c >= 0 && r < size && c < size) cells[r][c] = on ? 1 : 0;
  };

  // Три больших квадрата в углах и один маленький: по ним камера находит код.
  const square = (row, col, reach, dark) => {
    for (let r = -reach; r <= reach; r++) {
      for (let c = -reach; c <= reach; c++) set(row + r, col + c, dark(Math.max(Math.abs(r), Math.abs(c))));
    }
  };
  const corner = (d) => d < 2 || d === 3;
  square(3, 3, 4, corner);
  square(3, size - 4, 4, corner);
  square(size - 4, 3, 4, corner);
  if (version > 1) square(size - 7, size - 7, 2, (d) => d !== 1);
  for (let i = 8; i < size - 8; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }

  /** Служебная полоска: уровень защиты и номер маски, записаны дважды. */
  const format = (mask) => {
    let rest = mask << 10;
    for (let i = 14; i >= 10; i--) if ((rest >> i) & 1) rest ^= 0x537 << (i - 10);
    const code = ((mask << 10) | rest) ^ 0x5412;
    for (let i = 0; i < 15; i++) {
      const on = (code >> i) & 1;
      if (i < 6) set(i, 8, on);
      else if (i < 8) set(i + 1, 8, on);
      else set(8, i === 8 ? 7 : 14 - i, on);
      if (i < 8) set(8, size - 1 - i, on);
      else set(size - 15 + i, 8, on);
    }
    set(size - 8, 8, 1);
  };
  format(0); // занимаем место, настоящая маска выберется ниже

  // Данные идут змейкой по два столбца снизу справа.
  const stream = pack(bytes, SIZES[version - 1]);
  const free = [];
  for (let col = size - 1, up = true; col > 0; col -= 2, up = !up) {
    if (col === 6) col--;
    for (let i = 0; i < size; i++) {
      const row = up ? size - 1 - i : i;
      for (const c of [col, col - 1]) if (cells[row][c] === null) free.push([row, c]);
    }
  }
  const bit = (i) => (i < stream.length * 8 ? (stream[i >> 3] >> (7 - (i % 8))) & 1 : 0);

  // Из восьми узоров берём самый ровный: без пятен и ложных угловых квадратов.
  let best = null;
  MASKS.forEach((masked, mask) => {
    free.forEach(([r, c], i) => (cells[r][c] = bit(i) ^ (masked(r, c) ? 1 : 0)));
    format(mask);
    const cost = roughness(cells);
    if (!best || cost < best.cost) best = { cost, cells: cells.map((row) => row.slice()) };
  });
  return best.cells;
}

function roughness(cells) {
  const size = cells.length;
  const lines = cells.map((row) => row.join('')).concat(cells.map((_, c) => cells.map((row) => row[c]).join('')));
  let cost = 0;
  for (const line of lines) {
    for (const run of line.match(/0{5,}|1{5,}/g) || []) cost += run.length - 2;
    for (let i = 0; i + 11 <= size; i++) {
      const part = line.slice(i, i + 11);
      if (part === '10111010000' || part === '00001011101') cost += 40;
    }
  }
  let dark = 0;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const v = cells[r][c];
      dark += v;
      if (r && c && cells[r - 1][c] === v && cells[r][c - 1] === v && cells[r - 1][c - 1] === v) cost += 3;
    }
  }
  return cost + Math.floor(Math.abs((dark / size / size) * 20 - 10)) * 10;
}

/** Готовая картинка: тёмные клетки одним контуром, поле вокруг оставляет плитка. */
export function qrPicture(text) {
  const cells = qrCells(text);
  const path = cells.map((row, r) => row.map((on, c) => (on ? `M${c} ${r}h1v1h-1z` : '')).join('')).join('');
  return `<svg viewBox="0 0 ${cells.length} ${cells.length}" shape-rendering="crispEdges" role="img" data-t-label aria-label="QR-код для входа"><path d="${path}"/></svg>`;
}
