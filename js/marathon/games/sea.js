// Мини-игра «Морской бой»: корабль прячут у себя на телефоне, море общее. Стреляют все разом.

import { ranking, shuffle } from '../plan.js';
import { block, ring } from '../plane.js';
import { t } from '../../lang.js';

const DECKS = 3; // клеток в корабле
const HIDE = 14, AIM = 9; // секунд: спрятать корабль и прицелиться
const ROUNDS = 9;

/** Сколько клеток в море: чем больше игроков, тем просторнее. */
const size = (n) => (n < 3 ? [5, 5] : n < 5 ? [7, 5] : n < 7 ? [8, 6] : [9, 7]);
/** Сколько выстрелов в этом раунде. */
const shots = (round, n) => Math.min(4, Math.ceil(round / 2) + (n < 4 ? 1 : 0));

/** Клетки корабля, который начинается в [x, y]. down — стоит вертикально. */
const cellsOf = ([x, y, down], cols) => Array.from({ length: DECKS }, (_, k) => (y + (down ? k : 0)) * cols + x + (down ? 0 : k));
/** Подвинуть корабль, чтобы он весь был в море. */
const inside = ([x, y, down], cols, rows) => [Math.max(0, Math.min(x, cols - (down ? 1 : DECKS))), Math.max(0, Math.min(y, rows - (down ? DECKS : 1))), down ? 1 : 0];

