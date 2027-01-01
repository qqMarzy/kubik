// Праздник поверх экрана: конфетти, салют и пепел от сгоревших очков.
//
// Рисуется на своём холсте, а он есть, только пока что-нибудь летит. На телевизоре холст
// обычно вдвое мельче экрана: издалека не видно, а рисовать вчетверо легче. Насколько мельче и
// сколько конфетти — решает power.js.

import { power } from './power.js';

const MANY = [240, 240, 90]; // больше частиц разом не бывает
const SHARE = [1, 1, 0.45]; // какая часть задуманного сыплется на самом деле
const FINE = { tv: [1, 0.5, 0.4], phone: [2, 1.5, 1] }; // точек холста в пикселе страницы
const GRAVITY = 1.5; // высот экрана в секунду за секунду
const PARTY = ['citron', 'die', 'olive', 'die-side', 'tomato']; // названия цветов из css/style.css
const ASH = ['die-side', 'wave', 'shade', 'ink'];

const root = document.documentElement;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const random = (a, b) => a + Math.random() * (b - a);
const pick = (list) => list[Math.floor(Math.random() * list.length)];

let canvas = null;
let ctx = null;
let width = 0, height = 0, ratio = 1;
let unit = 10; // размер одного кусочка, пикселей
let bits = [];
let clouds = []; // откуда ещё сыплется конфетти: { left, rate, owed }
let before = 0;
const paint = {}; // цвета из css, по именам

function open() {
  if (canvas) return;
  const css = getComputedStyle(root);
  PARTY.concat(ASH, 'pip').forEach((name) => (paint[name] = css.getPropertyValue(`--${name}`).trim()));
  canvas = document.createElement('canvas');
  canvas.className = 'fx';
  canvas.setAttribute('aria-hidden', 'true');
  width = root.clientWidth;
  height = root.clientHeight;
  const tv = root.classList.contains('on-tv');
  ratio = tv ? power.pick(FINE.tv) : Math.min(window.devicePixelRatio || 1, power.pick(FINE.phone));
  unit = tv ? height * 0.021 : 10;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  ctx = canvas.getContext('2d');
  document.body.append(canvas);
  before = performance.now();
  requestAnimationFrame(frame);
}

function close() {
  if (canvas) canvas.remove();
  canvas = null;
  bits = [];
  clouds = [];
}

/** kind: 'card' — бумажка, 'pip' — точка с кубика, 'die' — сам кубик, 'rocket' — ракета. */
function add(bit) {
  if (bits.length >= power.pick(MANY)) bits.shift();
  bits.push(Object.assign({
    kind: pick(['card', 'card', 'card', 'pip', 'die']),
    color: pick(PARTY),
    size: unit * random(0.7, 1.25),
    turn: random(0, 7),
    spin: random(-6, 6),
    flip: random(0, 7),
    flap: random(4, 11),
    age: 0,
    life: 2.2,
    drag: 1.6,
    fall: 1,
  }, bit));
}

function burst(x, y, { count = 26, power: force = 0.62, up = 0, life = 1.7, colors = PARTY } = {}) {
  const start = random(0, 7), many = Math.ceil(count * power.pick(SHARE));
  for (let i = 0; i < many; i++) {
    const angle = start + (i / many) * Math.PI * 2, speed = height * force * random(0.35, 1);
    add({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - up * height, color: pick(colors), life: life * random(0.7, 1), drag: 2.4, fall: 0.55 });
  }
}

