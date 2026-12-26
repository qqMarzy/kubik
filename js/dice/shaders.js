// Кубики рисуются без моделей и картинок: форма, точки, свет и тень заданы
// формулами прямо в шейдере. Поэтому края гладкие при любом увеличении.
//
// Здесь общие формулы, тень на столе, светлые линии на столе (волны и отметки) и сам
// кубик — в двух видах. Главная кисть (brush-gl.js) для каждой точки экрана ищет, где луч
// встретит кубик. Быстрая (brush-quick.js) рисует готовую сетку скруглённого куба, а
// освещает его теми же формулами, поэтому выглядят они одинаково. Фишки настольных игр обе
// кисти рисуют сеткой, см. shapes.js.

import { HALF, ROUND } from './physics.js';
import { MOST_BALLS, SHAPES } from './shapes.js';

const SAMPLES = 4; // столько раз за кадр рисуется кубик: сглаживание краёв и смаз в полёте
export const NEAR = 5; // от стольких соседей кубик принимает тень

const f = (x) => Number(x).toFixed(6);

const COMMON = `#version 300 es
precision highp float;
precision highp int;

uniform vec4 uView;   // центр стола на экране (x, y), фокус в пикселях, расстояние до камеры
uniform vec2 uTilt;   // синус и косинус наклона камеры
uniform vec2 uSize;   // размер холста
uniform vec3 uLamp;   // большая мягкая лампа: слева, сверху, за кубиком
uniform vec3 uGrow;   // размер кубика по осям: обычно 1, меньше — уменьшен или сжат
uniform mat3 uRot;    // поворот кубика
uniform vec3 uPos;    // центр кубика

const float H = ${f(HALF)};
const float ROUND = ${f(ROUND)};
const float CORE = H - ROUND;
const float LAMP_SIZE = 0.16;

float box(vec3 p) {
  vec3 q = abs(p) - CORE;
  return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - ROUND;
}

float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))) - 0.5; }
`;

// ---------- Тень на столе ----------

export const TABLE_VERT = `${COMMON}
uniform vec4 uPatch; // участок стола, который нужно закрасить: x0 z0 x1 z1
out vec2 vSpot;

void main() {
  vSpot = mix(uPatch.xy, uPatch.zw, vec2(gl_VertexID & 1, gl_VertexID >> 1));
  vec3 d = vec3(vSpot.x, -H, vSpot.y); // от точки, куда смотрит камера
  float up = d.y * uTilt.y - d.z * uTilt.x;
  float w = uView.w - (d.y * uTilt.x + d.z * uTilt.y);
  gl_Position = vec4((2.0 * uView.xy / uSize - 1.0) * w + 2.0 * vec2(d.x, up) * uView.z / uSize, 0.0, w);
}`;

