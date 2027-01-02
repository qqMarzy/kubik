// Проверка картинки для других телевизоров: node tools/check-screens.mjs [сколько случайных страниц] [номер первой]
//
// Настоящие mirror.js и screen.js работают здесь на понарошечной странице (page.mjs): она меняется как попало, а экраны должны
// показывать то же самое — и когда записки теряются, и когда кто-то подключился посередине. Как это выглядит, видно на стенде
// tools/screens.html. То же самое, но коротко, делает и tools/check.mjs.

import { readFileSync, readdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

import { createClock } from './cloud.mjs';
import { Element, Pen, mount } from './page.mjs';

const fail = (text) => {
  if (!process.exitCode) console.error(`✗ экраны: ${text}`);
  process.exitCode = 1;
};
let seed = 1;
const chance = () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return (seed >>> 8) / 16777216;
};
const random = (n) => Math.floor(chance() * n), one = (list) => list[random(list.length)];

Math.random = chance;
const clock = createClock(), page = mount();
const { ALIEN, PEN, createMirror, watched } = await import('../js/party/mirror.js');
const { SHAPES, TAGS, createScreen } = await import('../js/party/screen.js');
const { fx } = await import('../js/fx.js');
const { bluff } = await import('../js/marathon/games/bluff.js');

const table = { dice: [], pawns: [], waves: [], marks: [] };
const view = watched({ resize() {}, aim() {}, draw() {} });
view.resize({ width: 1280, height: 720, bleed: 24 });
view.draw(table);
Object.assign(fx, { pop() {}, rain() {}, rocket() {}, ash() {} }); // самому празднику нужен настоящий холст
const { animate } = Element.prototype, { lineTo: line } = Pen.prototype, plain = Object.assign({}, fx);

/** Экран: что он показывает и сколько раз просил картинку целиком. */
function hang(id, mirror) {
  const place = page.createElement('div'), one = { id, lost: 0, on: true };
  one.screen = createScreen({ place, onLost() {
    one.lost++;
    setTimeout(() => one.on && mirror().full(id), 300);
  } });
  // Раз в 4 секунды экран говорит, что показал: отстал — картинку ему пришлют заново.
  one.asks = setInterval(() => one.on && one.screen.shown !== mirror().sent && mirror().full(id), 4000);
  const [box] = place.childNodes;
  setTimeout(box.onload, 40); // стили грузятся не сразу
  one.body = box.contentDocument.body;
  return one;
}

/** Чем две страницы отличаются: одна строка или ''. bare — рисунки на холстах не сверяем: они приходят чуть позже. */
function differ(a, b, bare = false, where = 'body') {
  if (a.nodeType === 3 || b.nodeType === 3) return a.data === b.data ? '' : `${where}: «${a.data}», а там «${b.data}»`;
  if (a.localName !== b.localName || a.namespaceURI !== b.namespaceURI) return `${where}: ${a.localName}, а там ${b.localName}`;
  if (a.id === 'dice') return b.id === 'dice' ? '' : `${where}: нет кубиков`; // размер и рисунок у каждого свои
  const traits = (node) => JSON.stringify(node.attributes.map(({ name, value }) => [name, value]).filter(([name, value]) => value && !(bare && node.localName === 'canvas' && /width|height/.test(name))).sort());
  if (traits(a) !== traits(b)) return `${where}: ${traits(a)}, а там ${traits(b)}`;
  const drawn = (node) => JSON.stringify(node.pen ? node.pen.drawn : []);
  if (!bare && a.localName === 'canvas' && drawn(a) !== drawn(b)) return `${where}: на холсте ${drawn(a).slice(0, 200)}, а там ${drawn(b).slice(0, 200)}`;
  const mine = a.childNodes.filter((node) => node.nodeType === 3 || !(node.alien || node.matches(ALIEN)));
  if (mine.length !== b.childNodes.length) return `${where}: внутри ${mine.length}, а там ${b.childNodes.length}`;
  return mine.reduce((found, node, i) => found || differ(node, b.childNodes[i], bare, `${where} ${node.localName || 'текст'}`), '');
}

