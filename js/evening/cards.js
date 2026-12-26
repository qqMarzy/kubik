// Сюрпризы: как называется каждая карточка, что на ней написано и нарисовано. Что она делает — в game.js.
// Рисунки такие же, как в «Найди пару», а часть оттуда и взята.

import { ICONS, fill, line, shape, shine, solid, spot } from '../marathon/icons.js';
import { t } from '../lang.js';

const coin = (x, y, r = 11) => `${spot(x, y + r * 0.2, r, 'yellow-side')}${spot(x, y, r, 'yellow')}<circle cx="${x}" cy="${y}" r="${r * 0.6}" ${line('yellow-side', r * 0.2)}/>`;
const draw = (art) => `<svg viewBox="0 0 100 100" aria-hidden="true">${art}</svg>`;
/** Кубик: угол, размер, поворот и точки [x, y] в долях. */
const cube = (x, y, a, turn, pips) => `<g transform="rotate(${turn} ${x + a / 2} ${y + a / 2})"><rect x="${x}" y="${y + a * 0.09}" width="${a}" height="${a}" rx="${a * 0.2}" ${fill('die-side')}/><rect x="${x}" y="${y}" width="${a}" height="${a}" rx="${a * 0.2}" ${fill('die')}/>${pips.map(([px, py]) => spot(x + a * px, y + a * py, a * 0.09, 'pip')).join('')}</g>`;
const leaf = (turn) => `<g transform="rotate(${turn} 50 44)"><path d="M50 44C30 34 26 10 41 8q7 0 9 7 2-7 9-7c15 2 11 26-9 36z" ${fill('green')}/><path d="M50 40V22" ${line('green-side', 3.5)}/></g>`;

const PICTURES = {
  purse: `${coin(33, 20)}${coin(55, 13)}${coin(69, 25)}${solid('M27 36h46c15 14 20 26 18 38-2 13-15 17-41 17S11 87 9 74c-2-12 3-24 18-38z', 'orange')}<path d="M25 37h50" ${line('orange-side', 9)}/>${spot(50, 65, 14, 'yellow')}<path d="M50 57v16M44 61h9q5 0 5 4t-5 4h-9" ${line('yellow-side', 4)}/>`,
  hole: `${solid('M14 8h72v44q0 32-36 38Q14 84 14 52z', 'blue')}<path d="M22 21h56" ${line('blue-side', 4)} stroke-dasharray="6 9"/>${shape('M36 58q14-12 28 0 7 14-14 19-21-5-14-19z', 'shade')}<path d="M34 55l5 5M50 50v6M66 55l-5 5M42 77l3-6M58 77l-3-6" ${line('blue-side', 3.5)}/>${coin(49, 70, 9)}${coin(66, 88, 9)}`,
  birthday: `${solid('M14 44h72v40q0 6-6 6H20q-6 0-6-6z', 'pink')}<rect x="8" y="30" width="84" height="19" rx="5" ${fill('pink-side')}/><rect x="8" y="28" width="84" height="18" rx="5" ${fill('pink')}/><path d="M50 29v60" ${line('yellow', 12)} stroke-linecap="butt"/><path d="M50 26C36 24 22 20 27 10s20 2 23 16c3-14 18-26 23-16s-9 14-23 16z" ${line('yellow', 7)}/>`,
  robin: `${shape('M66 40C70 22 82 8 96 3c0 18-8 32-24 41z', 'red')}<path d="M68 44C76 30 84 18 93 8" ${line('red-side', 3)}/>${solid('M4 66C22 60 30 48 38 34q8-12 22-6 12 6 17 22 5 9 19 12-10 18-44 20Q18 84 4 66z', 'green')}<path d="M27 58q24 12 53-2" ${line('green-side', 7)}/>`,
  rain: `${coin(26, 72, 9)}${coin(50, 84, 9)}${coin(74, 72, 9)}${solid('M24 56C6 56 3 34 20 31 20 11 46 4 55 20c13-9 30 1 26 16 16 2 15 20 0 20z', 'die')}${shine('M20 42q1-6 8-7', 4)}`,
  luck: `${cube(8, 26, 44, -12, [[0.27, 0.27], [0.73, 0.27], [0.27, 0.5], [0.73, 0.5], [0.27, 0.73], [0.73, 0.73]])}${cube(50, 40, 42, 14, [[0.27, 0.27], [0.73, 0.27], [0.5, 0.5], [0.27, 0.73], [0.73, 0.73]])}${shape('M70 4l4 9 10 1-7 7 2 10-9-5-9 5 2-10-7-7 10-1z', 'yellow')}`,
  charm: `<path d="M50 46q-2 28 14 46" ${line('green-side', 7)}/>${[0, 90, 180, 270].map(leaf).join('')}`,
  saving: `${shape('M30 80h12v14H30zM60 80h12v14H60z', 'pink-side')}${shape('M22 28l4-17 17 10z', 'pink-side')}${solid('M12 48c6-20 24-27 42-26 24 1 37 16 37 32 0 20-18 32-41 32-17 0-29-6-35-17H7q-4 0-4-4V54q0-5 5-5z', 'pink')}<path d="M48 27h20" ${line('pink-side', 5)}/>${coin(58, 9, 9)}${spot(30, 46, 4.2, 'pip')}<path d="M9 56v6" ${line('pink-side', 4)}/><path d="M90 52q9 0 7-9" ${line('pink-side', 4)}/>`,
  guess: `${cube(16, 18, 66, -8, [])}<path d="M37 41q1-11 13-11 12 1 12 11 0 8-7 11-5 2-5 8" ${line('pip', 7)}/>${spot(50, 71, 4.6, 'pip')}`,
  gather: `<path d="M74 22q9 8 9 20t-9 20M85 12q14 12 14 30T85 72" ${line('flash', 6)} opacity="0.75"/>${shape('M22 58h14l6 28q1 6-6 6h-3q-5 0-6-5z', 'red-side')}${solid('M8 34q-5 0-5 5v14q0 5 5 5h16l38 21V13L24 34z', 'red')}<path d="M24 34v24" ${line('red-side', 5)}/><ellipse cx="62" cy="46" rx="8" ry="33" ${fill('red-side')}/>`,
};
const OLD = { treat: 8, thief: 12, keys: 20, swap: 19, quake: 28, magnet: 30, wind: 24 }; // какая это картинка в «Найди пару»

