// Экран игры: касания, число и подпись. Сам кубик — в папке dice.

import { createDice } from './dice/dice.js';

const table = document.getElementById('table');
const value = document.getElementById('value');
const note = document.getElementById('note');
const spoken = document.getElementById('spoken');

const BLEED = 96; // на столько холст выходит за верх и низ экрана
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

const root = document.documentElement;
const color = (name) => getComputedStyle(root).getPropertyValue(`--${name}`).trim();

let dice = null;
let throws = 0;
let pop = null; // анимация выпавшего числа

function layout() {
  const width = table.clientWidth;
  const height = table.clientHeight;
  if (!width || !height) return;
  const unit = Math.min(width * 0.36, height * 0.18, 190);
  root.style.setProperty('--unit', `${unit}px`);
  dice.resize({ width, height, unit, bleed: BLEED });
}

const middle = () => ({ x: table.clientWidth / 2, y: table.clientHeight / 2 });

async function play(point) {
  const roll = dice.roll(point);
  if (!roll) return; // кубик ещё летит

  if (point) {
    throws++;
    note.textContent = `Бросок ${throws}`;
  }
  pop?.cancel();
  table.classList.add('rolling');

  show(await roll);
}

function show(number) {
  value.textContent = number;
  spoken.textContent = `Выпало ${number}`;
  table.classList.remove('rolling', 'first');
  pop = value.animate(
    [
      { transform: 'scale(0.5)', opacity: 0, color: color('flash') },
      { transform: 'scale(1.18)', opacity: 1, color: color('flash'), offset: 0.35 },
      { transform: 'scale(0.97)', color: color('flash'), offset: 0.6 },
      { transform: 'scale(1)', color: color('ink') },
    ],
    { duration: calm ? 1 : 620, easing: 'ease-out' },
  );
}

function start() {
  root.style.setProperty('--bleed', `${BLEED}px`);
  dice = createDice(document.getElementById('dice'), {
    calm,
    colors: {
      table: color('table'),
      shade: color('shade'),
      wave: color('wave'),
      body: color('die'),
      pip: color('pip'),
      one: color('one'),
    },
  });

  layout();
  new ResizeObserver(layout).observe(table);

  // pointerdown срабатывает сразу, как палец коснулся экрана.
  table.addEventListener('pointerdown', (event) => {
    if (event.isPrimary && event.button === 0) play({ x: event.clientX, y: event.clientY });
  });
  // Клавиатура и экранный диктор.
  table.addEventListener('keydown', (event) => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    if (!event.repeat) play(middle());
  });
  table.addEventListener('click', (event) => {
    if (event.detail === 0) play(middle());
  });

  play(); // первый кубик падает сам
}

try {
  start();
} catch (error) {
  console.error(error);
  table.classList.remove('first');
  note.textContent = 'Кубику нужен браузер поновее: с поддержкой WebGL 2';
}

// Свежая версия при каждом открытии и игра без сети — см. sw.js.
if (location.protocol === 'https:') {
  try {
    navigator.serviceWorker?.register('sw.js').catch(() => {});
  } catch {
    // Страница открыта во встроенном окне, где это запрещено: играть можно и так.
  }
}
