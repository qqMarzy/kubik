// Ещё телевизоры: основной записывает, что изменилось у него на экране, а остальные повторяют, см. screen.js.
//
// Игры об этом не знают. Рисуют они пятью способами, и каждый слышно в одном месте: о переменах на странице рассказывает
// браузер, а анимации, плоские холсты, кубики и праздник идут через одни и те же функции — на время записи мы встаём между
// ними и играми. Экранов нет — не записываем и не шлём ничего, и все функции обычные.
//
// Перемены копятся и раз в BEAT уходят одним куском. Снимки с холстов тяжёлые, поэтому идут отдельно и не спеша: пока они в
// пути, всё остальное экран уже показывает.

import { fx } from '../fx.js';

const BEAT = 66, REST = 200; // мс между кусками: обычно и самое большее
const SHARE = 12; // запись занимает не больше двенадцатой части времени: слабому телевизору играть важнее, чем показывать
const FRAME = 16; // мс на кадр: не уложились в них вместе с записью — кадр из-за нас пропал…
const EASE = 2000; // …и столько мс собираем куски реже всего: больше пяти кадров в секунду телевизор так не потеряет
const SOON = 400; // столько ждём, не понадобится ли картинка целиком кому-то ещё: готовим одну на всех
const PART = 32 * 1024; // знаков в одной записке
const AREA = 6e5; // точек с холстов снимаем за один раз: телевизор в это время ещё и играет
const LARGE = 1.5e6; // холст больше этого сжимается секунду и дольше: сначала шлём маленькую копию
const PUMP = 12; // мс между снимками: следующий уходит, только когда ушёл предыдущий
const MANY = 4000; // движений пера за один кусок: дальше быстрее прислать весь холст
export const BIG = 48 * 1024; // снимок длиннее этого не запоминаем: такие не повторяются
const KEEP = 200; // столько снимков помним

export const ALIEN = 'script, style, link, dialog, video, iframe, .fx, .lamp, .join, .second, main.screen:not(#tv)'; // этого на другом экране быть не должно

/** Что умеет перо плоского холста. Остального в играх нет, а появится — пришлём весь холст. */
export const PEN = {
  state: ['strokeStyle', 'fillStyle', 'lineWidth', 'lineCap', 'lineJoin', 'globalAlpha', 'font', 'textAlign', 'textBaseline', 'globalCompositeOperation', 'shadowColor', 'shadowBlur', 'shadowOffsetX', 'shadowOffsetY', 'lineDashOffset'],
  moves: ['beginPath', 'closePath', 'moveTo', 'lineTo', 'arc', 'arcTo', 'ellipse', 'rect', 'quadraticCurveTo', 'bezierCurveTo', 'fill', 'stroke', 'fillRect', 'strokeRect', 'clearRect', 'fillText', 'strokeText', 'save', 'restore', 'clip', 'translate', 'scale', 'rotate', 'transform', 'setTransform', 'setLineDash'],
  others: ['drawImage', 'putImageData', 'roundRect'], // после них снимаем холст заново
};

let view = null;

/** Холст с кубиками, за которым можно следить: он помнит, что на нём сейчас, и рассказывает об этом в heard, если там кто-то есть. */
export function watched(renderer) {
  view = renderer;
  view.now = {};
  view.heard = null;
  ['resize', 'aim', 'draw'].forEach((name) => {
    const real = view[name];
    view[name] = (what) => {
      view.now[name] = what;
      if (view.heard) view.heard(name, what);
      real(what);
    };
  });
  return view;
}

const round = (value) => {
  if (typeof value === 'number') return Math.round(value * 1000) / 1000;
  if (!value || typeof value !== 'object') return value;
  if (value.length !== undefined) return Array.from(value, round);
  const out = {};
  Object.keys(value).forEach((key) => (out[key] = round(value[key])));
  return out;
};