/** У каждого телевизора праздник свой, а здесь модуль на всех один: пока показывает экран, запись его слышать не должна. */
function alone(run) {
  const heard = Object.assign({}, fx);
  Object.assign(fx, plain);
  run();
  Object.assign(fx, heard);
}

/** Снимок дерева: таким оно было в эту минуту. */
function twin(node) {
  const { nodeType, data, id, localName, namespaceURI, attributes, childNodes } = node;
  return { nodeType, data, id, localName, namespaceURI, attributes, childNodes: childNodes.map(twin), matches: () => false, alien: nodeType === 1 && node.matches(ALIEN) };
}

// ---------- Страница, которая меняется как попало ----------

/** Все узлы, кроме холста с кубиками: он на странице есть всегда, и игры его не трогают. */
const all = () => {
  const list = [], walk = (node) => {
    if (node.id !== 'dice') list.push(node);
    node.childNodes.forEach(walk);
  };
  walk(page.body);
  return list;
};
const words = ['Аня', 'ходит', '120', '🎲', '😀 и ещё', '«5»', '\\n', '<b>', ' '];

function build(depth = 0) {
  const dice = random(9);
  if (dice === 0) return page.createTextNode(one(words));
  if (dice === 1) {
    const canvas = page.createElement('canvas');
    Object.assign(canvas, { width: 10 + random(one([900, 3000])), height: 10 + random(900) });
    canvas.getContext('2d').fillRect(1, 2, 3, random(9));
    return canvas;
  }
  const node = dice === 2 ? page.createElementNS('http://www.w3.org/2000/svg', one(['svg', 'g', 'path'])) : page.createElement(one(['div', 'b', 'p', 'span', 'li', 'section', 'button', 'i']));
  if (chance() < 0.5) node.className = one(['seat', 'tile on', 'laid', 'fx', 'x']);
  if (chance() < 0.4) node.style.cssText = `left: ${random(99)}px; transform: scale(${random(9)})`;
  if (depth < 4) for (let i = random(4); i; i--) node.append(build(depth + 1));
  return node;
}

const STEPS = {
  add: () => {
    const place = one(all().filter((node) => node.nodeType === 1 && node.localName !== 'canvas'));
    place.insertBefore(build(), one(place.childNodes.concat(null)));
  },
  remove: () => all().length > 60 && one(all().slice(1)).remove(),
  move() {
    const node = one(all().slice(1).concat(null)), place = node && one(all().filter((other) => other.nodeType === 1 && other.localName !== 'canvas' && !node.contains(other)));
    if (place) place.insertBefore(node, one(place.childNodes.filter((other) => other !== node).concat(null)));
  },
  away: () => { // убрали, поменяли и вернули
    const node = one(all().slice(1).concat(null));
    if (!node) return;
    const { parentNode: up } = node;
    node.remove();
    if (node.nodeType === 1) node.setAttribute('data-n', random(99));
    if (chance() < 0.5) up.append(node);
    else setTimeout(() => up.append(node), random(300));
  },
  text: () => all().filter(({ nodeType }) => nodeType === 3).slice(0, 5).forEach((node) => (node.data = one(words) + random(99))),
  trait() {
    const node = one(all().filter((other) => other.nodeType === 1 && other.className !== 'fx')), name = one(node === page.body ? ['class'] : ['class', 'style', 'hidden', 'data-stage', 'aria-label']);
    if (chance() < 0.2) node.removeAttribute(name);
    else node.setAttribute(name, name === 'style' ? `top: ${random(99)}px; transform: rotate(${random(360)}deg)` : one(words));
  },
  draw: () => all().filter(({ localName }) => localName === 'canvas').forEach((canvas) => {
    const pen = canvas.getContext('2d');
    if (chance() < 0.1) canvas.width = 10 + random(500);
    for (let i = random(5); i; i--) one([() => pen.lineTo(random(99), random(99)), () => pen.fillRect(0, 0, random(9), 5), () => (pen.fillStyle = one(['#fff', '#123456'])), () => pen.putImageData({}, 0, 0)])();
    if (chance() < 0.3) { // рисуют каждый кадр заново
      for (let i = 50; i; i--) pen.lineTo(i, 1);
      pen.clearRect(0, 0, canvas.width, canvas.height);
      pen.fillRect(1, 1, random(9), 5);
    }
  }),
  party: () => (fx.pop(random(900), 5), view.draw(Object.assign({}, table))),
  move2: () => one(all().filter(({ nodeType }) => nodeType === 1)).animate([{ transform: 'scale(1)' }, { transform: 'scale(2)' }], 300),
};

