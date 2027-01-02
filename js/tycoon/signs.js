// Картинки мест и особых клеток. Половина — из «Найди пару», остальные нарисованы так же: квадрат 100 × 100,
// цвета из css/style.css.

import { ICONS, fill, line, shape, shine, solid, spot } from '../marathon/icons.js';

/** Что взято из «Найди пару» и какая это там картинка. */
const OLD = {
  fruit: 0, greens: 4, donuts: 9, icecream: 8, coffee: 10, flowers: 7, cactus: 6, mushrooms: 5, fish: 11, ducks: 16, cats: 12,
  boots: 18, umbrellas: 17, hats: 19, ghosts: 13, love: 29, balloons: 23, pier: 21, boats: 24, moon: 27, rocket: 22, taxi: 25,
  key: 20, house: 26,
};

const lift = `${solid('M20 6h60q8 0 8 8v72q0 6-6 6H18q-6 0-6-6V14q0-8 8-8z', 'die')}<rect x="21" y="30" width="27" height="54" rx="3" ${fill('blue')}/><rect x="52" y="30" width="27" height="54" rx="3" ${fill('blue')}/><path d="M50 32v50" ${line('blue-side', 4)}/>${shape('M30 23l8-10 8 10zM54 13h16l-8 10z', 'orange')}<path d="M43 52v11M57 52v11" ${line('flash', 5)}/>`;

