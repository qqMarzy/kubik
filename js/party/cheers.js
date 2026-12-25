// Реакции: кнопки на телефонах, а сама реакция вылетает на телевизоре из плитки того, кто
// нажал. Помидор летит в того, чей сейчас ход, и попадает не только в плитку на
// телевизоре, но и в его телефон.

import { FACES, splat } from '../art.js';
import { lang, t } from '../lang.js';
import { panAt, sound } from '../sound/sound.js';

export const CHEERS = [
  { id: 'laugh', name: () => t('Смешно') },
  { id: 'wow', name: () => t('Ого') },
  { id: 'sad', name: () => t('Грустно') },
  { id: 'cool', name: () => t('Круто') },
  { id: 'luck', name: () => t('Удачи') },
  { id: 'tomato', name: () => t('Помидор') },
];
const OFTEN = 280; // мс между реакциями с одного телефона
const CROWD = 14; // больше реакций на экране разом не держим

const random = (a, b) => a + Math.random() * (b - a);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

export const isCheer = (id) => CHEERS.some((one) => one.id === id);

/** Ряд кнопок для телефона; send(id) — отправить на телевизор. */
export function createCheerKeys(send) {
  const row = document.createElement('div');
  row.className = 'cheers';
  row.setAttribute('role', 'group');
  let last = 0;
  for (const { id } of CHEERS) {
    const button = document.createElement('button');
    button.className = 'cheer';
    button.innerHTML = FACES[id];
    button.addEventListener('click', () => {
      const now = Date.now();
      if (now - last < OFTEN) return;
      last = now;
      send(id);
      fly(button);
    });
    row.append(button);
  }
  const label = () => {
    row.setAttribute('aria-label', t('Реакции на телевизоре'));
    CHEERS.forEach(({ name }, i) => row.children[i].setAttribute('aria-label', name()));
  };
  label();
  lang.watch(label);
  return row;
}

/** Картинка с кнопки улетает вверх, к телевизору. */
function fly(button) {
  if (calm) return;
  const from = button.getBoundingClientRect();
  const ghost = button.children[0].cloneNode(true);
  ghost.setAttribute('class', 'ghost');
  ghost.style.cssText = `left:${from.left}px;top:${from.top}px;width:${from.width}px;height:${from.height}px`;
  document.body.append(ghost);
  const side = random(-30, 30);
  ghost.animate(
    [
      { transform: 'translate(0, 0) scale(1)' },
      { transform: `translate(${side * 0.3}px, ${-from.top * 0.25}px) scale(1.25) rotate(${side * 0.4}deg)`, offset: 0.35 },
      { transform: `translate(${side}px, ${-from.top - from.height * 1.5}px) scale(0.7) rotate(${side}deg)` },
    ],
    { duration: 520, easing: 'cubic-bezier(0.4, 0, 0.7, 0.6)' }
  ).onfinish = () => ghost.remove();
  button.animate([{ transform: 'scale(0.5)', opacity: 0.4 }, { transform: 'scale(1.08)', opacity: 1, offset: 0.7 }, { transform: 'scale(1)', opacity: 1 }], 260);
}

/** Клякса на экране телефона, в который попали. */
export function smear() {
  const stain = document.createElement('div');
  const size = random(150, 210);
  stain.className = 'stain';
  stain.innerHTML = splat();
  stain.style.cssText = `left:${random(12, 58)}%;top:${random(12, 44)}%;width:${size}px;height:${size}px`;
  document.body.append(stain);
  sound.splat();
  if (navigator.vibrate) navigator.vibrate(40);
  drip(stain, 22);
}

/** Клякса шлёпается, медленно сползает и тает. */
function drip(stain, down) {
  stain.animate(
    [
      { transform: 'scale(0.35)', opacity: 1 },
      { transform: 'scale(1.12)', opacity: 1, offset: 0.06 },
      { transform: 'scale(1)', opacity: 1, offset: 0.1 },
      { transform: `translateY(${down * 0.5}px) scale(1, 1.03)`, opacity: 1, offset: 0.65 },
      { transform: `translateY(${down}px) scale(0.98, 1.08)`, opacity: 0 },
    ],
    { duration: 2100, easing: 'linear' }
  ).onfinish = () => stain.remove();
}

// ---------- На телевизоре ----------