/** Страница меняется, экраны повторяют. Записки доходят не все, а иногда их и отправить нельзя. */
async function wander(number, stats) {
  seed = Math.imul(number, 2654435761) >>> 0;
  page.body.childNodes.slice().forEach((node) => node.remove());
  const dice = page.createElement('canvas');
  dice.id = 'dice';
  page.body.append(dice);
  const screens = {};
  let busy = false, noise = 0, sent = 0, held = 0;
  const mirror = createMirror({ send(text, to) {
    if (busy) {
      held = Number(text.split(':')[1]); // этот кусок уйдёт, когда страница уже станет другой
      return false;
    }
    sent++;
    if (text.length > 40000) fail(`записка в ${text.length} знаков`);
    const now = /^[nf]:(\d+):(\d+):(\d+)/.exec(text), copy = now && now[3] - now[2] === 1 && now[1] > held ? twin(page.body) : null;
    to.forEach((id) => screens[id].on && chance() >= noise && setTimeout(() => {
      const { screen, body } = screens[id];
      alone(() => screen.take(text));
      // Кусок показан — на экране ровно то, что было на странице, когда его собрали.
      const wrong = copy && screen.shown === Number(now[1]) && differ(copy, body, true);
      if (wrong) fail(`случайная страница № ${number}, экран ${id}, кусок ${now[1]}: ${wrong}`);
    }, 20));
    return true;
  } });
  const join = (id) => (screens[id] = hang(id, () => mirror));
  const show = () => mirror.show(Object.keys(screens).filter((id) => screens[id].on));

  for (let i = 0; i < 20; i++) STEPS.add();
  await clock.pass(300);
  if (sent || Element.prototype.animate !== animate || Object.keys(fx).some((name) => fx[name] !== plain[name])) fail('экранов нет, а запись идёт');
  join('s1');
  show();
  for (let i = 0; i < 70 && !process.exitCode; i++) {
    for (let k = 1 + random(4); k; k--) STEPS[one(Object.keys(STEPS))]();
    if (i === 20) join('s2');
    if (i === 30) noise = 0.1;
    if (i === 50) noise = 0;
    if (i === 40) screens.s1.on = false;
    if (i === 45) Object.assign(screens.s1, { on: true });
    if (i === 40 || i === 45 || i === 20) show();
    if (i % 17 === 5) busy = true;
    if (i % 17 === 8) busy = false;
    await clock.pass(random(150));
  }
  busy = false;
  await clock.pass(30000); // потерянный снимок экран ждёт пятнадцать секунд
  Object.values(screens).forEach(({ id, body, lost, screen }) => {
    const wrong = differ(page.body, body);
    if (wrong || screen.shown !== mirror.sent) fail(`случайная страница № ${number}, экран ${id}: ${wrong || `показал кусок ${screen.shown} из ${mirror.sent}`}`);
    stats.lost += lost;
  });
  stats.notes += sent;
  sent = 0;
  mirror.show([]);
  STEPS.add();
  STEPS.draw();
  await clock.pass(500);
  if (sent || Element.prototype.animate !== animate || Pen.prototype.lineTo !== line || Object.keys(fx).some((name) => fx[name] !== plain[name]) || view.heard) fail('экраны ушли, а запись не остановилась');
  Object.values(screens).forEach(({ screen, asks }) => {
    clearInterval(asks);
    screen.close();
  });
}