export const pictureOf = (id) => (id in OLD ? draw(ICONS[OLD[id]]) : draw(PICTURES[id]));

/** Название карточки и что она делает; name — кто наступил, other — кого ещё касается. */
export const CARD_TEXTS = {
  purse: { title: () => t('Кошелёк на дороге'), text: () => t('А вокруг никого! Плюс 6 монет') },
  hole: { title: () => t('Дырка в кармане'), text: () => t('Минус 4 монеты. Зато идти легче') },
  birthday: { title: () => t('День рождения!'), text: () => t('Все дарят по 2 монеты') },
  treat: { title: () => t('Мороженое для всех'), text: ({ name }) => t('Угощает {name}: по монете за каждого', { name }) },
  robin: { title: () => t('Робин Гуд'), text: () => t('Берёт 5 монет у тех, кто богаче всех, и отдаёт тем, кто беднее') },
  rain: { title: () => t('Золотой дождь'), text: () => t('Подставляйте карманы: каждому по 3 монеты') },
  wind: { title: () => t('Попутный ветер'), text: () => t('Несёт на 3 клетки вперёд') },
  keys: { title: () => t('Ключи остались дома'), text: () => t('Придётся вернуться на 3 клетки') },
  swap: { title: () => t('Фокус-покус!'), text: ({ name, other }) => t('{name} и {other} меняются местами', { name, other }) },
  quake: { title: () => t('Гроза!'), text: () => t('Все бегут прятаться: 2 клетки назад') },
  luck: { title: () => t('Счастливый кубик'), text: () => t('В следующий ход кубиков будет два') },
  charm: { title: () => t('Клевер на удачу'), text: () => t('Следующая потеря монет не считается') },
  saving: { title: () => t('Копилка'), text: () => t('Брось кубик: сколько выпадет, столько монет внутри') },
  guess: { title: () => t('Чёт или нечет?'), text: () => t('Угадаешь — плюс 6 монет, а нет — минус 3') },
  magnet: { title: () => t('Магнит'), text: ({ other }) => t('Притягивает к тому, кто впереди: {other}', { other }) },
  thief: { title: () => t('Вороватый кот'), text: () => t('Стащит 4 монеты. Осталось решить, у кого') },
  gather: { title: () => t('Общий сбор!'), text: () => t('Перебивка для всех, прямо сейчас') },
};

export const COIN = `<svg class="coin" viewBox="0 0 40 40" aria-hidden="true">${spot(20, 22, 16, 'yellow-side')}${spot(20, 19, 16, 'yellow')}<circle cx="20" cy="19" r="10" ${line('yellow-side', 2.6)}/></svg>`;
