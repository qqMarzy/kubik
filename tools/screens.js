// Половина стенда tools/screens.html внутри самих телевизоров: стенд вставляет этот скрипт в их страницы, и он берёт те же модули,
// что и игра. screens.js?main — основной, записывает; screens.js?s2 — экран, показывает.

import { createMirror } from '../js/party/mirror.js';
import { createScreen } from '../js/party/screen.js';
import { compare } from './compare.js';

const role = new URL(import.meta.url).search.slice(1), { stand } = parent;
stand.lost = stand.lost || 0;

if (role === 'main') {
  stand.mirror = createMirror({ send: (...note) => stand.send(...note) });
  stand.compare = (page, places) => compare(document, page, places);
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
