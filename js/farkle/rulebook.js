// Лист с правилами.

import { ONE, PAIRS, SAME, STRAIGHT, THREE, TRIPLETS } from './rules.js';
import { face } from '../art.js';
import { format, t } from '../lang.js';

const row = (values, points) => {
  const dice = Array.from(String(values), Number);
  return `<tr><td><span class="faces" role="img" aria-label="${dice.join(', ')}">${dice.map(face).join('')}</span></td><td>${format(points)}</td></tr>`;
};

const FEW = [[1, ONE[1]], [5, ONE[5]], [111, THREE[1]], [222, THREE[2]]];
const MANY = [[3333, SAME[4]], [33333, SAME[5]], [333333, SAME[6]], [123456, STRAIGHT], [224466, PAIRS]];
const table = (rows) => `<table>${rows.map(([values, points]) => row(values, points)).join('')}</table>`;

/** Шпаргалка для телевизора: только очки, без слов. */
export const cheatSheet = () => table(FEW.concat([[666, THREE[6]]], MANY, [[222555, TRIPLETS]]));

export const rulebook = (goal) => `
  <h2>${t('Как играть')}</h2>
  <ol>
    <li>${t('В свой ход бросаешь шесть кубиков. Те, что приносят очки, откладываются сами.')}</li>
    <li>${t('Дальше выбор: забрать очки и передать ход или рискнуть и бросить оставшиеся кубики ещё раз. Для этого хватит коснуться самих кубиков.')}</li>
    <li>${t('Если в броске нет ни одного кубика с очками, это фаркл: всё набранное за ход сгорает.')}</li>
    <li>${t('Сыграли все шесть кубиков? Бросай их заново, очки копятся дальше.')}</li>
    <li>${t('Когда кто-то набрал {goal}, остальным даётся ещё по одному ходу. Побеждает самый большой счёт.', { goal: format(goal) })}</li>
  </ol>

  <h3>${t('Очки за один бросок')}</h3>
  ${table(FEW.concat([3, 4, 5, 6].map((n) => [n * 111, THREE[n]]), MANY, [[444466, PAIRS], [222555, TRIPLETS]]))}
  <p style="margin-top: 12px">${t('Четыре, пять и шесть одинаковых стоят так для любого числа. Кубики из разных бросков в одну комбинацию не складываются.')}</p>
`;