/** steps — сколько раз уточняем, где луч к лампе ближе всего к кубику; soft — для быстрой кисти: только сила тени. */
const shadow = (steps, soft) => `${COMMON}
in vec2 vSpot;
out vec4 color;
uniform vec4 uPatch;
uniform vec3 uShade; // цвет тени

vec3 toLocal(vec3 v) { return (v / uGrow) * uRot; }

// Какую часть лампы видно из точки стола. Ищем место, где луч к лампе ближе
// всего к кубику: чем выше там кубик, тем мягче край тени.
float lampSeen(vec3 ro, vec3 rd) {
  float mid = -dot(ro, rd);
  float a = max(mid - 0.95, 0.002), b = mid + 0.95;
  float past = 0.78 + LAMP_SIZE * b;
  if (b <= a || dot(ro, ro) - mid * mid > past * past) return 1.0; // луч проходит далеко
  const float G = 0.61803399;
  float c = b - G * (b - a), d = a + G * (b - a);
  float fc = box(ro + rd * c) / c, fd = box(ro + rd * d) / d;
  for (int i = 0; i < ${steps}; i++) {
    if (fc < fd) { b = d; d = c; fd = fc; c = b - G * (b - a); fc = box(ro + rd * c) / c; }
    else         { a = c; c = d; fc = fd; d = a + G * (b - a); fd = box(ro + rd * d) / d; }
  }
  float s = clamp(min(fc, fd) / LAMP_SIZE, -1.0, 1.0);
  return 0.25 * (1.0 + s) * (1.0 + s) * (2.0 - s);
}

float side(vec3 a, vec3 b, vec3 n) {
  return dot(n, normalize(cross(a, b))) * acos(clamp(dot(a, b), -0.99999, 0.99999));
}

float quad(vec3 a, vec3 b, vec3 c, vec3 d, vec3 n) {
  a = normalize(a); b = normalize(b); c = normalize(c); d = normalize(d);
  return abs(side(a, b, n) + side(b, c, n) + side(c, d, n) + side(d, a, n));
}

// Какую часть неба над точкой стола закрывает кубик: рядом — точная формула
// для куба, далеко — простая оценка по его средней площади.
float skyHidden(vec3 p, vec3 n) {
  const float B = ${f(HALF - ROUND * 0.18)};
  float far = length(p);
  float rough = -0.427 * dot(p, n) / (far * far * far);
  if (far > 2.0) return rough;

  vec3 s = sign(p + 1e-5) * B, a = abs(p);
  float sum = 0.0;
  if (a.x > B) sum += quad(vec3(s.x,-B,-B)-p, vec3(s.x,B,-B)-p, vec3(s.x,B,B)-p, vec3(s.x,-B,B)-p, n);
  if (a.y > B) sum += quad(vec3(-B,s.y,-B)-p, vec3(B,s.y,-B)-p, vec3(B,s.y,B)-p, vec3(-B,s.y,B)-p, n);
  if (a.z > B) sum += quad(vec3(-B,-B,s.z)-p, vec3(B,-B,s.z)-p, vec3(B,B,s.z)-p, vec3(-B,B,s.z)-p, n);
  return mix(clamp(sum / 6.2831853, 0.0, 1.0), rough, smoothstep(1.5, 2.0, far));
}

void main() {
  vec3 g = vec3(vSpot.x, 0.0, vSpot.y);
  vec3 ro = toLocal(g - uPos);

  float key = lampSeen(ro, normalize(toLocal(uLamp - g)));
  float sky = 1.0 - skyHidden(ro, normalize(toLocal(vec3(0.0, 1.0, 0.0))));
  float light = 0.46 * key + 0.54 * sky * sky;
  float dark = 1.0 - pow(clamp(light, 0.0, 1.0), 0.4545);

  // К краям участка тень сходит на нет, а зерно в долю оттенка прячет ступеньки.
  vec2 rim = min(vSpot - uPatch.xy, uPatch.zw - vSpot);
  dark *= smoothstep(0.0, 1.0, min(rim.x, rim.y));
${soft ? '  color = vec4(dark);' : `  dark = clamp(dark + grain(gl_FragCoord.xy) * 0.0135 * smoothstep(0.0, 0.004, dark), 0.0, 1.0);

  color = vec4(uShade * dark, dark);`}
}`;

export const SHADOW_FRAG = shadow(13, false);
export const SOFT_FRAG = shadow(9, true);

