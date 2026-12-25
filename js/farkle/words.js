// Слова и числа Фаркла: одни и те же на общем телефоне, телевизоре и джойстике.

import { face } from '../art.js';
import { format, plural, t } from '../lang.js';
import { pickScore } from './game.js';

const COMBOS = { straight: () => t('стрит'), pairs: () => t('три пары'), triplets: () => t('три и три') };

export const dicePhrase = (n) => plural('{n} кубик|{n} кубика|{n} кубиков', n);

/** Кнопка: крупная надпись и мелкая под ней. Без надписи кнопки нет. */
export function fillKey(button, title, small = '', on = true) {
  const [big, sub] = button.children;
  big.textContent = title;
  sub.textContent = small;
  sub.hidden = !small;
  button.classList.toggle('sum', Boolean(small));
  button.classList.toggle('long', !small && title.length > 11);
  button.disabled = !on;
  button.hidden = !title;
}

/**
 * Строка из кусочков: текст, [выделенное], { dice: [5, 5] } — маленькие кубики и
 * { line: отдельная строка }.
 */
export function fillNote(box, parts) {
  box.textContent = '';
  for (const part of parts) {
    if (typeof part === 'string') {
      box.append(part);
      continue;
    }
    const el = document.createElement(Array.isArray(part) ? 'b' : part.dice ? 'span' : 'em');
    if (part.dice) {
      el.className = 'faces';
      el.innerHTML = part.dice.map(face).join('');
      el.setAttribute('role', 'img');
      el.setAttribute('aria-label', part.dice.join(', '));
    } else el.textContent = Array.isArray(part) ? part[0] : part.line;
    box.append(el);
  }
}

/** Что принёс последний бросок, для fillNote: кубик 100 + два кубика 100. */
export function sumUp(game) {
  const out = [];
  pickScore(game).parts.forEach(({ dice, combo, points }, i) => {
    if (i) out.push(' + ');
    out.push(combo ? COMBOS[combo]() : { dice }, ' ', [format(points)]);
  });
  return out;
}

/** Чем закончился прошлый ход, для fillNote: «Аня: +350». */
export function eventPhrase(event, players) {
  if (!event) return [];
  const { who, what, points } = event;
  return [`${players[who].name}: `, [what === 'take' ? `+${format(points)}` : what === 'bust' ? t('фаркл') : t('пропуск хода')]];
}

/** Строка наверху: до скольких играем или сколько надо побить в последнем круге. */
export function goalPhrase({ goal, last, phase, players }) {
  if (last === null || phase === 'over') return t('до {goal}', { goal: format(goal) });
  return t('Последний круг: надо больше {points}', { points: format(Math.max(...players.map((p) => p.score))) });
}

/** Подпись под числом фарклов. */
export const bustsPhrase = (n) => plural('фаркл|фаркла|фарклов', n);

/** Чем обернулся фаркл. */
export const bustPhrase = ({ bank }) => (bank ? t('Сгорело {points}', { points: format(bank) }) : t('Ни одного кубика с очками'));

/** Кто победил: «Аня, Боря: 5 200». */
export const winPhrase = (game, best) => `${best.map((i) => game.players[i].name).join(', ')}: ${format(game.players[best[0]].score)}`;
