// Сюрпризы: как называется каждая карточка, что на ней написано и нарисовано. Что она делает — в game.js.

import { pictureOf } from '../evening/cards.js';
import { t } from '../lang.js';
import { artOf, sign } from './signs.js';
import { line, shape, shine, solid } from '../marathon/icons.js';

const draw = (art) => `<svg viewBox="0 0 100 100" aria-hidden="true">${art}</svg>`;

const NEW = {
  lottery: `<g transform="rotate(-12 50 50)">${solid('M8 28h84v14a9 9 0 0 0 0 18v14H8V60a9 9 0 0 0 0-18z', 'pink')}<path d="M68 32v40" ${line('pink-side', 4)} stroke-dasharray="1 9"/>${shape('M38 34l5 11 12 1-9 8 3 12-11-6-11 6 3-12-9-8 12-1z', 'yellow')}<path d="M77 46v12" ${line('flash', 5)}/></g>`,
  dentist: `${solid('M22 12c10-6 18 2 28 2s18-8 28-2c14 8 12 28 6 42-5 12-5 36-14 36-10 0-7-28-20-28S40 90 30 90c-9 0-9-24-14-36-6-14-8-34 6-42z', 'die')}${shine('M24 30q1-8 8-9')}${shape('M74 60l4 9 9 4-9 4-4 9-4-9-9-4 9-4z', 'yellow')}`,
  roof: `${artOf('house')}${shape('M22 4c6 8 9 12 9 17a9 9 0 0 1-18 0c0-5 3-9 9-17zM84 22c5 7 8 11 8 15a8 8 0 0 1-16 0c0-4 3-8 8-15z', 'blue')}`,
};
/** Что взято у «Вечера игр», а что — у своих мест. */
const SAME = { purse: 'purse', hole: 'hole', birthday: 'birthday', robin: 'robin', rain: 'rain', start: 'wind', back: 'keys' };
const SIGNS = { treat: 'donuts', thief: 'cats', ride: 'taxi', wish: 'fountain', tour: 'rocket', stuck: 'lift', key: 'key', gift: 'house' };

export const pictureFor = (id) => (id in NEW ? draw(NEW[id]) : id in SAME ? pictureOf(SAME[id]) : sign(SIGNS[id]));

/** Название и что будет; name — кому выпало, other — кого ещё касается, sum — сколько стоит. */
export const CARD_TEXTS = {
  purse: { title: () => t('Кошелёк на дороге'), text: () => t('А вокруг никого! Плюс {n}', { n: 100 }) },
  lottery: { title: () => t('Лотерейный билет'), text: () => t('Впервые в жизни повезло! Плюс {n}', { n: 150 }) },
  birthday: { title: () => t('День рождения!'), text: () => t('Все дарят по {n}', { n: 30 }) },
  treat: { title: () => t('Пончики для всех'), text: ({ name }) => t('Угощает {name}: по {n} на каждого', { name, n: 20 }) },
  rain: { title: () => t('Золотой дождь'), text: () => t('Подставляйте карманы: каждому по {n}', { n: 50 }) },
  thief: { title: () => t('Вороватый кот'), text: ({ other }) => t('Утащит {n} у того, кто богаче всех: {other}', { n: 50, other }) },
  robin: { title: () => t('Робин Гуд'), text: () => t('Берёт {n} у самых богатых и отдаёт самым бедным', { n: 100 }) },
  hole: { title: () => t('Дырка в кармане'), text: () => t('Минус {n}. Зато идти легче', { n: 50 }) },
  dentist: { title: () => t('Зубной врач'), text: () => t('Минус {n}, зато какая улыбка', { n: 100 }) },
  roof: { title: () => t('Протекли крыши'), text: ({ sum }) => t('Ремонт — по {n} за дом. Итого {sum}', { n: 25, sum }) },
  start: { title: () => t('Попутный ветер'), text: () => t('Несёт прямо на старт') },
  ride: { title: () => t('Проездной'), text: () => t('Довезёт до ближайшего транспорта') },
  back: { title: () => t('Ключи остались дома'), text: () => t('Придётся вернуться на 3 клетки') },
  wish: { title: () => t('Монетка на счастье'), text: () => t('Скорее к фонтану!') },
  tour: { title: () => t('Экскурсия'), text: () => t('Едем смотреть на ракету') },
  stuck: { title: () => t('Лифт застрял!'), text: () => t('Поехали… и не доехали') },
  key: { title: () => t('Запасной ключ'), text: () => t('Откроет двери лифта, когда тот застрянет') },
  gift: { title: () => t('Строители ошиблись адресом'), text: () => t('Лишний дом — твой. Бесплатно!') },
};