/** Тень точёной фигуры: для неё это несколько шаров, один над другим, а у плоских — сплюснутых. */
const pawnShadow = (soft) => `${COMMON}
in vec2 vSpot;
out vec4 color;
uniform vec4 uPatch;
uniform vec3 uShade;
uniform vec2 uBalls[${MOST_BALLS}]; // высота и радиус; радиус 0 — такого шара нет
uniform float uFlat;

void main() {
  vec3 g = vec3(vSpot.x, 0.0, vSpot.y), press = vec3(1.0, uFlat, 1.0), l = normalize((uLamp - g) * press);
  float key = 1.0, sky = 1.0;
  for (int i = 0; i < ${MOST_BALLS}; i++) {
    if (uBalls[i].y <= 0.0) continue;
    vec3 d = (uPos + (uRot * vec3(0.0, uBalls[i].x, 0.0)) * uGrow - g) * press;
    float r = uBalls[i].y * uGrow.x, far = length(d), t = dot(d, l);
    if (t > 0.0) {
      float s = clamp((length(d - l * t) - r) / (LAMP_SIZE * t + 0.02), -1.0, 1.0);
      key = min(key, 0.25 * (1.0 + s) * (1.0 + s) * (2.0 - s));
    }
    sky *= 1.0 - clamp(d.y / far + 0.12, 0.0, 1.0) * min(r * r / (far * far), 1.0) * 0.8;
  }
  float dark = 1.0 - pow(clamp(0.46 * key + 0.54 * sky * sky, 0.0, 1.0), 0.4545);

  vec2 rim = min(vSpot - uPatch.xy, uPatch.zw - vSpot);
  dark *= smoothstep(0.0, 0.4 * uGrow.x, min(rim.x, rim.y));
${soft ? '  color = vec4(dark);' : `  dark = clamp(dark + grain(gl_FragCoord.xy) * 0.0135 * smoothstep(0.0, 0.004, dark), 0.0, 1.0);
  color = vec4(uShade * dark, dark);`}
}`;

export const PAWN_SHADOW_FRAG = pawnShadow(false);
export const PAWN_SOFT_FRAG = pawnShadow(true);

// Быстрая кисть считает тени на маленькой картинке, а здесь растягивает её на стол.
export const SPREAD_FRAG = `${COMMON}
out vec4 color;
uniform sampler2D uSoft;
uniform vec3 uShade;

void main() {
  float dark = texture(uSoft, gl_FragCoord.xy / uSize).r;
  dark = clamp(dark + grain(gl_FragCoord.xy) * 0.0135 * smoothstep(0.0, 0.004, dark), 0.0, 1.0);
  color = vec4(uShade * dark, dark);
}`;

// ---------- Светлые линии на столе ----------

export const GLOW_FRAG = `${COMMON}
in vec2 vSpot;
out vec4 color;
uniform vec4 uLine;  // середина (x, z), радиус и толщина
uniform vec3 uShape; // косинус и синус поворота, доля квадратности: 0 — круг, 1 — квадрат
uniform vec4 uTint;  // цвет и сила

void main() {
  vec2 p = vSpot - uLine.xy;
  p = vec2(p.x * uShape.x - p.y * uShape.y, p.x * uShape.y + p.y * uShape.x);
  float corner = uLine.z * mix(1.0, 0.42, uShape.z);
  vec2 q = abs(p) - (uLine.z - corner);
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - corner;
  float k = uShape.z > 0.5
    ? 1.0 - smoothstep(uLine.w * 0.5 - fwidth(d), uLine.w * 0.5 + fwidth(d), abs(d))
    : exp(-d * d / (uLine.w * uLine.w));
  color = vec4(uTint.rgb, 1.0) * k * uTint.a;
}`;

// ---------- Кубик ----------

// Соседи: сколько их, где, какого размера и как повёрнуты.
const CROWD = `
uniform int uCount;
uniform vec4 uNear[${NEAR}];
uniform mat3 uNearRot[${NEAR}];

// Сосед закрывает часть неба и, если стоит на пути, лампу. Сколько видно неба и лампы.
vec2 crowd(vec3 w, vec3 n, vec3 l) {
  vec2 seen = vec2(1.0);
  for (int i = 0; i < uCount; i++) {
    vec3 d = (uNear[i].xyz - w) / uNear[i].w;
    float far = length(d);
    float hide = clamp(dot(n, d) / far + 0.15, 0.0, 1.0) * min(0.40 / (far * far), 1.0);
    seen.x *= 1.0 - 0.6 * hide;
    float t = dot(d, l);
    if (t > 0.0) {
      float s = clamp(box((l * t - d) * uNearRot[i]) / (LAMP_SIZE * t + 0.02), -1.0, 1.0);
      seen.y *= 0.25 * (1.0 + s) * (1.0 + s) * (2.0 - s);
    }
  }
  return seen;
}
`;

