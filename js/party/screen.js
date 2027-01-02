// Дополнительный телевизор: повторяет картинку основного, которую записал mirror.js. Правил игр он не знает и сам ничего не
// решает.
//
// Картинка живёт в своём окошке внутри страницы, размером ровно с экран основного телевизора: так всё ложится на те же места,
// а окошко мы растягиваем под свой экран. Прислать картинку мог и чужой, поэтому верить ей нельзя. Страницу в окошке мы строим
// сами, по одному узлу, и только из того, что бывает в играх: скриптов, рамок, полей, ссылок и чужих адресов в этих списках нет.
// Проскочит что-то всё же — остановят правила в начале index.html (CSP): они действуют и в окошке. Запретить там скрипты совсем
// (sandbox) не выйдет: без них браузер не показывает и холсты.

import { createRenderer } from '../dice/render.js';
import { blend, matrix } from '../dice/math.js';
import { HUES } from '../marathon/hues.js';
import { steady } from '../power.js';
import { fx } from '../fx.js';
import { safely } from '../safe.js';
import { BIG, PEN } from './mirror.js';

const SVG = 'http://www.w3.org/2000/svg';
export const TAGS = 'a aside b br button canvas div em h1 h2 h3 h4 i li main ol p s section small span strong table tbody td th thead tr u ul'.split(' ');
export const SHAPES = 'circle clipPath defs ellipse g line linearGradient mask path polygon polyline radialGradient rect stop svg symbol text tspan'.split(' ');
const TRAITS = /^(id|class|style|hidden|role|lang|dir|width|height|disabled|tabindex|(aria|data)-[\w-]+)$/;
const SVG_TRAITS = /^(viewBox|d|points|c[xy]|r[xy]?|[xy][12]?|f[xy]|d[xy]|transform|offset|opacity|preserveAspectRatio|shape-rendering|clip-path|mask|gradientUnits|gradientTransform|clipPathUnits|text-anchor|dominant-baseline|(fill|stroke|stop|font)(-[a-z]+)*|patternUnits|pathLength)$/;
const ALIEN = /url\((?!["']?#)|image-set|expression|javascript:|@import/i; // чужие адреса в стилях: свои рисунки бывают только внутри страницы
const PARTY = { pop: 3, rain: 2, rocket: 3, ash: 1, clear: 0 }; // праздник: сколько у каждого слов
const MOTION = /^(transform|opacity|offset|easing|composite|filter|width|height|left|top|clipPath|backgroundColor|color|strokeDashoffset|strokeDasharray)$/;

const LONG = 6e6; // знаков в одной картинке: больше не бывает
const CROWD = 20000; // узлов на странице
const WIDE = 8192; // точек в стороне холста
const HOARD = 24e6; // знаков во всех снимках, которые помним
const STEP = 70; // мс: за столько доводим движение до следующего куска…
const SLOW = 300; // …а если слабый телевизор собирает куски реже — дольше, но не больше этого
const FLUENT = 200; // мс: перемены чаще этого — движение, реже — прыжок
const LATE = [15000, 60000]; // мс: снимка холста всё нет — значит, он потерялся. Пока идут другие снимки, ждём дольше: сеть медленная
const STILL = 4000; // мс без записок: больше ничего не идёт

const safe = (value) => typeof value === 'string' && value.length < 1e5 && !ALIEN.test(value);

/** Поворот кубика из матрицы, как его присылают, в кватернион: иначе промежуточного положения не посчитать. */
function turnOf(m) {
  const w = Math.sqrt(Math.max(0, 1 + m[0] + m[4] + m[8])) / 2, x = Math.sqrt(Math.max(0, 1 + m[0] - m[4] - m[8])) / 2;
  const y = Math.sqrt(Math.max(0, 1 - m[0] + m[4] - m[8])) / 2, z = Math.sqrt(Math.max(0, 1 - m[0] - m[4] + m[8])) / 2;
  if (w > 0.1) return [(m[5] - m[7]) / (4 * w), (m[6] - m[2]) / (4 * w), (m[1] - m[3]) / (4 * w), w];
  if (x >= y && x >= z) return [x, (m[1] + m[3]) / (4 * x), (m[2] + m[6]) / (4 * x), (m[5] - m[7]) / (4 * x)];
  if (y >= z) return [(m[1] + m[3]) / (4 * y), y, (m[5] + m[7]) / (4 * y), (m[6] - m[2]) / (4 * y)];
  return [(m[2] + m[6]) / (4 * z), (m[5] + m[7]) / (4 * z), z, (m[1] - m[3]) / (4 * z)];
}

/**
 * place  — куда положить окошко; tv — телевизор: кубики рисуем быстрой кистью;
 * onLost() — картинка сбилась, нужна целиком: зовём не чаще, чем приходят записки, а как часто просить, решает тот, кто слушает;
 * onTell(что) — основной телевизор рассказал что-то кроме картинки.
 */
export function createScreen({ place, tv = false, calm = false, onLost, onTell = () => {} }) {
  const box = document.createElement('iframe');
  box.className = 'mirror';
  box.setAttribute('aria-hidden', 'true');
  box.tabIndex = -1;
  box.srcdoc = `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="color-scheme" content="dark">${Array.from(document.querySelectorAll('link[rel="stylesheet"]'), ({ href }) => `<link rel="stylesheet" href="${href}">`).join('')}</head><body></body></html>`;
  let doc = null; // страница в окошке; null — стили ещё грузятся
  let view = null; // её кубики
  let size = { w: 1920, h: 1080 }; // экран основного телевизора
  let zoom = { k: 1, x: 0, y: 0 }; // и как он лёг на наш
  let todo = []; // куски, пришедшие, пока грузятся стили
  let half = null; // записка, от которой пришла только часть: { head, parts }
  let shown = 0; // какой кусок показали последним…
  let synced = false; // …и верна ли картинка: нет — ждём целую
  let closed = false;
  let pieces = 0;
  let came = 0; // когда прочитали прошлый кусок…
  let pace = STEP; // …и сколько мс между ними обычно
  let heard = 0; // когда пришла последняя записка…
  let shot = 0; // …и последний кусок снимка
  let stone = 0; // номер холста с кубиками: сам холст кисть меняет, когда ей вздумается, см. render.js
  const nodes = new Map(); // номер → узел
  const runs = new Map(); // номер → анимация
  const albums = new Map(); // снимок, который ещё идёт: номер → его части
  const shots = new Map(); // номер → снимок
  let hoard = 0; // сколько в них знаков
  const waiting = new Map(); // холст → { w, h, pic, pen, since, later: что нарисовать поверх, loading }
  const moved = new WeakMap(); // узел → когда он сдвинулся в прошлый раз

  function lost(error) {
    if (error) console.warn('Картинка сбилась:', error);
    synced = false;
    onLost();
  }

  // ---------- Страница ----------

  function set(node, name, value) {
    const shape = node.namespaceURI === SVG;
    if (value === null) node.removeAttribute(name);
    else if (!safe(value) || !(TRAITS.test(name) || (shape && SVG_TRAITS.test(name)))) return;
    else if (name === 'style') restyle(node, value);
    else node.setAttribute(name, name === 'class' && node === doc.documentElement ? `${value} mirrored` : value);
  }

  /** Поменять стиль. Узел, который сдвинулся второй раз подряд, едет: ведём его плавно, а не прыжками от куска к куску. */
  function restyle(node, value) {
    const { transform: was } = node.style, time = performance.now();
    node.style.cssText = value;
    const { transform: now } = node.style;
    if (was === now || !node.isConnected) return;
    const often = time - (moved.get(node) || 0) < brisk();
    moved.set(node, time);
    if (often && was && now && !calm) node.animate([{ transform: was }, { transform: now }], glide());
  }

  /** Сколько мс вести движение, чтобы оно не застывало до следующего куска… */
  const glide = () => Math.max(STEP, Math.min(SLOW, pace * 0.9));
  /** …и какие перемены считать движением. */
  const brisk = () => Math.max(FLUENT, pace * 1.6);
  /** Пришёл ещё кусок. Перерывы, когда на экране ничего не менялось, не в счёт. */
  function meet() {
    const now = performance.now(), gap = now - came;
    came = now;
    if (gap < 2 * SLOW) pace = (pace * 2 + gap) / 3;
  }

  /** Узел по описанию из mirror.js, а по номеру — тот, что уже есть. Незнакомый остаётся пустым местом: номера не должны сбиться. */
  function build(one) {
    if (typeof one === 'number') return one === stone ? doc.getElementById('dice') : nodes.get(one);
    if (nodes.size > CROWD) throw new Error('узлов слишком много');
    let node = null;
    if (Array.isArray(one)) {
      node = doc.createTextNode(String(one[1]));
      nodes.set(one[0], node);
      return node;
    }
    if (one.dice) {
      node = doc.getElementById('dice') || doc.createElement('canvas'); // картинку собираем заново, а кисть остаётся прежняя
      node.id = 'dice';
      stone = one.i;
    } else {
      node = one.s ? SHAPES.includes(one.n) && doc.createElementNS(SVG, one.n) : TAGS.includes(one.n) && doc.createElement(one.n);
      if (!node) node = doc.createElement('i');
      else {
        Object.keys(one.a || {}).forEach((name) => set(node, name, String(one.a[name])));
        if (one.c) one.c.forEach((child) => node.append(build(child)));
        if (one.n === 'canvas') {
          const { width: w, height: h } = node;
          if (one.pic) paint(node, { w, h, pic: one.pic, pen: one.pen });
          else hold(node, one.pen);
        }
      }
    }
    nodes.set(one.i, node);
    return node;
  }

  /** Пусть внутри node будут ровно эти узлы и в этом порядке. */
  function lay(node, list) {
    const want = list.map(build).filter(Boolean);
    want.forEach((one, i) => node.childNodes[i] !== one && node.insertBefore(one, node.childNodes[i] || null));
    while (node.childNodes.length > want.length) node.lastChild.remove();
  }

  // ---------- Плоские холсты ----------

  /** Фигуры и рисунки живут в обычной памяти, см. steady(). Большой карте там тесно: она в видеокарте, как и на основном телевизоре. */
  const penOf = (canvas) => (canvas.width * canvas.height < 1e6 ? steady(canvas) : canvas.getContext('2d'));

  /** Настроить перо, как на основном телевизоре. */
  function hold(canvas, set) {
    if (!set) return;
    const pen = penOf(canvas), [place, state] = set;
    pen.setTransform(...place.map(Number));
    PEN.state.forEach((name, i) => ['string', 'number'].includes(typeof state[i]) && (pen[name] = state[i]));
  }

  /** Повторить движения пера. */
  function trace(canvas, list) {
    const pen = penOf(canvas);
    list.forEach(([name, ...args]) => {
      if (name === '=') {
        if (PEN.state.includes(args[0]) && ['string', 'number'].includes(typeof args[1])) pen[args[0]] = args[1];
      } else if (PEN.moves.includes(name)) pen[name](...args);
    });
  }

  /** Холст сняли целиком. Прежний рисунок не трогаем, пока новый не будет готов: иначе он мигнёт. */
  function paint(canvas, { w, h, pic, pen }) {
    if (!(w > 0 && h > 0 && w <= WIDE && h <= WIDE)) throw new Error('холст слишком большой');
    waiting.set(canvas, { w, h, pic, pen, since: Date.now(), later: [], loading: false });
    develop();
  }

  /** Большой холст сжимается долго, поэтому сначала приходит его маленькая копия: пусть пока видно хотя бы её. */
  function sketch(id, url) {
    waiting.forEach(({ w, h, pic }, canvas) => {
      if (pic !== id) return;
      const image = new Image();
      image.onload = () => {
        if (!waiting.has(canvas) || waiting.get(canvas).pic !== id) return; // настоящий снимок пришёл раньше
        Object.assign(canvas, { width: w, height: h });
        penOf(canvas).drawImage(image, 0, 0, w, h);
      };
      image.src = url;
    });
  }

  /** Поставить на место снимки, которые уже пришли. */
  function develop() {
    waiting.forEach((one, canvas) => {
      const url = shots.get(one.pic);
      if (!url || one.loading) return;
      one.loading = true;
      const image = new Image(), end = () => {
        if (waiting.get(canvas) !== one) return; // пока снимок открывался, пришёл новый
        waiting.delete(canvas);
        const pen = penOf(canvas);
        if (canvas.width !== one.w) canvas.width = one.w;
        if (canvas.height !== one.h) canvas.height = one.h;
        pen.setTransform(1, 0, 0, 1, 0, 0);
        pen.globalAlpha = 1;
        pen.globalCompositeOperation = 'source-over';
        pen.clearRect(0, 0, one.w, one.h);
        if (image.naturalWidth) pen.drawImage(image, 0, 0);
        hold(canvas, one.pen);
        one.later.forEach((list) => trace(canvas, list));
        if (url.length >= BIG) forget(one.pic); // такие не повторяются
      };
      image.onload = image.onerror = end;
      image.src = url;
    });
  }

  function forget(pic) {
    hoard -= (shots.get(pic) || '').length;
    shots.delete(pic);
  }

  function picture(id, text) {
    const url = text[0] === '=' ? shots.get(Number(text.slice(1))) || '' : text.replace(/^~/, '');
    if (!/^data:image\/(webp|png);base64,[\w+/=]+$/.test(url)) return;
    if (text[0] === '~') {
      sketch(id, url);
      return;
    }
    shots.set(id, url);
    hoard += url.length;
    for (const [old] of shots) {
      if (hoard < HOARD) break;
      forget(old);
    }
    develop();
  }

  // ---------- Кубики ----------

  let film = null; // { from, to, start, now } — между какими двумя положениями сейчас едем и что показали последним
  let next = null; // что сказано о кубиках и камере в этом куске
  let frame = 0;

  /** Среднее между двумя положениями одного и того же: числа — по прямой, повороты — по дуге, остальное — из нового. */
  function mix(a, b, k) {
    if (typeof a === 'number' && typeof b === 'number') return a + (b - a) * k;
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return b;
    if (b.length !== undefined) return Array.from(b, (one, i) => mix(a[i], one, k));
    const out = {}, turns = a.q && b.q;
    Object.keys(b).forEach((key) => turns && (key === 'q' || key === 'rot') || (out[key] = mix(a[key], b[key], k)));
    if (turns) out.rot = matrix((out.q = blend(a.q, b.q, k)));
    return out;
  }

  /** Вещи на столе: к матрице поворота, которую ждёт видеокарта, прибавляем кватернион. */
  const things = (list) => (Array.isArray(list) ? list.slice(0, 300) : []).map((one) => (one && one.rot ? Object.assign({}, one, { rot: new Float32Array(one.rot), q: turnOf(one.rot) }) : one));

  /** Кусок прочитан: едем от того, что видно сейчас, к тому, что в нём. Число вещей другое или перемены редкие — просто показываем. */
  function play() {
    const now = performance.now(), was = film && (film.now || film.to), to = Object.assign({}, was, next);
    const fluent = was && !calm && now - film.start < brisk() && ['dice', 'pawns'].every((name) => was[name].length === to[name].length);
    film = { from: fluent ? was : to, to, start: now, now: null };
    next = null;
    if (!frame) roll();
  }
  function roll() {
    const { from, to, start } = film, k = from === to ? 1 : Math.min(1, (performance.now() - start) / glide());
    film.now = k === 1 ? to : { dice: mix(from.dice, to.dice, k), pawns: mix(from.pawns, to.pawns, k), aim: mix(from.aim, to.aim, k), waves: to.waves, marks: to.marks };
    try {
      if (film.now.aim) view.aim(film.now.aim);
      view.draw(film.now);
    } catch (error) {
      console.warn('Кубики не нарисовались:', error);
    }
    frame = k < 1 ? requestAnimationFrame(roll) : 0;
  }

  /** Своя кисть для холста в окошке: цвета те же, что в стилях. Не взялась — остальная картинка обойдётся и без кубиков. */
  function brush() {
    const css = getComputedStyle(doc.documentElement), color = (name) => css.getPropertyValue(`--${name}`).trim();
    const palette = { table: color('table'), shade: color('shade'), wave: color('wave'), body: color('die'), pip: color('pip'), one: color('one') };
    HUES.concat('olive', 'citron').forEach((name) => (palette[name] = color(name)));
    view = safely(() => createRenderer(doc.getElementById('dice'), palette, { tv })) || { resize() {}, aim() {}, draw() {} };
  }

  // ---------- Что пришло ----------

  /** Экран основного телевизора другой формы — по краям останутся поля. */
  function fit() {
    const { w, h } = size, k = Math.min(innerWidth / w, innerHeight / h);
    zoom = { k, x: (innerWidth - w * k) / 2, y: (innerHeight - h * k) / 2 };
    Object.assign(box.style, { width: `${w}px`, height: `${h}px`, transform: k === 1 && !zoom.x && !zoom.y ? '' : `translate(${zoom.x}px, ${zoom.y}px) scale(${k})` });
  }

  function resize({ width, height, bleed }) {
    size = { w: Math.min(Math.max(Number(width) || 1920, 100), WIDE), h: Math.min(Math.max(Number(height) || 1080, 100), WIDE) };
    fit();
    view.resize({ width: size.w, height: size.h, bleed: Math.min(Number(bleed) || 0, 200) });
  }

  const spot = ({ x = 0, y = 0 }) => ({ x: x * zoom.k + zoom.x, y: y * zoom.k + zoom.y });

  /** Анимация: только безобидные свойства. at — сколько она уже идёт. */
  function move(id, run, frames, how, at) {
    const node = nodes.get(id);
    if (!node || !node.animate) return;
    const good = (frame) => Object.keys(frame).filter((name) => MOTION.test(name) && (typeof frame[name] !== 'string' || safe(frame[name]))).reduce((out, name) => Object.assign(out, { [name]: frame[name] }), {});
    const { delay = 0, duration = 0, easing = 'linear', fill = 'none', direction = 'normal' } = how, times = how.iterations === null ? Infinity : how.iterations || 1;
    const one = node.animate((Array.isArray(frames) ? frames.slice(0, 200) : []).map(good), { delay, duration: Number(duration) || 0, easing, fill, direction, iterations: times });
    if (at) one.currentTime = at;
    if (!run) return;
    runs.set(run, one);
    if (fill === 'none' || fill === 'backwards') one.onfinish = () => runs.delete(run);
  }

  const DO = {
    k: (id, list) => nodes.get(id) && lay(nodes.get(id), list),
    t: (id, text) => nodes.get(id) && (nodes.get(id).data = String(text)),
    a(id, name, value) {
      const node = id === 'html' ? doc.documentElement : id === 'body' ? doc.body : nodes.get(id);
      if (node && node.nodeType === 1 && (typeof id === 'number' || ['class', 'style', 'lang'].includes(name))) set(node, name, value);
    },
    c: (id, w, h, pic, pen) => nodes.get(id) && paint(nodes.get(id), { w, h, pic, pen }),
    p(id, list) {
      const canvas = nodes.get(id), late = canvas && waiting.get(canvas);
      if (late) late.later.push(list);
      else if (canvas) trace(canvas, list);
    },
    m: move,
    x(run) {
      if (runs.has(run)) runs.get(run).cancel();
      runs.delete(run);
    },
    f(name, ...args) {
      if (!Object.prototype.hasOwnProperty.call(PARTY, name)) return;
      if (name === 'pop') fx.pop(spot({ x: args[0] }).x, spot({ y: args[1] }).y, args[2] ? Object.assign({}, args[2], { count: Math.min(args[2].count || 26, 80), life: Math.min(args[2].life || 1.7, 5) }) : undefined);
      else if (name === 'rain') fx.rain(Math.min(args[0], 20), Math.min(args[1] || 56, 120));
      else if (name === 'rocket') fx.rocket(spot(args[0]), spot(args[1]));
      else if (name === 'ash') fx.ash({ left: spot({ x: args[0].left }).x, right: spot({ x: args[0].right }).x, top: spot({ y: args[0].top }).y, bottom: spot({ y: args[0].bottom }).y });
      else fx.clear();
    },
    resize,
    aim: (aim) => (next = Object.assign({}, next, { aim })),
    tell: onTell,
    draw: ({ dice, pawns, waves, marks }) => (next = Object.assign({}, next, { dice: things(dice), pawns: things(pawns), waves: waves || [], marks: marks || [] })),
  };
  const TRIFLES = ['m', 'x', 'p', 'f', 'tell']; // не вышло — картинка от этого не собьётся

  /** Картинка целиком: собираем страницу заново. */
  function whole({ w, h, lang, html, css, body, i, c, view: now, runs: going, tell }) {
    if (tell) safely(() => onTell(tell)); // сначала это: вдруг картинка от новой версии игры, и страницу пора обновить
    nodes.clear();
    runs.clear();
    waiting.clear();
    film = null;
    set(doc.documentElement, 'lang', String(lang));
    set(doc.documentElement, 'class', String(html));
    set(doc.documentElement, 'style', String(css));
    set(doc.body, 'class', String(body));
    nodes.set(i, doc.body);
    lay(doc.body, c);
    if (!view) brush();
    resize(now.resize || { width: w, height: h, bleed: 0 });
    DO.draw(now.draw || {});
    if (now.aim) DO.aim(now.aim);
    going.forEach((one) => move(...one));
  }

  /** Записка собрана целиком. */
  function apply(kind, n, text) {
    if (closed) return;
    try {
      if (kind === 'f') {
        whole(JSON.parse(text));
        synced = true;
      } else if (!synced) return; // без целой картинки перемены ни к чему
      else if (n !== shown + 1) throw new Error('кусок пропал по дороге');
      else {
        meet();
        JSON.parse(text).forEach(([what, ...rest]) => (TRIFLES.includes(what) ? safely(() => DO[what](...rest)) : DO[what](...rest)));
      }
      if (next) play();
      shown = n;
      // Узлы, которых на странице больше нет, забываем: вернутся — их опишут заново.
      if (++pieces % 100) return;
      nodes.forEach((node, id) => node.isConnected || nodes.delete(id));
      waiting.forEach((one, canvas) => canvas.isConnected || waiting.delete(canvas));
    } catch (error) {
      lost(error);
    }
  }

  box.addEventListener('load', () => {
    doc = box.contentDocument;
    const list = todo;
    todo = [];
    list.forEach((one) => apply(...one));
  });
  place.insertBefore(box, place.firstChild); // остальное, что есть у этого экрана, — поверх картинки
  fit();
  window.addEventListener('resize', fit);

  return {
    /** Пришла записка основного телевизора. Что в ней бывает, написано в mirror.js. */
    take(text) {
      const [head, kind, id, i, of] = text.match(/^([nfp]):(\d+):(\d+):(\d+)\n/) || [];
      if (!head) return;
      const part = text.slice(head.length), key = `${kind}:${id}`;
      heard = Date.now();
      if (kind === 'p') {
        shot = heard;
        const parts = albums.get(id) || [];
        if (Number(of) > 500 || (!parts.length && albums.size > 60)) return;
        parts[Number(i)] = part;
        albums.set(id, parts);
        if (parts.filter(Boolean).length < Number(of)) return;
        albums.delete(id);
        picture(Number(id), parts.join(''));
        return;
      }
      if (i === '0') half = { key, parts: [] };
      if (!half || half.key !== key || half.parts.length !== Number(i)) return; // начало пропустили: дождёмся следующей
      half.parts.push(part);
      if (half.parts.reduce((sum, one) => sum + one.length, 0) > LONG) half = null;
      if (!half || half.parts.length < Number(of)) return;
      const whole = half.parts.join('');
      half = null;
      if (doc) apply(kind, Number(id), whole);
      else todo.push([kind, Number(id), whole]);
    },
    /** До какого куска мы всё показали; 0 — картинки ещё нет, она сбилась или снимок холста к нам так и не дошёл. */
    get shown() {
      const now = Date.now(), late = LATE[now - shot < STILL ? 1 : 0];
      return synced && !Array.from(waiting.values()).some(({ since }) => now - since > late) ? shown : 0;
    },
    /** Есть ли на экране хоть какая-то картинка, пусть уже и не самая свежая. */
    get ready() {
      return Boolean(view);
    },
    /** Идёт ли сейчас картинка: просить её снова пока рано. */
    get busy() {
      return Date.now() - heard < STILL;
    },
    close() {
      closed = true;
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', fit);
      fx.clear();
      box.remove();
    },
  };
}