// ---------- Чужая картинка ----------

/** Прислать экрану картинку, которую написал не mirror.js. */
async function hostile() {
  const one = hang('s1', () => ({ sent: 0, full() {} })), { screen, body } = one;
  await clock.pass(100);
  const send = (kind, n, what) => screen.take(`${kind}:${n}:0:1\n${typeof what === 'string' ? what : JSON.stringify(what)}`);
  const whole = (c, more) => Object.assign({ w: 1280, h: 720, lang: 'ru', html: 'tv-set', css: '', body: 'x', i: 1, c: c.concat({ i: 1e6, dice: 1 }), view: { draw: table }, runs: [] }, more);
  const bad = [
    { i: 2, n: 'script', a: { src: 'https://evil.example/x.js' }, c: [[3, 'alert(1)']] },
    { i: 4, n: 'iframe', a: { srcdoc: '<script>alert(1)</script>' } }, { i: 5, n: 'object', a: { data: 'https://evil.example' } }, { i: 6, n: 'form', a: { action: 'https://evil.example' } },
    { i: 7, n: 'a', a: { href: 'javascript:alert(1)', class: 'icon' } }, { i: 8, n: 'img', a: { src: 'https://evil.example/x.png', onerror: 'alert(1)' } }, { i: 9, n: 'input', a: { type: 'password' } },
    { i: 10, n: 'div', a: { onclick: 'alert(1)', style: 'background: url(https://evil.example/x.png)', class: 'ok' } }, { i: 11, n: 'div', a: { style: "background: url('//evil.example')" } }, { i: 12, n: 'div', a: { style: 'color: red; background: URL( "http://evil.example")' } },
    { i: 13, s: 1, n: 'svg', c: [{ i: 14, s: 1, n: 'image', a: { href: 'https://evil.example' } }, { i: 15, s: 1, n: 'use', a: { href: 'https://evil.example#x' } }, { i: 16, s: 1, n: 'foreignObject' }, { i: 17, s: 1, n: 'path', a: { d: 'M0 0', fill: 'url(#own)', onload: 'alert(1)', 'xlink:href': '//evil.example' } }] },
    { i: 18, n: 'style', c: [[19, '@import "https://evil.example"']] }, { i: 20, n: 'link', a: { rel: 'stylesheet', href: 'https://evil.example' } }, { i: 21, n: 'video', a: { src: 'https://evil.example' } }, { i: 22, n: 'meta' }, { i: 23, n: 'base' },
  ];
  send('f', 1, whole(bad));
  send('n', 2, [['a', 10, 'onclick', 'alert(1)'], ['a', 10, 'style', 'background: image-set("x")'], ['a', 'html', 'onload', 'alert(1)'], ['a', 1, 'background', 'x'], ['m', 10, 1, [{ backgroundImage: 'url(https://evil.example)', transform: 'none' }], { duration: 5 }], ['p', 10, [['constructor', 1], ['eval', 'x']]], ['x', 'constructor'], ['f', 'constructor'], ['f', 'toString']]);
  await clock.pass(100);
  const list = [], walk = (node) => {
    list.push(node);
    node.childNodes.forEach(walk);
  };
  walk(body);
  const tags = new Set(list.filter(({ nodeType }) => nodeType === 1).map(({ localName }) => localName)), traits = list.flatMap((node) => node.attributes || []);
  if (['script', 'iframe', 'object', 'form', 'img', 'input', 'image', 'use', 'foreignObject', 'style', 'link', 'video', 'meta', 'base'].some((name) => tags.has(name))) fail(`в чужой картинке прошло лишнее: ${Array.from(tags)}`);
  if (traits.some(({ name, value }) => /^on|href|src|action/.test(name) || /evil|javascript/i.test(value))) fail(`в чужой картинке прошло лишнее: ${JSON.stringify(traits)}`);
  if (list.some((node) => node.runs && Array.from(node.runs).some(({ frames }) => frames.some((frame) => frame.backgroundImage)))) fail('в чужой анимации прошёл чужой адрес');
  if (one.lost) fail('чужую картинку можно показать без лишнего, а экран просит её снова');

  // То, чего у нас не бывает: экран не ломается, а просит картинку заново.
  const deep = `[${'['.repeat(50000)}${']'.repeat(50000)}]`, crowd = Array.from({ length: 30000 }, (_, i) => ({ i: i + 2, n: 'b' }));
  const wrongs = [['n', 3, '{'], ['n', 9, []], ['f', 1, whole(crowd)], ['f', 1, 'null'], ['f', 1, deep], ['f', 1, whole([{ i: 2, n: 'canvas', pic: 5 }], {})], ['n', 2, [['c', 2, 1e9, 1e9, 5, null]]], ['n', 2, [['k', 1, [1]]]], ['n', 2, [['нет', 1]]]];
  for (const [kind, n, what] of wrongs) {
    send('f', 1, whole([{ i: 2, n: 'canvas', a: { width: 9, height: 9 } }]));
    const { lost } = one, waits = kind === 'f' && what.c && what.c[0].pic;
    send(kind, n, what);
    if ((one.lost === lost) !== Boolean(waits)) fail(`экран принял за картинку ${kind} ${JSON.stringify(what).slice(0, 60)}`);
  }
  // Записка из многих частей, которой нет конца, память не займёт.
  for (let i = 0; i < 400; i++) screen.take(`f:1:${i}:400\n${'x'.repeat(32768)}`);
  screen.take(`p:7:0:1000000\n${'x'.repeat(100)}`);
  send('f', 1, whole([{ i: 2, n: 'b', c: [[3, 'всё в порядке']] }]));
  if (screen.shown !== 1 || body.childNodes[0].childNodes[0].data !== 'всё в порядке') fail('после чужих записок настоящая картинка не видна');
  clearInterval(one.asks);
  screen.close();
}