const FACE = `
// Цвета стола, кубика, точек и единицы — уже в линейной яркости, как складывается свет.
uniform vec3 uTable;
uniform vec3 uBody;
uniform vec3 uPip;
uniform vec3 uOne;
uniform float uDim;  // 1 — погашенный кубик

const float SPREAD = 0.232; // от середины грани до точек
const float RIM = 0.016;    // мягкая кромка точки

// Сумма противоположных граней — 7, как у обычного кубика.
// Возвращает: где на грани ближайшая точка (x, y), её радиус и число на грани.
vec4 pips(vec3 p) {
  vec3 a = abs(p);
  vec2 u; float n;
  if (a.x > a.y && a.x > a.z) { u = p.zy; n = p.x > 0.0 ? 3.0 : 4.0; }
  else if (a.y > a.z)         { u = p.xz; n = p.y > 0.0 ? 1.0 : 6.0; }
  else                        { u = p.xy; n = p.z > 0.0 ? 2.0 : 5.0; }

  vec2 s = vec2(u.x < 0.0 ? -SPREAD : SPREAD, u.y < 0.0 ? -SPREAD : SPREAD);
  vec2 c;
  if (n < 1.5) c = vec2(0.0);
  else if (n < 3.5) c = u.x + u.y < 0.0 ? vec2(-SPREAD) : vec2(SPREAD);
  else c = s;
  if (n == 3.0 || n == 5.0) c = dot(u, u) < dot(u - c, u - c) ? vec2(0.0) : c;
  if (n == 6.0 && abs(u.y) < SPREAD * 0.5) c.y = 0.0;
  return vec4(c, n < 1.5 ? 0.150 : 0.092, n);
}

// Точка мира на грани с номером n: обратно к раскладке из pips().
vec3 lift(vec2 c, float h, float n) {
  if (n == 3.0 || n == 4.0) return vec3(n == 3.0 ? h : -h, c.y, c.x);
  if (n == 1.0 || n == 6.0) return vec3(c.x, n == 1.0 ? h : -h, c.y);
  return vec3(c, n == 2.0 ? h : -h);
}

// Что отражается в глянце: стол снизу, светлая комната и лампа сверху.
vec3 room(vec3 r, vec3 table, float blur) {
  vec3 sky = mix(vec3(0.44, 0.38, 0.54), vec3(0.82, 0.79, 0.88), clamp(r.y, 0.0, 1.0));
  float lamp = smoothstep(0.84 - blur, 0.985, dot(r, normalize(uLamp)));
  return mix(table, sky, smoothstep(-0.25, 0.35, r.y)) + (2.4 - 2.0 * blur) * lamp;
}

// Цвет точки кубика: w — где она, n — куда смотрит поверхность, flatN — куда смотрит вся
// грань, ray — откуда глядим, seen — сколько видно неба и лампы, paint — какого она цвета,
// inside — насколько точка внутри ямки.
vec3 shine(vec3 w, vec3 n, vec3 flatN, vec3 ray, vec2 seen, vec3 paint, float inside) {

  // Свет: лампа, небо и отсвет от стола.
  vec3 l = normalize(uLamp - w);
  float key = clamp((dot(n, l) + 0.2) / 1.2, 0.0, 1.0);
  key *= key * (3.0 - 2.0 * key) * seen.y;
  float sky = (0.5 + 0.5 * n.y) * seen.x;
  float open = mix(0.42, 1.0, smoothstep(0.0, 1.0, w.y / uGrow.y)) * seen.x; // у самого стола темнее
  float fill = clamp(dot(n, vec3(0.538, 0.244, 0.806)), 0.0, 1.0);
  vec3 light = vec3(0.60, 0.585, 0.565) * key
             + vec3(0.455, 0.430, 0.515) * sky
             + (uTable * 2.6 + 0.02) * (1.0 - sky) * open
             + vec3(0.115, 0.098, 0.150) * fill;
  // В ямке: ближний к лампе край в тени, дальний ловит свет.
  float slope = dot(n - flatN, l);
  float cave = mix(1.0, clamp(0.78 + 0.75 * slope, 0.25, 1.35), inside);

  // Блеск.
  float fres = 0.04 + 0.96 * pow(1.0 - clamp(-dot(n, ray), 0.0, 1.0), 5.0);
  vec3 gloss = room(reflect(ray, n), uTable * open, inside * 0.9) * fres * mix(0.75, 0.35, inside);

  vec3 c = paint * light * cave + gloss;
  c *= mix(vec3(1.0), vec3(0.40, 0.34, 0.47), uDim);
  c = c / (1.0 + max(c - 0.72, 0.0) * 0.5); // мягкий потолок яркости
  return pow(c, vec3(1.0 / 2.2));
}
`;