function draw(bit) {
  const { x, y, size, kind, age, life, turn } = bit;
  const cos = Math.cos(turn) * ratio, sin = Math.sin(turn) * ratio;
  const thin = kind === 'card' ? Math.cos(bit.flip) : 1; // бумажка кувыркается: то ребром, то плашмя
  ctx.globalAlpha = Math.min(1, (life - age) * 3);
  ctx.setTransform(cos, sin, -sin * thin, cos * thin, x * ratio, y * ratio);
  ctx.fillStyle = paint[bit.color];
  if (kind === 'pip' || kind === 'rocket') {
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.42, 0, 7);
    ctx.fill();
    return;
  }
  if (kind === 'card') {
    ctx.fillRect(-size * 0.5, -size * 0.32, size, size * 0.64);
    return;
  }
  const r = size * 0.55;
  ctx.fillRect(-r, -r, r * 2, r * 2);
  ctx.fillStyle = bit.color === 'die' || bit.color === 'die-side' ? paint.pip : paint.die;
  ctx.beginPath();
  ctx.arc(0, 0, size * 0.2, 0, 7);
  ctx.fill();
}

function frame(now) {
  if (!canvas) return;
  const step = Math.min(Math.max(now - before, 0), 50) / 1000;
  before = now;
  power.tick(now);

  clouds = clouds.filter((cloud) => {
    cloud.left -= step;
    cloud.owed += cloud.rate * step;
    for (; cloud.owed >= 1; cloud.owed--) {
      add({ x: random(-0.05, 1.05) * width, y: -unit * 2, vx: random(-0.04, 0.04) * height, vy: random(0.1, 0.3) * height, life: 6, drag: 1.9, fall: 0.42 });
    }
    return cloud.left > 0;
  });

  const landed = [];
  bits = bits.filter((bit) => {
    bit.age += step;
    const slow = Math.exp(-bit.drag * step);
    bit.vx *= slow;
    bit.vy = bit.vy * slow + GRAVITY * bit.fall * height * step;
    bit.x += bit.vx * step + (bit.kind === 'card' ? Math.sin(bit.flip) * unit * 0.06 : 0);
    bit.y += bit.vy * step;
    bit.turn += bit.spin * step;
    bit.flip += bit.flap * step;
    const alive = bit.age < bit.life && bit.y < height + unit * 3;
    if (!alive && bit.end) landed.push(bit);
    return alive;
  });
  landed.forEach((bit) => bit.end(bit.x, bit.y));

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  bits.forEach(draw);
  if (bits.length || clouds.length) requestAnimationFrame(frame);
  else close();
}

export const fx = {
  /** Хлопок в точке экрана. */
  pop(x, y, how) {
    if (calm) return;
    open();
    burst(x, y, how);
  },

  /** Конфетти сыплется сверху столько секунд. */
  rain(seconds, rate = 56) {
    if (calm) return;
    open();
    clouds.push({ left: seconds, rate: rate * power.pick(SHARE), owed: 0 });
  },

  /** Ракета из точки from взлетает в точку to и рассыпается; end() — когда хлопнула. */
  rocket(from, to, end = () => {}) {
    if (calm) return;
    open();
    const life = random(0.5, 0.62), drag = 2.4, color = pick(['citron', 'die', 'tomato']);
    const push = drag / (1 - Math.exp(-drag * life)); // чтобы долететь ровно к концу
    add({
      kind: 'rocket', x: from.x, y: from.y, vx: (to.x - from.x) * push, vy: (to.y - from.y) * push,
      size: unit * 1.1, color, life, drag, fall: 0, spin: 0,
      end(x, y) {
        burst(x, y, { count: 34, power: 0.92, life: 1.6, colors: [color, color, 'die', pick(PARTY)] });
        end(x, y);
      },
    });
  },

  /** Очки сгорели: из прямоугольника rect сыплется пепел. */
  ash(rect) {
    if (calm) return;
    open();
    for (let i = 0; i < 26; i++) {
      add({
        kind: 'card', x: random(rect.left, rect.right), y: random(rect.top, rect.bottom), vx: random(-0.12, 0.12) * height, vy: random(-0.2, 0.02) * height,
        color: pick(ASH), size: unit * random(0.4, 0.9), life: random(0.7, 1.3), drag: 1.5, fall: 0.6,
      });
    }
  },

  clear: close,
};