export const sea = {
  id: 'sea',
  title: () => t('Морской бой'),
  rule: () => t('Спрячь свой корабль на телефоне. Море на всех одно, и стреляют все разом. Кто дольше останется на плаву, тот и победил'),
  how: () => t('Поставь корабль, а потом выбирай клетки, куда стрелять. С каждым раундом выстрелов больше'),
  more: () => [t('В корабле три клетки. Подбили все — утонул, но стрелять можно и дальше, по одному разу за залп.')],

  tv(scene) {
    const { players, n } = scene;
    const [cols, rows] = size(n), total = cols * rows;
    const plane = scene.plane({ w: cols, d: rows, edge: 0.35, high: 0.6, rect: () => scene.field({ side: 10, top: 5, bottom: 14 }) });
    const marks = Array(total).fill(''); // '' — не стреляли, 'o' — мимо, цвет — чью палубу подбили
    const wave = (x, z) => plane.line([[x, z], [x + 0.12, z - 0.08], [x + 0.24, z]]);
    function water(mark, c) {
      const x = c % cols, z = Math.floor(c / cols);
      if (mark && mark !== 'o') return `${plane.tile(block(x + 0.08, z + 0.08, x + 0.92, z + 0.88, 0.16), mark, 0.08)}<path d="${plane.shape(ring(x + 0.5, z + 0.48, 0.2, 16))}" fill="var(--${mark}-side)"/>`;
      return `<path d="${plane.shape(block(x + 0.04, z + 0.04, x + 0.96, z + 0.96, 0.12))}" fill="var(--blue-side)" opacity="${mark ? 0.45 : 1}"/>${mark
        ? `<path d="${plane.shape(ring(x + 0.5, z + 0.5, 0.13, 16))}" fill="var(--die-side)"/>`
        : `<path d="${wave(x + 0.24, z + 0.42)}${wave(x + 0.5, z + 0.68)}" fill="none" stroke="var(--blue)" stroke-width="${(plane.cell * 0.045).toFixed(1)}" stroke-linecap="round" stroke-linejoin="round" opacity="0.55"/>`}`;
    }
    const paint = () => plane.draw(() => `${plane.slab(0.5)}${marks.map((mark, c) => `<g class="water">${water(mark, c)}</g>`).join('')}`);
    /** Перерисовать одну клетку: всё поле телевизор рисовал бы заметно дольше. */
    const repaint = (c) => (plane.root.querySelectorAll('.water')[c].innerHTML = water(marks[c], c));

    const ships = players.map(() => inside([scene.int(0, cols - 1), scene.int(0, rows - 1), scene.int(0, 1)], cols, rows));
    const ready = players.map(() => false);
    const decks = (i) => cellsOf(ships[i], cols);
    const hp = (i) => decks(i).filter((c) => !marks[c]).length;
    const hits = players.map(() => 0), sunk = players.map(() => 0);
    let aims = players.map(() => []);
    let stage = 'hide';
    let round = 0;
    paint();

    // Ядра: летят от плиток игроков.
    const balls = players.map((one) => Array.from({ length: 4 }, () => {
      const man = plane.figure([{ shape: 'ball', color: one.hue, size: 0.42 }]);
      man.put(0, 0, 0, { fade: 0 });
      return man;
    }));

    const show = (i, mood = '') => scene.seat(i, sunk[i] ? '–' : '●'.repeat(hp(i)), sunk[i] ? 'out' : mood);

    function aim() {
      round++;
      stage = 'aim';
      aims = players.map(() => []);
      players.forEach(({ i }) => show(i));
      scene.timer(AIM, fire);
      scene.changed();
    }

    /** Одно ядро: дугой от плитки игрока до клетки. */
    const throwBall = (man, i, c) => new Promise((done) => {
      const x0 = cols / 2 + (i - (n - 1) / 2) * (cols / n), z0 = rows + 0.9, x1 = (c % cols) + 0.5, z1 = Math.floor(c / cols) + 0.5, start = performance.now(), time = 620;
      (function step() {
        const u = Math.min(1, (performance.now() - start) / time);
        man.put(x0 + (x1 - x0) * u, z0 + (z1 - z0) * u, 0.2 + 10 * u * (1 - u), { fade: u < 1 ? 1 : 0 });
        if (u < 1) requestAnimationFrame(step);
        else done();
      })();
    });

    async function fire() {
      if (stage !== 'aim') return;
      stage = 'fire';
      scene.calmFuse();
      scene.changed();
      players.forEach(({ i }) => show(i));
      const list = shuffle([].concat(...players.map(({ i }) => aims[i].map((c, k) => ({ i, c, k })))));
      const alive = players.filter(({ i }) => !sunk[i]).map(({ i }) => i);
      scene.sound.go();
      await Promise.all(list.map(({ i, c, k }, at) => scene.wait(at * Math.min(130, 1500 / list.length)).then(() => {
        scene.sound.whoosh(0.09);
        return throwBall(balls[i][k], i, c);
      }).then(() => land(i, c))));
      await scene.wait(500);
      // Все, кто утонул в этом залпе, делят одно место.
      const lost = alive.filter((i) => !hp(i));
      lost.forEach((i) => {
        sunk[i] = round;
        show(i);
        scene.tell(i, { sunk: 1 });
        scene.sound.fall();
      });
      scene.changed();
      await scene.wait(lost.length ? 1100 : 500);
      const left = players.filter(({ i }) => !sunk[i]).length;
      if (left > 1 && round < ROUNDS && marks.some((mark) => !mark)) aim();
      else over();
    }

    function land(i, c) {
      const { x, y } = plane.spot((c % cols) + 0.5, Math.floor(c / cols) + 0.5, 0.2), pan = scene.pan(x);
      const victims = players.filter((one) => one.i !== i && decks(one.i).includes(c)).map((one) => one.i);
      const first = !marks[c];
      if (victims.length) {
        hits[i] += victims.length;
        if (first) marks[c] = players[victims[0]].hue;
        scene.fx.pop(x, y, { count: 24, power: 0.6, life: 1.1 });
        scene.sound.eat(pan);
        victims.forEach((one) => {
          show(one);
          scene.tell(one, { hit: 1 });
        });
      } else {
        if (first) marks[c] = 'o';
        scene.sound.land(pan);
      }
      if (first) repaint(c);
    }

    function over() {
      const score = players.map(({ i }) => (sunk[i] ? sunk[i] * 50 : 10000 + hp(i) * 500) + Math.min(hits[i], 40));
      const top = Math.max(...score);
      players.forEach(({ i }) => score[i] === top && scene.seat(i, undefined, 'lead'));
      scene.sound.six();
      scene.after(1500, () => scene.finish(ranking(score)));
    }

    return {
      start() {
        players.forEach(({ i }) => show(i));
        scene.timer(HIDE, aim);
        scene.changed();
      },
      act(i, what) {
        if (what.do === 'ship' && stage === 'hide' && Array.isArray(what.place)) {
          ships[i] = inside([0, 1, 2].map((k) => what.place[k] || 0), cols, rows);
          ready[i] = Boolean(what.ready);
          show(i, ready[i] ? 'done' : '');
          if (ready[i]) scene.sound.mark(true, 1);
          scene.changed();
          if (players.every((one) => ready[one.i] || !one.on) && scene.left > 0.9) scene.timer(0.9, aim);
        } else if (what.do === 'aim' && stage === 'aim' && Array.isArray(what.list)) {
          const most = sunk[i] ? 1 : shots(round, n), mine = decks(i);
          aims[i] = Array.from(new Set(what.list)).filter((c) => c >= 0 && c < total && !marks[c] && !mine.includes(c)).slice(0, most);
          show(i, aims[i].length === most ? 'done' : '');
          if (aims[i].length === most) scene.sound.mark(true, 1);
          if (players.every((one) => !one.on || aims[one.i].length >= (sunk[one.i] ? 1 : shots(round, n))) && scene.left > 1.5) scene.timer(1.5, fire);
        }
      },
      state: () => ({ cols, rows, stage, round, most: shots(round, n), marks, sunk }),
      own: (i) => ({ ship: ships[i], ready: ready[i] }),
    };
  },

  pad(key) {
    let mini = null;
    let ship = null;
    let sure = false;
    let picks = [];
    let round = 0;
    let cells = [];
    let done = null;

    /** Клетки квадратные и такие крупные, как позволяет экран. */
    function layout() {
      if (!mini || !cells.length) return;
      const { cols, rows } = mini, [waters] = key.root.children, gap = 4, edge = 16;
      const wide = key.root.clientWidth, tall = key.root.clientHeight - (done.hidden ? 0 : done.offsetHeight + 24);
      const cell = Math.floor(Math.min((wide - edge - gap * (cols - 1)) / cols, (tall - edge - gap * (rows - 1)) / rows));
      waters.style.width = `${cell * cols + gap * (cols - 1) + edge}px`;
    }

    function build() {
      const { cols, rows } = mini;
      key.root.innerHTML = `<div class="waters">${'<button><i></i></button>'.repeat(cols * rows)}</div><button class="key white bidkey"><b></b></button>`;
      key.root.firstElementChild.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
      cells = Array.from(key.root.children[0].children);
      done = key.root.children[1];
      cells.forEach((el, c) => el.addEventListener('pointerdown', () => tap(c)));
      done.addEventListener('click', () => {
        sure = true;
        key.act({ do: 'ship', place: ship, ready: true });
        paint();
      });
    }

    function tap(c) {
      const { cols, rows, stage, marks, most, sunk } = mini;
      if (stage === 'hide' && !sure) {
        const mine = cellsOf(ship, cols), [x, y, down] = ship;
        // Коснулся корабля — он поворачивается, коснулся моря — плывёт туда.
        ship = mine.includes(c) ? inside([x, y, down ? 0 : 1], cols, rows) : inside([c % cols, Math.floor(c / cols), down], cols, rows);
        key.act({ do: 'ship', place: ship });
        key.sound.mark(true, 1);
        paint();
      } else if (stage === 'aim') {
        if (marks[c] || cellsOf(ship, cols).includes(c)) return;
        const many = sunk[key.i] ? 1 : most;
        if (picks.includes(c)) picks = picks.filter((one) => one !== c);
        else picks = picks.concat(c).slice(-many);
        key.act({ do: 'aim', list: picks });
        key.sound.mark(picks.includes(c), picks.length);
        key.buzz(15);
        paint();
      }
    }

    function paint() {
      const mine = cellsOf(ship, mini.cols), hue = key.hues[key.i];
      cells.forEach((el, c) => {
        const mark = mini.marks[c], own = mine.includes(c);
        el.className = [own ? 'own' : '', mark ? (own ? 'hurt' : mark === 'o' ? 'miss' : 'hit') : '', picks.includes(c) ? 'pick' : ''].join(' ');
        const deck = mark && mark !== 'o' ? mark : own ? hue : 'blue-side';
        el.style.setProperty('--deck', `var(--${deck})`);
        el.style.setProperty('--paint', `url(#paint-${deck})`);
      });
      done.hidden = mini.stage !== 'hide';
      done.firstElementChild.textContent = sure ? t('Корабль спрятан') : t('Спрятать здесь');
      done.disabled = sure;
      key.root.classList.toggle('wait', mini.stage === 'fire' || (mini.stage === 'hide' && sure));
      layout();
    }

    return {
      layout,
      show(next, own) {
        if (!next || !own.ship) return;
        const fresh = !mini;
        mini = next;
        if (fresh) build();
        if (!ship || mini.stage !== 'hide') ship = own.ship;
        sure = sure || own.ready;
        if (mini.round !== round) {
          round = mini.round;
          picks = [];
          key.buzz(30);
        }
        if (mini.stage === 'fire') picks = [];
        const many = mini.sunk[key.i] ? 1 : mini.most;
        if (mini.stage === 'hide') key.say(t('Спрячь корабль'), t('Нажми на него ещё раз — повернётся'));
        else if (mini.stage === 'aim') key.say(mini.sunk[key.i] ? t('На дне, но стреляй!') : t('Куда стреляешь?'), t('Выстрелов: {n}', { n: many }));
        else key.say(t('Огонь!'), t('Смотри на телевизор'));
        paint();
      },
      tell({ sunk }) {
        key.buzz(sunk ? [80, 50, 80, 50, 200] : [80, 40, 80]);
      },
    };
  },
};