export const DIE_VERT = `${COMMON}
uniform vec4 uRect; // прямоугольник на экране: x0 y0 x1 y1

void main() {
  vec2 k = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  gl_Position = vec4(2.0 * mix(uRect.xy, uRect.zw, k) / uSize - 1.0, 0.0, 1.0);
}`;

export const DIE_FRAG = `${COMMON}${CROWD}${FACE}
out vec4 color;
uniform vec3 uMove;  // насколько кубик сдвинулся за время кадра
uniform vec4 uTurn;  // и насколько повернулся: ось и угол

vec3 spin(vec3 v, vec2 a) {
  return v * a.x + cross(uTurn.xyz, v) * a.y + uTurn.xyz * dot(uTurn.xyz, v) * (1.0 - a.x);
}

// Один снимок кубика: цвет, умноженный на прозрачность, и прозрачность.
// ago — сколько времени назад он сделан: 0 — сейчас, 1 — в начале кадра.
vec4 look(vec3 eye, vec3 ray, float ago, float pixel) {
  vec3 pos = uPos - uMove * ago;
  vec2 past = vec2(cos(uTurn.w * ago), sin(uTurn.w * ago));
  vec3 ro = spin((eye - pos) / uGrow, past) * uRot;
  vec3 rd = normalize(spin(ray / uGrow, past) * uRot);

  // Луч входит в куб, чуть увеличенный на сглаживание края.
  vec3 inv = 1.0 / (rd + vec3(1e-7));
  vec3 mid = -ro * inv, ext = abs(inv) * (H + 2.0 * pixel * uView.w / uGrow.y);
  float t = max(max(mid.x - ext.x, mid.y - ext.y), mid.z - ext.z);
  float end = min(min(mid.x + ext.x, mid.y + ext.y), mid.z + ext.z);
  if (t > end || end < 0.0) return vec4(0.0);
  t = max(t, 0.0);

  // Сначала ищем гладкий кубик без точек.
  float edge = 1e3, near = t, cover = 1.0;
  bool hit = false;
  for (int i = 0; i < 40; i++) {
    float d = box(ro + rd * t);
    if (d < 0.0004) { hit = true; break; }
    float k = d / (t * pixel);
    if (k < edge) { edge = k; near = t; }
    t += d;
    if (t > end) break;
  }
  if (!hit) {
    if (edge > 0.8) return vec4(0.0);
    cover = 1.0 - edge / 0.8;
    t = near;
  }

  vec3 p = ro + rd * t;
  vec4 pip = pips(p);
  float radius = pip.z, depth = radius * 0.44;
  float ball = (radius * radius + depth * depth) / (2.0 * depth);
  vec3 center = lift(pip.xy, H + ball - depth, pip.w);

  // Потом, если попали в точку, спускаемся в ямку.
  vec3 q = abs(p) - CORE;
  vec3 n = normalize(sign(p) * max(q, vec3(1e-6)));
  if (hit && ball - length(p - center) > -RIM) {
    for (int i = 0; i < 12; i++) {
      p = ro + rd * t;
      float a = box(p), b = ball - length(p - center);
      float h = max(RIM - abs(a - b), 0.0) / RIM;
      float d = max(a, b) + h * h * RIM * 0.25;
      if (d < 0.0004) break;
      t += d;
    }
    float a = box(p), b = ball - length(p - center);
    float h = 0.5 * max(RIM - abs(a - b), 0.0) / RIM;
    q = abs(p) - CORE;
    vec3 wall = max(q.x, max(q.y, q.z)) > 0.0 ? sign(p) * max(q, 0.0) : n;
    n = normalize(mix(normalize(wall + n * 1e-5), (center - p) / ball, b > a ? 1.0 - h : h));
  }

  past.y = -past.y;
  n = normalize(spin(uRot * n, past) / uGrow);
  vec3 w = spin(uRot * p, past) * uGrow + pos;

  // Краска в точках.
  vec3 axis = lift(vec2(0.0), 1.0, pip.w);
  vec3 fromPip = p - lift(pip.xy, H, pip.w);
  float off = length(fromPip - axis * dot(fromPip, axis));
  vec3 flatN = spin(uRot * axis, past);
  float face = clamp(-dot(flatN, ray), 0.0, 1.0);
  float soft = clamp(0.8 * pixel * t / max(face, 0.12), 0.0, 0.05);
  float inside = 1.0 - smoothstep(-soft, soft, off - radius * 1.01);

  vec2 seen = crowd(w, n, normalize(uLamp - w));
  return vec4(shine(w, n, flatN, ray, seen, mix(uBody, pip.w == 1.0 ? uOne : uPip, inside), inside) * cover, cover);
}

void main() {
  const vec2 SHIFT[4] = vec2[4](vec2(-0.125, -0.375), vec2(0.375, -0.125), vec2(0.125, 0.375), vec2(-0.375, 0.125));
  vec3 up = vec3(0.0, uTilt.y, -uTilt.x), fwd = vec3(0.0, -uTilt.x, -uTilt.y);
  vec3 eye = vec3(0.0, H, 0.0) - fwd * uView.w;
  vec4 sum = vec4(0.0);
  float jitter = grain(gl_FragCoord.xy) + 0.5;
  for (int i = 0; i < ${SAMPLES}; i++) {
    vec2 px = gl_FragCoord.xy + SHIFT[i] - uView.xy;
    vec3 ray = normalize(vec3(px.x, 0.0, 0.0) + up * px.y + fwd * uView.z);
    sum += look(eye, ray, (float(i) + jitter) / float(${SAMPLES}), 1.0 / uView.z);
  }
  sum /= float(${SAMPLES});
  if (sum.a <= 0.0) discard;
  color = vec4(clamp(sum.rgb + grain(gl_FragCoord.xy) * sum.a / 255.0, 0.0, 1.0), sum.a);
}`;

