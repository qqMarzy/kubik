// Половина стенда tools/screens.html внутри самих телевизоров: стенд вставляет этот скрипт в их страницы, и он берёт те же модули,
// что и игра. screens.js?main — основной, записывает; screens.js?s2 — экран, показывает.

import { ALIEN, createMirror } from '../js/party/mirror.js';
import { createScreen } from '../js/party/screen.js';

const role = new URL(import.meta.url).search.slice(1), { stand } = parent;
stand.lost = stand.lost || 0;

if (role === 'main') {
  stand.mirror = createMirror({ send: (...note) => stand.send(...note) });
  stand.compare = compare;
} else {
  // Своего у этой страницы на экране нет ничего.
  document.querySelectorAll('main.screen, #dice, #notes').forEach((node) => (node.style.display = 'none'));
  const screen = createScreen({ place: document.body, onLost() {
    stand.lost++;
    setTimeout(() => stand.mirror.full(role), 300);
  } });
  Object.defineProperty(screen, 'page', { get: () => document.querySelector('.mirror').contentDocument });
  stand.screens[role] = screen;
}

/** Чем страница на экране отличается от нашей: список, где и что. places — сверять ли места и рисунки: пока всё движется, они чуть отстают. */
function compare(page, places = true) {
  const wrong = [], small = (canvas) => {
    const copy = document.createElement('canvas');
    Object.assign(copy, { width: 48, height: 27 });
    copy.getContext('2d').drawImage(canvas, 0, 0, 48, 27);
    return copy.getContext('2d').getImageData(0, 0, 48, 27).data;
  };
  const alien = (node) => (node.nodeType !== 1 && node.nodeType !== 3) || (node.nodeType === 1 && node.matches(ALIEN));
  const sized = (node, name) => !places && node.localName === 'canvas' && (name === 'width' || name === 'height'); // размер холст получит вместе со снимком
  const look = (node) => Array.from(node.attributes).filter(({ name }) => !['style', 'href', 'src'].includes(name) && !sized(node, name)).filter(({ value }) => value).map(({ name, value }) => `${name}=${value}`).sort().join();
  function walk(a, b, where) {
    if (wrong.length > 30) return;
    if (a.nodeType === 3) {
      if (a.data !== b.data) wrong.push(`${where}: «${a.data.slice(0, 20)}», а там «${String(b.data).slice(0, 20)}»`);
      return;
    }
    const name = `${where} ${a.localName}${a.id ? `#${a.id}` : ''}${typeof a.className === 'string' && a.className ? `.${a.className.split(' ')[0]}` : ''}`.split(' ').slice(-3).join(' ');
    if (a.localName !== b.localName) return void wrong.push(`${name}: там ${b.localName}`);
    if (a.id === 'dice') return;
    if (look(a) !== look(b)) wrong.push(`${name}: ${look(a).slice(0, 160)}, а там ${look(b).slice(0, 160)}`);
    if (a.style && a.style.cssText !== b.style.cssText) wrong.push(`${name}: стиль ${a.style.cssText.slice(0, 60)}, а там ${b.style.cssText.slice(0, 60)}`);
    const one = a.getBoundingClientRect(), two = b.getBoundingClientRect();
    if (places && ['left', 'top', 'width', 'height'].some((side) => Math.abs(one[side] - two[side]) > 2)) wrong.push(`${name}: место ${[one.left, one.top, one.width, one.height].map(Math.round)}, а там ${[two.left, two.top, two.width, two.height].map(Math.round)}`);
    if (places && a.localName === 'canvas' && a.width && a.height) {
      const [p, q] = [small(a), small(b)], far = p.reduce((sum, value, i) => sum + Math.abs(value - q[i]), 0) / p.length;
      if (far > 4) wrong.push(`${name}: рисунок другой, на ${far.toFixed(1)}`);
    }
    const [mine, theirs] = [a, b].map((node) => Array.from(node.childNodes).filter((child) => !alien(child)));
    if (mine.length !== theirs.length) return void wrong.push(`${name}: внутри ${[mine, theirs].map((list) => list.map((child) => child.nodeName.toLowerCase() + (child.id ? `#${child.id}` : child.className ? `.${child.className}` : '')).slice(-6).join(' ')).join(', а там ')}`);
    mine.forEach((child, i) => walk(child, theirs[i], name));
  }
  walk(document.body, page.body, '');
  return wrong;
}