const NEW = {
  lighthouse: `${solid('M37 34h26l8 50H29z', 'die')}${shape('M35.5 44h29l1.8 12H33.7zM32.2 66h35.6l1.8 12H30.4z', 'red')}${solid('M20 82h60l6 8q1 4-4 4H18q-5 0-4-4z', 'blue', 3)}<rect x="38" y="20" width="24" height="16" rx="2" ${fill('yellow')}/><path d="M50 20v16" ${line('yellow-side', 3)}/>${shape('M34 21L50 5l16 16z', 'red')}<path d="M27 27L10 20M27 31H8M73 27l17-7M73 31h19" ${line('yellow', 4)}/>`,
  tram: `<path d="M34 16L50 5l16 11M50 5v9" ${line('die-side', 4)}/>${solid('M26 14h48q12 0 13 12l3 50q0 8-8 8H18q-8 0-8-8l3-50q1-12 13-12z', 'yellow')}${shape('M22 26h24v24H19.5zM54 26h24l2.5 24H54z', 'blue')}${shape('M26 30h9l-6 16h-5zM58 30h9l-6 16h-3z', 'flash', ' opacity="0.45"')}<path d="M15 60h70" ${line('red', 7)}/>${spot(26, 72, 5.5, 'flash')}${spot(74, 72, 5.5, 'flash')}<path d="M40 72h20" ${line('yellow-side', 5)}/><path d="M24 95H12M88 95H76" ${line('die-side', 5)}/>`,
  train: `${shape('M20 30h14l4-18H16z', 'red-side')}${spot(27, 8, 8, 'die')}${spot(42, 5, 5, 'die')}${solid('M10 38q0-10 10-10h38V14h32v62H10z', 'red')}<rect x="65" y="22" width="18" height="18" rx="3" ${fill('blue')}/>${shine('M69 27v7', 4)}<path d="M12 52h46" ${line('yellow', 5)}/>${shape('M10 66L2 82h16z', 'red-side')}${[26, 50, 76].map((x) => `${spot(x, 82, 12, 'die-side')}${spot(x, 82, 5, 'yellow')}`).join('')}<path d="M26 82h50" ${line('flash', 4)}/>`,
  plane: `<g transform="rotate(38 50 50)">${shape('M43 40L6 62v9l37-11zM57 40l37 22v9L57 60z', 'blue')}${shape('M44 76L30 87v7l20-6 20 6v-7L56 76z', 'blue')}${solid('M50 2c7 0 9 12 9 22v46c0 10-4 20-9 20s-9-10-9-20V24C41 14 43 2 50 2z', 'die', 3)}${shape('M43.5 20q6.5-8 13 0l-1.5 6q-5-3-10 0z', 'pip')}<path d="M50 38v26" ${line('blue', 4)} stroke-dasharray="1 8"/></g>`,
  power: `${solid('M50 6c19 0 31 14 31 31 0 12-7 19-12 26-2 3-3 6-3 9H34c0-3-1-6-3-9-5-7-12-14-12-26C19 20 31 6 50 6z', 'yellow')}${shine('M30 36q1-13 13-17')}<path d="M42 71V52l-7-9 8 4 7-6 7 6 8-4-7 9v19" ${line('yellow-side', 4)}/><rect x="34" y="74" width="32" height="8" rx="4" ${fill('die')}/><rect x="36" y="84" width="28" height="7" rx="3.5" ${fill('die-side')}/>`,
  water: `${shape('M20 25h36q24 0 26 26v5H62v-4q0-6-8-6H20z', 'die-side')}${shape('M20 20h36q24 0 26 26v5H62v-4q0-6-8-6H20z', 'die')}<path d="M44 20V9M30 8h28" ${line('red', 8)}/>${shape('M8 17h12q6 0 6 6v24q0 6-6 6H8z', 'die-side')}${solid('M72 60c8 11 13 17 13 24a13 13 0 0 1-26 0c0-7 5-13 13-24z', 'blue', 3)}${shine('M65 85q0-5 3-9', 4)}`,
  lift,
  trap: `<g transform="translate(27 0) scale(0.73 0.98)">${lift}</g>${solid('M2 40h26V26l22 22-22 22V56H2z', 'red', 4)}`,
  fountain: `<path d="M50 50V18M50 18q-3-12-15-8t-15 20M50 18q3-12 15-8t15 20M50 24q-14-4-16 14M50 24q14-4 16 14" ${line('blue', 5)}/>${solid('M34 48h32l-7 11H41z', 'die')}${shape('M44 58h12v16H44z', 'die-side')}${solid('M6 66h88q-3 24-24 24H30Q9 90 6 66z', 'die')}<ellipse cx="50" cy="67" rx="40" ry="6" ${fill('blue')}/>`,
  tax: `${solid('M20 6h60v78l-10-7-10 7-10-7-10 7-10-7-10 7z', 'die')}<path d="M64 24L36 60" ${line('red', 7)}/><circle cx="38" cy="29" r="7" ${line('red', 6)}/><circle cx="62" cy="55" r="7" ${line('red', 6)}/>`,
  jewels: `<circle cx="50" cy="69" r="22" ${line('yellow-side', 9)}/><circle cx="50" cy="66" r="22" ${line('yellow', 9)}/>${solid('M34 6h32l14 15-30 28-30-28z', 'teal', 4)}${shape('M34 6l6 15h20l6-15zM40 21l10 28 10-28z', 'flash', ' opacity="0.35"')}`,
  what: `<path d="M31 33a19 19 0 1 1 29 17c-7 5-10 9-10 17" ${line('citron-side', 13)} transform="translate(0 4)"/><path d="M31 33a19 19 0 1 1 29 17c-7 5-10 9-10 17" ${line('citron', 13)}/>${spot(50, 90, 8, 'citron-side')}${spot(50, 86, 8, 'citron')}`,
  start: `<path d="M26 8v86" ${line('die-side', 8)}/><path d="M25 7v84" ${line('die', 7)}/>${solid('M30 10c18-9 32 9 54 0v38c-22 9-36-9-54 0z', 'citron')}${shine('M40 20q8-1 14 2')}`,
};

const wrap = (art) => `<svg viewBox="0 0 100 100" aria-hidden="true">${art}</svg>`;

export const artOf = (id) => (id in NEW ? NEW[id] : ICONS[OLD[id]]);
export const sign = (id) => wrap(artOf(id));