/** Как реакция себя ведёт, пока её видно. */
const MOVES = {
  laugh: (k) => `translateY(${k % 2 ? -7 : 4}%) rotate(${k % 2 ? 5 : -5}deg)`,
  wow: (k) => `scale(${k % 2 ? 1.14 : 0.97})`,
  sad: (k) => `translateY(${k * 3}%) rotate(${k % 2 ? 3 : -7}deg)`,
  cool: (k) => `rotate(${k % 2 ? 9 : -3}deg)`,
  luck: (k) => `rotate(${k * 45 - 45}deg)`,
};

/** Слой поверх стола телевизора, на котором всё это летает. */
export function createCheerStage() {
  const layer = document.createElement('div');
  layer.className = 'cheer-stage';
  layer.setAttribute('aria-hidden', 'true');
  document.body.append(layer);

  function put(html, name, { x, y }) {
    while (layer.children.length >= CROWD) layer.firstChild.remove();
    const el = document.createElement('div');
    el.className = name;
    el.innerHTML = html;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    layer.append(el);
    return el;
  }

  /** Реакция выскакивает из плитки from: вниз, если down, иначе вверх. */
  function show(id, from, down) {
    const x = from.left + from.width * random(0.25, 0.75), y = down ? from.top + from.height * 0.8 : from.top + from.height * 0.2;
    const el = put(`<i>${FACES[id]}</i>`, 'popped', { x, y });
    const far = (down ? 1 : -1) * random(78, 100), side = random(-28, 28);
    sound.cheer(id, panAt(x));
    const flight = el.animate(
      [
        { transform: 'translate(0, 0) scale(0.2)', opacity: 0 },
        { transform: `translate(${side * 0.8}%, ${far * 1.1}%) scale(1.12)`, opacity: 1, offset: 0.12 },
        { transform: `translate(${side}%, ${far}%) scale(1)`, opacity: 1, offset: 0.17 },
        { transform: `translate(${side * 1.2}%, ${far * 1.12}%) scale(1)`, opacity: 1, offset: 0.82 },
        { transform: `translate(${side * 1.4}%, ${far * 1.35}%) scale(0.85)`, opacity: 0 },
      ],
      { duration: 2300, easing: 'linear' }
    );
    flight.onfinish = () => el.remove();
    if (!calm) el.children[0].animate([0, 1, 2, 3, 4, 5, 6].map((k) => ({ transform: MOVES[id](k) })), { duration: 1500, delay: 330, easing: 'ease-in-out' });
  }

  /** Помидор летит дугой из плитки from в плитку to; done() — попал. */
  function toss(from, to, done) {
    const start = { x: from.left + from.width / 2, y: from.top + from.height / 2 };
    const end = { x: to.left + to.width * random(0.2, 0.8), y: to.top + to.height * random(0.3, 0.7) };
    const el = put(`<i>${FACES.tomato}</i>`, 'popped', start);
    const dx = end.x - start.x, dy = end.y - start.y, time = 620;
    const lift = -Math.max(innerHeight * 0.16, Math.abs(dy) * 0.25);
    sound.whoosh(0.12, panAt(start.x));
    // По горизонтали ровно, а по вертикали дугой: поэтому два элемента, один в другом.
    el.animate([{ transform: 'translate(0, 0)' }, { transform: `translate(${dx}px, ${dy}px)` }], { duration: time, easing: 'linear' }).onfinish = () => {
      el.remove();
      const stain = put(splat(), 'stain', end);
      sound.splat(panAt(end.x));
      drip(stain, innerHeight * 0.03);
      done();
    };
    el.children[0].animate(
      [
        { transform: 'translateY(0) rotate(0deg) scale(0.6)', easing: 'cubic-bezier(0.2, 0.6, 0.4, 1)' },
        { transform: `translateY(${lift}px) rotate(260deg) scale(1.15)`, offset: 0.5, easing: 'cubic-bezier(0.6, 0, 0.8, 0.4)' },
        { transform: 'translateY(0) rotate(540deg) scale(0.9)' },
      ],
      time
    );
  }

  return {
    /** from и to — прямоугольники плиток; to и onHit нужны только помидору. */
    play(id, { from, to, down, onHit }) {
      if (id === 'tomato') toss(from, to, onHit);
      else show(id, from, down);
    },
    clear() {
      layer.textContent = '';
    },
  };
}
