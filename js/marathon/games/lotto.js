// Мини-игра «Лото»: карточка в телефоне, бочонки на телевизоре. Проспал своё число — вместо него придёт другое.

import { fit, ranking, shuffle } from '../plan.js';
import { block } from '../plane.js';
import { format, t } from '../../lang.js';

const SIDE = 3; // карточка 3 × 3
const GAP = [2600, 1550]; // мс между бочонками: в начале и под конец
const ROOM = 3; // бочонков на столе
const LATE = 650; // мс: нажатие могло задержаться в пути
const BLOCK = 2000; // мс: столько нельзя нажимать после ошибки

export const lotto = {
  id: 'lotto',
  title: () => t('Лото'),
  rule: () => t('На стол выкатываются бочонки. Есть такое число — отмечай, пока бочонок не укатился. Кто первым закроет карточку, тот и победил'),
  how: () => t('Нажимай на свои числа, когда они выпали. Проспишь — вместо числа придёт новое, ошибёшься — карточка замрёт'),
  more: () => [t('Как только кто-то закрыл карточку, игра кончилась. Остальных расставит число закрытых клеток.')],

  tv(scene) {
    const { players, n } = scene;
    const POOL = fit(n, 20, 24, 30); // чисел в мешке
    const W = 11, D = 3.5;
    const plane = scene.plane({ w: W, d: D, edge: 0.3, high: 1.4, rect: () => scene.field({ side: 20, top: 9, bottom: 32 }) });
    plane.draw(() => `${plane.slab(0.8)}<path d="${plane.shape(block(0.2, 0.35, W - 0.2, D - 0.35, 0.7))}" fill="var(--plum)"/>`);
    const spots = [W - 1.9, W / 2 + 0.2, 2.1]; // новый бочонок справа, старый слева
    const bag = shuffle(Array.from({ length: POOL }, (_, i) => i + 1));
    const cards = players.map(() => shuffle(Array.from({ length: POOL }, (_, i) => i + 1)).slice(0, SIDE * SIDE).map((num) => ({ num, done: false })));
    const count = (i) => cards[i].filter(({ done }) => done).length;
    const grids = scene.aloft(() => `<span class="mini">${'<i></i>'.repeat(SIDE * SIDE)}</span>`).map((el) => el.firstElementChild);
    const blocked = players.map(() => 0);
    const barrels = []; // на столе: { num, man, at, x }
    let drawn = 0;
    let live = false;
    let last = players.map(() => 0); // когда закрыли последнее число

    const show = (i) => {
      scene.seat(i, `${count(i)} / ${SIDE * SIDE}`);
      cards[i].forEach(({ done }, k) => (grids[i].children[k].className = done ? 'on' : ''));
    };

    function roll() {
      if (!live) return;
      if (drawn >= bag.length) {
        scene.after(LATE + 1200, stop);
        return;
      }
      const num = bag[drawn++];
      const man = plane.figure([{ shape: 'barrel', color: 'citron', size: 1.7 }]);
      const label = man.badge(`<b>${num}</b>`, 1.68);
      label.className = 'badge num';
      barrels.unshift({ num, man, at: -1, x: W + 2.2, up: 0, turn: 0 });
      barrels.forEach((one) => one.at++);
      barrels.filter((one) => one.at >= ROOM && !one.gone).forEach(leave);
      scene.sound.thud(0.55, 0.4);
      scene.after(260, () => scene.sound.tick(0.7, 0));
      scene.changed();
      const k = Math.min(1, drawn / (POOL * 0.8));
      scene.after(GAP[0] + (GAP[1] - GAP[0]) * k, roll);
    }

    /** Бочонок укатился: кто не отметил число, тот его проспал. */
    function leave(one) {
      one.gone = true;
      scene.after(LATE, () => {
        if (!live) return;
        players.forEach(({ i }) => {
          const cell = cards[i].find(({ num, done }) => num === one.num && !done);
          if (!cell) return;
          const mine = cards[i].map(({ num }) => num), rest = bag.slice(drawn).filter((num) => !mine.includes(num));
          if (!rest.length) return;
          cell.num = scene.pick(rest);
          scene.tell(i, { slept: one.num });
        });
        barrels.splice(barrels.indexOf(one), 1);
        plane.drop(one.man);
        scene.changed();
      });
    }

    function stop() {
      if (!live) return;
      live = false;
      scene.changed();
      const full = players.map(({ i }) => count(i));
      // Закрыли поровну — выше тот, кто успел раньше.
      const score = full.map((many, i) => (many === SIDE * SIDE ? 1e15 - last[i] : many));
      const places = ranking(score, full.some(Boolean));
      places.forEach((place, i) => place === 1 && scene.seat(i, undefined, 'lead'));
      scene.sound.six();
      scene.after(1700, () => scene.finish(places));
    }

    return {
      start() {
        live = true;
        players.forEach(({ i }) => show(i));
        scene.changed();
        scene.after(1400, roll);
      },
      act(i, { do: what, num, time }) {
        if (what !== 'mark' || !live || Date.now() < blocked[i]) return;
        const cell = cards[i].find((one) => one.num === num);
        if (!cell || cell.done) return;
        if (!barrels.some((one) => one.num === num)) {
          blocked[i] = Date.now() + BLOCK - 300;
          scene.seat(i, undefined, 'out');
          scene.after(BLOCK, () => live && scene.seat(i, undefined, ''));
          return;
        }
        cell.done = true;
        last[i] = Number(time) || Date.now();
        show(i);
        scene.sound.coin(scene.pan(scene.center(grids[i].getBoundingClientRect()).x), count(i) - 1);
        scene.changed();
        if (count(i) < SIDE * SIDE) return;
        const { x, y } = scene.center(grids[i].getBoundingClientRect());
        scene.fx.pop(x, y, { count: 44 });
        // Чуть подождём: вдруг кто-то закрыл карточку раньше, а весть ещё в пути.
        scene.after(500, stop);
      },
      frame(passed) {
        barrels.forEach((one) => {
          const to = one.gone ? -3 : spots[one.at], step = (to - one.x) * (1 - Math.exp(-passed * (one.gone ? 3 : 7)));
          one.x += step;
          const fall = one.gone && one.x < -0.2 ? Math.min(1, (-0.2 - one.x) / 1.6) : 0;
          one.man.put(one.x, D / 2, -1.2 * fall, { grow: one.at === 0 ? 1.12 : 1, fade: one.gone ? 1 - fall : 1, turn: scene.clamp(step * 1.2, -0.25, 0.25) });
        });
      },
      state: () => ({ live, open: barrels.map(({ num }) => num) }),
      own: (i) => ({ card: cards[i].map(({ num, done }) => (done ? -num : num)) }),
    };
  },

  pad(key) {
    key.root.innerHTML = `<div class="grid three">${'<button class="key"><b></b></button>'.repeat(SIDE * SIDE)}</div>`;
    const [grid] = key.root.children, keys = Array.from(grid.children);
    let card = []; // минус — уже закрыто
    let open = [];
    let live = true; // карточку ещё никто не закрыл
    let frozen = 0;
    let marked = new Set(); // отметили сами, а телевизор ещё не ответил

    const paint = () => keys.forEach((button, k) => {
      const num = card[k], done = num < 0 || marked.has(num);
      button.firstElementChild.textContent = format(Math.abs(num));
      button.setAttribute('aria-pressed', String(done));
    });

    keys.forEach((button, k) => button.addEventListener('pointerdown', () => {
      const num = card[k];
      if (!live || !num || num < 0 || marked.has(num) || Date.now() < frozen) return;
      key.act({ do: 'mark', num });
      if (open.includes(num)) {
        marked.add(num);
        key.sound.mark(true, Math.min(6, card.filter((one) => one < 0).length + 1));
        key.buzz(25);
        paint();
        return;
      }
      frozen = Date.now() + BLOCK;
      grid.classList.add('frozen');
      key.sound.wrong();
      key.buzz([60, 40, 60]);
      key.say(t('Такого не было!'), t('Подожди немного'));
      setTimeout(() => {
        grid.classList.remove('frozen');
        say();
      }, BLOCK);
    }));

    function say() {
      const done = t('Закрыто: {n} из {all}', { n: card.filter((num) => num < 0 || marked.has(num)).length, all: SIDE * SIDE });
      if (!live) key.rest(t('Смотри на телевизор'), done);
      else if (Date.now() >= frozen) key.say(done, t('Следи за бочонками'));
    }

    return {
      show(mini, own) {
        if (!mini || !own.card) return;
        ({ open, live } = mini);
        if (String(card) !== String(own.card)) {
          own.card.forEach((num, k) => {
            if (card.length && Math.abs(num) !== Math.abs(card[k])) keys[k].animate([{ transform: 'scaleX(0)' }, { transform: 'none' }], 260);
          });
          card = own.card;
          marked = new Set(Array.from(marked).filter((num) => card.includes(num)));
        }
        if (!live) marked.clear(); // не успели: телевизор эти числа уже не засчитает
        paint();
        say();
      },
      tell({ slept }) {
        if (!slept || !live) return;
        key.buzz([40, 40, 100]);
        key.sound.wrong();
        key.say(t('Число {n} укатилось!', { n: slept }), t('Вместо него новое'));
      },
    };
  },
};