// ---------- Чего экраны ещё не знают ----------

/** Новая игра может нарисовать то, чего запись не услышит или экран не покажет. Лучше узнать об этом здесь. */
function review() {
  const files = [], walk = (path) => readdirSync(new URL(`../${path}`, import.meta.url), { withFileTypes: true }).forEach((file) => (file.isDirectory() ? walk(`${path}${file.name}/`) : files.push(`${path}${file.name}`)));
  walk('js/');
  const known = PEN.state.concat(PEN.moves, PEN.others, 'canvas', 'measureText', 'getTransform', 'createLinearGradient', 'createRadialGradient', 'getImageData', 'createImageData');
  // Телефону можно то, чего на телевизоре не бывает.
  const phone = ['form', 'input', 'label', 'header', 'nav', 'dialog', 'video', 'source', 'img', 'footer', 'filter', 'feColorMatrix'], own = ['style', 'script', 'head', 'html', 'meta', 'body', 'link', 'iframe'];
  let words = 0;
  files.filter((path) => /\.js$/.test(path) && !/^js\/(lang|dice|sound)\/|party\/(mirror|screen)\.js$/.test(path)).forEach((path) => {
    const code = readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
    for (const [, name] of code.matchAll(/\b(?:pen|ctx|brush|c2d)\.([a-zA-Z]+)/g)) if (words++, !known.includes(name)) fail(`${path}: перо умеет .${name}, а запись картинки (mirror.js) о нём не знает`);
    for (const [, name] of code.matchAll(/[`'>\s]<([a-z][a-zA-Z0-9]*)[\s>]/g)) if (words++, !TAGS.concat(SHAPES, phone, own).includes(name)) fail(`${path}: <${name}> на других телевизорах не покажется: его нет в screen.js`);
    for (const [, name] of code.matchAll(/createElement\('(\w+)'\)/g)) if (words++, !TAGS.concat(phone, own).includes(name)) fail(`${path}: <${name}> на других телевизорах не покажется: его нет в screen.js`);
  });
  return words;
}

/** «Блеф»: кубики под стаканом знает телевизор, но на странице их нет, пока не откроют. */
async function secrets() {
  const el = () => ({ className: '', innerHTML: '', textContent: '', style: {}, isConnected: true, classList: { add() {}, remove() {} }, firstElementChild: { innerHTML: '', textContent: '' }, children: [] });
  const tray = el(), players = ['Аня', 'Боря', 'Вика'].map((name, i) => ({ i, name, on: true, hue: 'red' }));
  let ring = () => {}; // время вышло
  const scene = {
    players, n: 3, calm: true, u: 7, field: () => ({}), add: el, seat() {}, timer: (seconds, over) => (ring = over), changed() {}, pop() {}, float() {}, calmFuse() {}, finish() {}, shuffle: (list) => list.slice(), left: 9, pan: () => 0, fx: { pop() {} },
    after: (ms, fn) => setTimeout(fn, ms), wait: (ms) => new Promise((go) => setTimeout(go, ms)),
    sound: new Proxy({}, { get: () => () => {} }),
    plane: () => ({ draw() {}, slab() {}, spot: () => ({ x: 0, y: 0 }), figure: () => ({ el: el(), put() {} }), card: () => tray }),
  };
  const game = bluff.tv(scene), seen = () => (tray.firstElementChild.innerHTML.match(/<svg/g) || []).length, stage = () => game.state().stage;
  game.start();
  await clock.pass(2000);
  const { value } = game.own(0);
  if (stage() !== 'tell' || seen() || !(value >= 1 && value <= 6)) fail(`«Блеф»: ведущий ещё молчит, а кубик уже на странице: ${stage()}, ${seen()}`);
  if (game.own(1).value || JSON.stringify(game.state()).includes('value')) fail('«Блеф»: что под стаканом, знает не только ведущий');
  game.act(1, { do: 'tell', id: 2 });
  if (stage() !== 'tell') fail('«Блеф»: число назвал не ведущий');
  game.act(0, { do: 'tell', id: (value % 6) + 1 }); // неправда
  [1, 2].forEach((i) => game.act(i, { do: 'pick', id: i })); // Боря верит, Вика — нет
  if (stage() !== 'guess' || game.own(1).value || seen()) fail('«Блеф»: что под стаканом, известно раньше, чем его открыли');
  // Стакан открывают, и очки достаются тому, кто угадал, и столько же — ведущему.
  ring();
  await clock.pass(700);
  if (seen()) fail('«Блеф»: кубик на странице раньше, чем подняли стакан');
  await clock.pass(2500);
  const claim = (value % 6) + 1;
  if (stage() !== 'open' || seen() !== 1 || game.state().score.join() !== `${claim},0,${claim}`) fail(`«Блеф»: стакан подняли, а на столе ${seen()} и счёт ${game.state().score}`);
  await clock.pass(6000);
  if (game.state().round !== 2 || game.state().lead !== 1) fail('«Блеф»: второй ведущий не начал');
}

export async function checkScreens(pages = 40, from = Date.now() % 1e6) {
  const { warn, error: shout } = console, stats = { notes: 0, lost: 0 };
  console.warn = () => {}; // экран жалуется на каждую сбитую картинку, а здесь мы сбиваем их нарочно…
  try {
    for (let i = 0; i < pages && !process.exitCode; i++) await wander(from + i, stats);
    console.error = process.exitCode ? shout : (text) => /^✗/.test(text) && shout(text); // …и на каждую чужую записку тоже
    await hostile();
    console.error = shout;
    await secrets();
  } catch (error) {
    fail(`проверка сломалась: ${error.stack}`);
  }
  console.warn = warn;
  const words = review();
  console.log(`Экраны: случайных страниц ${pages}, записок ${stats.notes}, картинка сбилась и вернулась ${stats.lost} раз; слов и тегов в играх сверено ${words}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  await checkScreens(...process.argv.slice(2).map(Number));
  process.exit();
}