// ---------- Кубик для быстрой кисти ----------

// Кубик рисуется сеткой по нескольку раз со сдвигом меньше точки экрана: так выходят и
// гладкие края, и смаз в полёте. Соседей хватает посчитать в узлах сетки. Пока кубик
// движется (flying), в узлах считается и весь цвет граней, а по точкам — только ямки.
const quickVert = (flying) => `${COMMON}${CROWD}${flying ? FACE : ''}
layout(location = 0) in vec3 aSpot; // точка на поверхности кубика
uniform vec3 uMove;    // насколько кубик сдвинулся за время кадра
uniform vec4 uTurn;    // и насколько повернулся: ось и угол
uniform vec3 uCell;    // участок экрана, который рисуем: левый нижний угол и сторона
uniform float uCopies; // сколько раз рисуется кубик
out vec3 vSpot;
out vec3 vWorld;
out vec2 vSeen;
${flying ? 'out vec3 vTint;' : ''}
flat out mat3 vRot;
flat out float vCopy;

void main() {
  vCopy = float(gl_InstanceID);
  float ago = (vCopy + 0.5) / uCopies, turn = -uTurn.w * ago;
  float c = cos(turn), s = sin(turn);
  vec3 a = uTurn.xyz, b = a * (1.0 - c);
  vRot = mat3(b * a.x + vec3(c, a.z * s, -a.y * s), b * a.y + vec3(-a.z * s, c, a.x * s), b * a.z + vec3(a.y * s, -a.x * s, c)) * uRot;

  vSpot = aSpot;
  vWorld = (vRot * aSpot) * uGrow + uPos - uMove * ago;
  vec3 n = normalize(vRot * (aSpot - clamp(aSpot, -CORE, CORE)) / uGrow);
  vSeen = crowd(vWorld, n, normalize(uLamp - vWorld));
${flying ? '  vTint = shine(vWorld, n, n, normalize(vWorld - vec3(0.0, H + uTilt.x * uView.w, uTilt.y * uView.w)), vSeen, uBody, 0.0);' : ''}

  vec3 d = vWorld - vec3(0.0, H, 0.0); // от точки, куда смотрит камера
  float up = d.y * uTilt.y - d.z * uTilt.x;
  float w = uView.w - (d.y * uTilt.x + d.z * uTilt.y);
  vec2 shift = fract(vCopy * vec2(0.7548777, 0.5698403) + 0.5 / uCopies) - 0.5;
  gl_Position = vec4((2.0 * (uView.xy + shift - uCell.xy) / uCell.z - 1.0) * w + 2.0 * vec2(d.x, up) * uView.z / uCell.z, 0.0, w);
}`;

