// Слова и числа Фаркла: одни и те же на общем телефоне, телевизоре и джойстике.

import { pickScore } from './game.js';

export const format = (n) => n.toLocaleString('ru-RU');

export const dicePhrase = (n) => `${n} ${n === 1 ? 'кубик' : n < 5 ? 'кубика' : 'кубиков'}`;

/** Кнопка: крупная надпись и мелкая под ней. Без надписи кнопки нет. */
export function fillKey(button, title, small = '', on = true) {
  const [big, sub] = button.children;
  big.textContent = title;
  sub.textContent = small;
  sub.hidden = !small;
  button.classList.toggle('sum', Boolean(small));
  button.disabled = !on;
  button.hidden = !title;
}

/** Строка из кусочков: текст, [выделенное] и { line: отдельная строка }. */
export function fillNote(box, parts) {
  box.textContent = '';
  for (const part of parts) {
    if (typeof part === 'string') {
      box.append(part);
      continue;
    }
    const el = document.createElement(Array.isArray(part) ? 'b' : 'em');
    el.textContent = Array.isArray(part) ? part[0] : part.line;
    box.append(el);
  }
}

/** Отмеченные кубики словами, для fillNote: «единица 100 + две пятёрки 100». */
export function sumUp(game) {
  const out = [];
  pickScore(game).parts.forEach(({ name, points }, i) => out.push(`${i ? ' + ' : ''}${name} `, [format(points)]));
  return out;
}

/** Строка наверху: до скольких играем или сколько надо побить в последнем круге. */
export function goalPhrase({ goal, last, phase, players }) {
  if (last === null || phase === 'over') return `до ${format(goal)}`;
  return `Последний круг: надо больше ${format(Math.max(...players.map((p) => p.score)))}`;
}

/** Кто победил: «Аня и Боря: 5 200». */
export const winPhrase = (game, best) => `${best.map((i) => game.players[i].name).join(' и ')}: ${format(game.players[best[0]].score)}`;
