// Гонка до победы на телефоне: строка на игрока, а полоска в ней — сколько он уже прошёл.
// Светлый кусочек впереди — то, что сейчас на кону.

import { count } from '../motion.js';
import { format } from './words.js';

export function createRace(box, { calm }) {
  let rows = []; // строки по номеру игрока: они не исчезают, а меняются местами

  function makeRow() {
    const li = document.createElement('li');
    li.innerHTML = '<span></span><i></i><b></b><div class="way"><div></div><div></div></div>';
    return li;
  }

  return {
    /**
     * list — игроки в том порядке, в каком их показать: { i, name, score, stake, note,
     * active, me, lost }; goal — сколько очков в полной полоске.
     */
    show(list, goal) {
      if (rows.length !== list.length) {
        box.textContent = '';
        rows = list.map(makeRow);
      }
      const order = list.map(({ i }) => rows[i]);
      const moved = order.some((row, k) => box.children[k] !== row);
      const before = moved ? rows.map((row) => (row.parentNode ? row.offsetTop : null)) : [];
      if (moved) order.forEach((row) => box.append(row));

      list.forEach(({ i, name, score, stake = 0, note = '', active, me, lost }) => {
        const row = rows[i], [title, extra, points, way] = row.children;
        row.className = `row${active ? ' active' : ''}${me ? ' me' : ''}${lost ? ' lost' : ''}`;
        title.textContent = name;
        extra.textContent = stake ? `+${format(stake)}` : note;
        extra.className = stake ? 'plus' : '';
        const was = Number(row.dataset.score || 0);
        if (was !== score || !points.textContent) {
          row.dataset.score = score;
          count(points, points.textContent ? was : score, score, format);
        }
        const [done, risk] = way.children;
        done.style.width = `${Math.min(100, (score / goal) * 100)}%`;
        risk.style.width = `${Math.min(100, ((score + stake) / goal) * 100)}%`;
      });

      if (!moved || calm) return;
      rows.forEach((row, i) => {
        const shift = before[i] === null ? 0 : before[i] - row.offsetTop;
        if (shift) row.animate([{ transform: `translateY(${shift}px)` }, { transform: 'translateY(0)' }], { duration: 380, easing: 'cubic-bezier(0.3, 0.9, 0.3, 1)' });
      });
    },
  };
}