const quickFrag = (flying) => `${COMMON}${FACE}
in vec3 vSpot;
in vec3 vWorld;
in vec2 vSeen;
${flying ? 'in vec3 vTint;' : ''}
flat in mat3 vRot;
flat in float vCopy;
out vec4 color;
uniform float uCopies;
uniform float uPixel; // ширина точки экрана в мире

// Снимки складываются в восьми битах: зерно не даёт округлению накопиться.
void add(vec3 c) {
  color = vec4(clamp(c / uCopies + grain(gl_FragCoord.xy + vCopy * vec2(5.3, 9.7)) / 255.0, 0.0, 1.0), 1.0 / uCopies);
}

void main() {
  vec4 pip = pips(vSpot);
  float radius = pip.z;
  vec3 mid = lift(pip.xy, H, pip.w);
${flying ? '  if (dot(vSpot - mid, vSpot - mid) > radius * radius * 1.7) { add(vTint); return; }' : ''}

  // На скруглениях сетка чуть срезает углы: возвращаемся на поверхность.
  vec3 core = clamp(vSpot, -CORE, CORE);
  vec3 n = normalize(vSpot - core), p = core + n * ROUND;
  float depth = radius * 0.44;
  float ball = (radius * radius + depth * depth) / (2.0 * depth);
  vec3 center = lift(pip.xy, H + ball - depth, pip.w);
  vec3 eye = vec3(0.0, H + uTilt.x * uView.w, uTilt.y * uView.w), ray = normalize(vWorld - eye);

  // Попали в точку — луч идёт дальше, до дна ямки. Кромка у неё мягкая.
  float gap = ball - length(p - center);
  if (gap > 0.0) {
    vec3 rd = normalize((ray / uGrow) * vRot), oc = p - center;
    float along = dot(oc, rd);
    p += rd * (sqrt(max(along * along - dot(oc, oc) + ball * ball, 0.0)) - along);
    n = normalize(mix(n, (center - p) / ball, 1.0 - 0.5 * max(RIM + box(p), 0.0) / RIM));
  } else if (gap > -RIM) {
    n = normalize(mix(n, (center - p) / ball, 0.5 * (RIM + gap) / RIM));
  }

  vec3 axis = lift(vec2(0.0), 1.0, pip.w);
  vec3 fromPip = p - mid;
  float off = length(fromPip - axis * dot(fromPip, axis));
  vec3 flatN = vRot * axis;
  float soft = clamp(0.8 * uPixel / max(-dot(flatN, ray), 0.12), 0.0, 0.05);
  float inside = 1.0 - smoothstep(-soft, soft, off - radius * 1.01);

  add(shine(vWorld, normalize(vRot * n / uGrow), flatN, ray, vSeen, mix(uBody, pip.w == 1.0 ? uOne : uPip, inside), inside));
}`;