/** send(текст, кому, терпит ли) — отправить экранам; вернёт false, если сейчас нельзя: тогда попробуем позже. */
export function createMirror({ send }) {
  const ids = new WeakMap(); // узел страницы → его номер
  let art = new WeakMap(); // холст → { pic: номер снимка, url, small: маленькая копия, clean: не рисовали ли с тех пор }
  const same = new Map(); // снимок → его номер: одинаковые шлём один раз
  let known = new WeakSet(); // узлы, о которых экраны уже знают
  let last = 0; // номер последнего узла…
  let pics = Date.now(); // …снимка: страницу могут открыть заново, а номера не должны повториться…
  let runs = 0; // …и анимации
  let n = 1; // номер куска; у экрана 0 значит, что картинки ещё нет
  let screens = []; // кому показываем
  let fresh = new Set(); // кому из них нужна картинка целиком
  let since = 0; // когда она понадобилась
  let queue = []; // готовые записки: [текст, кому]
  let heavy = []; // и снимки: они ждут, пока уйдут остальные
  let timer = 0;
  let gently = 0; // до какого времени собираем куски реже, см. EASE
  let pumping = 0;
  let undo = null; // как вернуть обычные функции; null — запись не идёт
  let dice = null; // холст с кубиками
  let extra = null; // что ещё рассказать экранам, см. tell()

  // Что изменилось с прошлого куска.
  let kids, texts, attrs, pens, moves, stops, party, seen;
  const blank = new Set(); // холсты, которые пора снять
  function clean() {
    [kids, texts, attrs, pens] = [new Set(), new Set(), new Map(), new Map()];
    [moves, stops, party, seen] = [[], [], [], {}];
  }

  // ---------- Страница ----------

  const alien = (node) => (node.nodeType !== 1 && node.nodeType !== 3) || (node.nodeType === 1 && node.matches(ALIEN));
  function idOf(node) {
    if (!ids.has(node)) ids.set(node, ++last);
    return ids.get(node);
  }
  function forget(node) {
    known.delete(node);
    node.childNodes.forEach(forget);
  }

  /** Узел со всем, что внутри. pic — номер снимка, если это холст; 0 — снимок придёт позже. */
  function tell(node, wanted) {
    const i = idOf(node);
    known.add(node);
    if (node.nodeType === 3) return [i, node.data];
    if (node.id === 'dice') return { i, dice: 1 };
    const one = { i, n: node.localName, a: {} };
    if (node.namespaceURI !== document.documentElement.namespaceURI) one.s = 1;
    Array.from(node.attributes).forEach(({ name, value }) => (one.a[name] = value));
    if (node.localName === 'canvas') {
      const now = art.get(node);
      if (now && now.clean && now.width === node.width && now.height === node.height) {
        one.pic = now.pic;
        if (wanted) wanted.add(now);
      } else blank.add(node);
      one.pen = hold(node);
    } else {
      const inside = Array.from(node.childNodes).filter((child) => !alien(child)).map((child) => tell(child, wanted));
      if (inside.length) one.c = inside;
    }
    return one;
  }

  const eye = new MutationObserver((list) => notice(list));
  function notice(list) {
    list.forEach((news) => {
      const { type, target } = news; // остальное спрашиваем, только когда нужно: записей тысячи в секунду
      if (type === 'childList') {
        kids.add(target);
        // Узел, который со страницы убрали, могли поменять, пока мы его не видели. Вернётся — расскажем о нём заново.
        news.removedNodes.forEach((node) => node.isConnected || forget(node));
      } else if (type === 'characterData') texts.add(target);
      else if (attrs.has(target)) attrs.get(target).add(news.attributeName);
      else attrs.set(target, new Set([news.attributeName]));
    });
  }

  // ---------- Плоские холсты ----------

  /** Как настроено перо: положение и краски. Градиент не описать, но он нужен лишь на миг, пока рисуют. */
  function hold(canvas) {
    const pen = canvas.getContext('2d');
    if (!pen) return null;
    const { a, b, c, d, e, f } = pen.getTransform ? pen.getTransform() : { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
    return [[a, b, c, d, e, f], PEN.state.map((name) => (typeof pen[name] === 'object' ? null : pen[name]))];
  }

  /** Следим ли за пером этого холста. Спрашивают об этом тысячи раз в секунду: без видеокарты и кубики рисует перо. */
  function heeds(canvas) {
    if (canvas === dice) return false; // что на нём, рассказывает view
    if (art.has(canvas)) art.get(canvas).clean = false; // и на холсте, которого сейчас нет на странице, тоже
    return known.has(canvas) && !blank.has(canvas);
  }

  /** Перо двинулось. move — что оно сделало; null — этого не описать. */
  function draw(canvas, move) {
    const list = pens.get(canvas) || [];
    if (!list.length) pens.set(canvas, list);
    if (move && list.length < MANY) list.push(move);
    else {
      blank.add(canvas);
      pens.delete(canvas);
    }
  }

  /** Перо стирает холст целиком? */
  function wipes(pen, [x, y, w, h]) {
    const { width, height } = pen.canvas, m = pen.getTransform && pen.getTransform();
    return Boolean(m) && !m.b && !m.c && x * m.a + m.e <= 1 && y * m.d + m.f <= 1 && (x + w) * m.a + m.e >= width - 1 && (y + h) * m.d + m.f >= height - 1;
  }

  /** Всё, что перо нарисовало в этом куске раньше, сейчас сотрут: вместо этого — только то, как оно настроено. */
  function wipe(pen) {
    const list = pens.get(pen.canvas) || [], calls = (name) => list.filter((move) => move[0] === name).length;
    if (list.length < 40 || calls('save') !== calls('restore')) return;
    const [place, state] = hold(pen.canvas);
    if (state.includes(null)) return;
    pens.set(pen.canvas, [['setTransform'].concat(place), ['setLineDash', pen.getLineDash()]].concat(state.map((value, k) => ['=', PEN.state[k], value])));
  }

  /** Снять холсты, которые ждут, но не больше чем на AREA точек разом. */
  function shoot(ops) {
    let area = 0;
    for (const canvas of blank) {
      const { width, height } = canvas;
      if (area && area + width * height > AREA) return;
      blank.delete(canvas);
      pens.delete(canvas);
      if (!canvas.isConnected || !known.has(canvas) || !width || !height) continue;
      area += width * height;
      const shot = { pic: ++pics, url: '', clean: true, width, height };
      art.set(canvas, shot);
      ops.push(['c', idOf(canvas), width, height, shot.pic, hold(canvas)]);
      develop(canvas, shot);
    }
  }

  /** Снимок сжимает сам браузер, в стороне от игры. Готов — ставим в очередь. */
  function develop(canvas, shot) {
    const { width, height } = canvas, area = width * height;
    if (area > LARGE) {
      const small = document.createElement('canvas'), k = 0.25;
      small.width = Math.ceil(width * k);
      small.height = Math.ceil(height * k);
      small.getContext('2d').drawImage(canvas, 0, 0, small.width, small.height);
      press(small, 0.8, (url) => {
        shot.small = `~${url}`;
        if (art.get(canvas) === shot && !shot.url) split(`p:${shot.pic}`, shot.small, screens, heavy);
      });
    }
    press(canvas, area > 1e5 ? 0.92 : 1, (url) => {
      shot.url = url;
      const twin = same.get(url);
      if (!twin && url.length < BIG && same.size < KEEP) same.set(url, shot.pic);
      mail(shot, screens, twin);
    });
  }
  const mail = ({ pic, url }, to, twin) => to.length && url && split(`p:${pic}`, twin ? `=${twin}` : url, to, heavy);

  function press(canvas, quality, done) {
    const mine = undo;
    canvas.toBlob((blob) => {
      if (!blob || undo !== mine) return; // пока сжимали, запись закончилась
      const reader = new FileReader();
      reader.onload = () => undo === mine && done(reader.result);
      reader.readAsDataURL(blob);
    }, 'image/webp', quality);
  }

  // ---------- Кусок ----------

  /** Всё, что изменилось: список [что, где, …]. Порядок важен: сначала узлы, потом то, что с ними стало. */
  function collect() {
    notice(eye.takeRecords());
    const ops = [], html = document.documentElement, { body } = document, born = new Set();
    kids.forEach((node) => {
      if (!node.isConnected || (!known.has(node) && node !== body)) return;
      ops.push(['k', idOf(node), Array.from(node.childNodes).filter((child) => !alien(child)).map((child) => {
        if (known.has(child)) return idOf(child);
        born.add(child);
        return tell(child);
      })]);
    });
    // Того, кто появился только что, описали уже таким, какой он есть.
    const old = (node) => {
      if (!known.has(node) || !node.isConnected) return false;
      for (let up = node; up; up = up.parentNode) if (born.has(up)) return false;
      return true;
    };
    texts.forEach((node) => old(node) && ops.push(['t', idOf(node), node.data]));
    attrs.forEach((names, node) => {
      const top = node === html ? 'html' : node === body ? 'body' : '';
      if (!top && !old(node)) return;
      names.forEach((name) => {
        if (node.localName === 'canvas' && (name === 'width' || name === 'height')) node.id === 'dice' || blank.add(node);
        else ops.push(['a', top || idOf(node), name, node.getAttribute(name)]);
      });
    });
    shoot(ops);
    pens.forEach((list, canvas) => old(canvas) && !blank.has(canvas) && ops.push(['p', idOf(canvas), list]));
    moves.forEach(([node, frames, how, run]) => known.has(node) && node.isConnected && ops.push(['m', idOf(node), run, frames, how, 0]));
    stops.forEach((run) => ops.push(['x', run]));
    party.forEach((one) => ops.push(['f'].concat(one)));
    Object.keys(seen).forEach((name) => ops.push([name, name === 'draw' ? round(seen.draw) : seen[name]]));
    clean();
    return ops;
  }

  /** Весь экран, каким он стал после этого куска: тому, кто только что подключился. */
  function whole() {
    const html = document.documentElement, { body } = document, wanted = new Set();
    known = new WeakSet();
    const page = {
      w: innerWidth, h: innerHeight, lang: html.lang, html: html.className, css: html.getAttribute('style') || '', body: body.className, i: idOf(body),
      c: Array.from(body.childNodes).filter((node) => !alien(node)).map((node) => tell(node, wanted)),
      view: round(view.now), runs: running(), tell: extra,
    };
    return { page, wanted };
  }

  /** Анимации, которые уже идут: их запустили до нас. Те, что описаны в css, экран начнёт сам. */
  function running() {
    if (!document.getAnimations) return [];
    return document.getAnimations().filter(({ constructor: { name }, effect }) => name === 'Animation' && effect && effect.target && known.has(effect.target)).map((one) => {
      const frames = one.effect.getKeyframes().map((frame) => {
        const own = Object.assign({}, frame);
        delete own.computedOffset;
        return own;
      });
      return [idOf(one.effect.target), 0, frames, one.effect.getTiming(), one.currentTime || 0];
    });
  }

  // ---------- Отправка ----------

  /** Разрезать на записки. Пару половинок одного знака, вроде смайлика в имени, не разлучаем. */
  function split(head, text, to, into) {
    const parts = [];
    for (let at = 0; at < text.length;) {
      let end = Math.min(at + PART, text.length);
      if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1])) end--;
      parts.push(text.slice(at, end));
      at = end;
    }
    parts.forEach((part, i) => into.push([`${head}:${i}:${parts.length}\n${part}`, to]));
    if (into === heavy && !pumping) pumping = setTimeout(pump, PUMP);
  }

  /** Снимки идут между кусками, по одному: пусть чужой ход их обгонит. */
  function pump() {
    pumping = 0;
    if (!undo || !heavy.length) return;
    if (!queue.length && send(heavy[0][0], heavy[0][1], true)) heavy.shift();
    if (heavy.length) pumping = setTimeout(pump, PUMP);
  }

  /** Отправить перемены. Вернёт, всё ли ушло. */
  function flush() {
    while (queue.length && send(...queue[0])) queue.shift();
    return !queue.length;
  }

  /** frame — когда начался кадр, после которого мы собираем кусок. */
  function tick(frame) {
    if (!undo) return;
    const began = performance.now();
    if (flush()) {
      const ops = collect(), ready = screens.filter((id) => !fresh.has(id));
      if (ops.length) {
        n++;
        if (ready.length) split(`n:${n}`, JSON.stringify(ops), ready, queue);
      }
      if (fresh.size && Date.now() - since >= SOON) {
        const to = screens.filter((id) => fresh.has(id)), { page, wanted } = whole();
        split(`f:${n}`, JSON.stringify(page), to, queue);
        wanted.forEach(({ pic, small }) => small && split(`p:${pic}`, small, to, heavy));
        wanted.forEach((shot) => mail(shot, to)); // снимок, который ещё сжимают, уйдёт всем, когда будет готов
        same.clear(); // новенький прежних снимков не видел
        fresh = new Set();
      }
      flush();
    }
    const now = performance.now();
    if (now - frame > FRAME) gently = now + EASE;
    timer = setTimeout(beat, now < gently ? REST : Math.min(REST, Math.max(BEAT, (now - began) * SHARE)));
  }
  /** Кусок собираем сразу после кадра: до следующего телевизору как раз хватит времени. */
  const beat = () => requestAnimationFrame((frame) => setTimeout(tick, 0, frame));

  // ---------- Включить и выключить ----------

  function start() {
    clean();
    dice = document.getElementById('dice');
    eye.observe(document.body, { childList: true, attributes: true, characterData: true, subtree: true });
    eye.observe(document.documentElement, { attributes: true });
    const back = [];

    const { animate } = Element.prototype;
    Element.prototype.animate = function (frames, how) {
      const run = animate.call(this, frames, how), id = ++runs, { cancel } = run;
      moves.push([this, frames, typeof how === 'number' ? { duration: how } : how || {}, id]);
      run.cancel = () => {
        stops.push(id);
        cancel.call(run);
      };
      return run;
    };
    back.push(() => (Element.prototype.animate = animate));

    const pen = CanvasRenderingContext2D.prototype, short = (value) => (typeof value === 'number' ? Math.round(value * 100) / 100 : value);
    PEN.moves.concat(PEN.others).forEach((name) => {
      const real = pen[name];
      if (!real) return;
      const plain = PEN.moves.includes(name);
      pen[name] = function (...args) {
        if (name === 'clearRect' && heeds(this.canvas) && wipes(this, args)) wipe(this);
        if (heeds(this.canvas)) draw(this.canvas, plain && args.every((one) => typeof one !== 'object' || Array.isArray(one)) ? [name].concat(args.map(short)) : null);
        return real.apply(this, args);
      };
      back.push(() => (pen[name] = real));
    });
    PEN.state.forEach((name) => {
      const real = Object.getOwnPropertyDescriptor(pen, name);
      Object.defineProperty(pen, name, Object.assign({}, real, {
        set(value) {
          if (heeds(this.canvas)) draw(this.canvas, typeof value === 'object' ? null : ['=', name, short(value)]);
          real.set.call(this, value);
        },
      }));
      back.push(() => Object.defineProperty(pen, name, real));
    });

    const plain = Object.assign({}, fx);
    Object.keys(plain).forEach((name) => {
      fx[name] = (...args) => {
        party.push([name].concat(args.map((one) => (one && one.toJSON ? { left: one.left, right: one.right, top: one.top, bottom: one.bottom } : typeof one === 'function' ? null : one))));
        return plain[name](...args);
      };
    });
    back.push(() => Object.assign(fx, plain));

    view.heard = (name, what) => {
      // Камеру и размер запоминаем сразу, а кубики — какими их увидим, собирая кусок: двигаются они каждый кадр.
      seen[name] = name === 'draw' ? what : round(what);
    };
    back.push(() => (view.heard = null));

    undo = () => back.forEach((fn) => fn());
    timer = setTimeout(beat, BEAT);
  }

  function stop() {
    if (!undo) return;
    undo();
    undo = null;
    clearTimeout(timer);
    clearTimeout(pumping);
    pumping = 0;
    eye.disconnect();
    clean();
    blank.clear();
    same.clear();
    known = new WeakSet();
    art = new WeakMap(); // пока не записываем, на холстах рисуют без нас
    [queue, heavy] = [[], []];
  }

  /** Этому экрану — картинку целиком: он только что пришёл или сбился. */
  function full(id) {
    if (!screens.includes(id)) return;
    if (!fresh.size) since = Date.now();
    fresh.add(id);
    // То, что ему ещё не ушло, уже ни к чему. Кусок, который ушёл наполовину, он тоже выбросит.
    [queue, heavy] = [queue, heavy].map((list) => list.map(([text, to]) => [text, to.filter((one) => one !== id)]).filter(([, to]) => to.length));
  }

  /** Кому показывать: номера экранов, которые сейчас на связи. Пустой список — запись окончена. */
  function show(list) {
    const came = list.filter((id) => !screens.includes(id));
    screens = list.slice();
    if (!screens.length) {
      stop();
      fresh = new Set();
      return;
    }
    if (!undo) start();
    fresh.forEach((id) => screens.includes(id) || fresh.delete(id));
    came.forEach(full);
  }

  return {
    show,
    full,
    /** Рассказать экранам что-то кроме картинки: уйдёт вместе со следующим куском, а новеньким — с целой картинкой. */
    tell(what) {
      extra = what;
      if (undo) seen.tell = what;
    },
    /** Сколько кусков уже отправили: по этому номеру видно, не отстал ли экран. */
    get sent() {
      return n;
    },
    close: () => show([]),
  };
}