export const REST_VERT = quickVert(false);
export const REST_FRAG = quickFrag(false);
export const MOVE_VERT = quickVert(true);
export const MOVE_FRAG = quickFrag(true);

// Готовая картинка кубика переносится на экран точка в точку.
export const STAMP_FRAG = `${COMMON}
out vec4 color;
uniform sampler2D uAtlas;
uniform ivec2 uFrom; // насколько картинка сдвинута от своего места на экране

void main() {
  color = texelFetch(uAtlas, ivec2(gl_FragCoord.xy) + uFrom, 0);
}`;

// ---------- Фишка ----------

// Фишка закрывает сама себя: голова — тело. Поэтому у каждого снимка свой слой глубины,
// следующий ближе предыдущего, а внутри слоя видно только то, что впереди.
export const PAWN_VERT = `${COMMON}
layout(location = 0) in vec3 aSpot;
layout(location = 1) in vec4 aSide; // наклон поверхности и сколько видно неба
uniform vec3 uMove;
uniform vec3 uCell;
uniform float uCopies;
out vec3 vSpot;
out vec3 vWorld;
out vec3 vSide;
out float vSky;
flat out float vCopy;

void main() {
  vCopy = float(gl_InstanceID);
  vSpot = aSpot;
  vSky = aSide.w;
  vSide = uRot * aSide.xyz / uGrow;
  vWorld = (uRot * aSpot) * uGrow + uPos - uMove * (vCopy + 0.5) / uCopies;

  vec3 d = vWorld - vec3(0.0, H, 0.0);
  float up = d.y * uTilt.y - d.z * uTilt.x;
  float w = uView.w - (d.y * uTilt.x + d.z * uTilt.y);
  vec2 shift = fract(vCopy * vec2(0.7548777, 0.5698403) + 0.5 / uCopies) - 0.5;
  float middle = uView.w - ((uPos.y + ${f(SHAPES.pawn.middle)} * uGrow.y - H) * uTilt.x + uPos.z * uTilt.y);
  float deep = clamp((w - middle) / (3.2 * uGrow.y) + 0.5, 0.0, 1.0);
  gl_Position = vec4((2.0 * (uView.xy + shift - uCell.xy) / uCell.z - 1.0) * w + 2.0 * vec2(d.x, up) * uView.z / uCell.z,
    (1.0 - 2.0 * (vCopy + 1.0 - deep) / uCopies) * w, w);
}`;

export const PAWN_FRAG = `${COMMON}${FACE}
in vec3 vSpot;
in vec3 vWorld;
in vec3 vSide;
in float vSky;
flat in float vCopy;
out vec4 color;
uniform float uCopies;
uniform vec2 uHead;  // голова: высота и радиус; радиус 0 — её нет
uniform vec3 uWhite; // белые части

void main() {
  vec3 n = normalize(vSide), l = normalize(uLamp - vWorld);
  vec2 seen = vec2(abs(vSky), 1.0);
  // Тень от головы на теле.
  if (uHead.y > 0.0 && vSpot.y < uHead.x - uHead.y * 0.7) {
    vec3 d = uPos + (uRot * vec3(0.0, uHead.x, 0.0)) * uGrow - vWorld;
    float t = dot(d, l), s = clamp((length(d - l * t) - uHead.y * uGrow.x) / (LAMP_SIZE * max(t, 0.0) + 0.04), -1.0, 1.0);
    seen.y = 0.25 * (1.0 + s) * (1.0 + s) * (2.0 - s);
  }
  vec3 ray = normalize(vWorld - vec3(0.0, H + uTilt.x * uView.w, uTilt.y * uView.w));
  vec3 c = shine(vWorld, n, n, ray, seen, vSky < 0.0 ? uWhite : uBody, 0.0);
  color = vec4(clamp(c / uCopies + grain(gl_FragCoord.xy + vCopy * vec2(5.3, 9.7)) / 255.0, 0.0, 1.0), 1.0 / uCopies);
}`;
