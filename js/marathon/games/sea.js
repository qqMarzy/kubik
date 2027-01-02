// Мини-игра «Морской бой»: корабли прячут у себя на телефоне, море общее. Стреляют все разом, а один раз за игру
// корабль может уйти: «Полный ход».

import { touch } from '../keys.js';
import { fit, ranking, shuffle } from '../plan.js';
import { block, ring } from '../plane.js';
import { t } from '../../lang.js';

const HIDE = 22, AIM = 10; // секунд: расставить корабли и прицелиться
const ROUNDS = 9;
const STEAM = 2; // на столько клеток уходит корабль полным ходом

/** Сколько клеток в море и сколько палуб у каждого корабля. */
const size = (n) => fit(n, [8, 8], [10, 8], [10, 9]);
const fleetFor = (n) => (n < 3 ? [3, 3, 2] : [3, 2]);
/** Сколько выстрелов в этом раунде: вместе все успевают обстрелять море раундов за семь. */
const shots = (round, n) => (n < 4 ? Math.min(6, 2 + Math.floor(round / 2)) : n < 5 ? Math.min(5, 2 + Math.floor((round - 1) / 2)) : Math.min(4, 1 + Math.floor((n < 7 ? round : round - 1) / 2)));

/** Клетки корабля длиной long, который начинается в [x, y]. down — стоит вертикально. */
const cellsOf = ([x, y, down], long, cols) => Array.from({ length: long }, (_, k) => (y + (down ? k : 0)) * cols + x + (down ? 0 : k));
/** Подвинуть корабль, чтобы он весь был в море. */
const inside = ([x, y, down], long, cols, rows) => [Math.max(0, Math.min(x, cols - (down ? 1 : long))), Math.max(0, Math.min(y, rows - (down ? long : 1))), down ? 1 : 0];
/** Не стоят ли корабли друг на друге. */
function apart(ships, fleet, cols) {
  const all = [].concat(...ships.map((ship, k) => cellsOf(ship, fleet[k], cols)));
  return new Set(all).size === all.length;
}
/** Расставить корабли как попало. */
function scatter(fleet, cols, rows) {
  const any = (n) => Math.floor(Math.random() * n);
  let ships;
  do ships = fleet.map((long) => inside([any(cols), any(rows), any(2)], long, cols, rows));
  while (!apart(ships, fleet, cols));
  return ships;
}
/** Может ли корабль k уйти в [x, y]: недалеко, не на свой же и не туда, где уже стреляли. */
function steams(ships, k, [x, y], { fleet, cols, rows, marks }) {
  const [x0, y0, down] = ships[k], far = Math.abs(x - x0) + Math.abs(y - y0), to = inside([x, y, down], fleet[k], cols, rows);
  if (!far || far > STEAM || to[0] !== x || to[1] !== y) return false;
  return apart(ships.map((ship, n) => (n === k ? to : ship)), fleet, cols) && cellsOf(to, fleet[k], cols).every((c) => !marks[c]);
}

export const sea = {
  id: 'sea',
  title: () => t('Морской бой'),
  rule: () => t('Спрячь свои корабли на телефоне. Море на всех одно, и стреляют все разом. Кто дольше останется на плаву, тот и победил'),
  how: () => t('Перетащи корабли пальцем, нажми на корабль — повернётся. Потом выбирай, куда стрелять: с каждым разом выстрелов больше'),
  more: () => [
    t('Подбили все палубы — корабль утонул. Остались без кораблей — стрелять можно и дальше, по одному разу за залп.'),
    t('Полный ход: один раз за игру можно сдвинуть корабль на клетку или две, даже подбитый. Туда, где уже стреляли, не уйти.'),
  ],

  tv(scene) {
    const { players, n } = scene;
    const [cols, rows] = size(n), total = cols * rows, fleet = fleetFor(n);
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

    const ships = players.map(() => scatter(fleet, cols, rows));
    const hurt = players.map(() => fleet.map((long) => Array(long).fill(false))); // какие палубы подбиты: они уходят вместе с кораблём
    const ready = players.map(() => false), steamed = players.map(() => false);
    const decks = (i) => [].concat(...ships[i].map((ship, k) => cellsOf(ship, fleet[k], cols)));
    const hp = (i) => hurt[i].reduce((sum, list) => sum + list.filter((bad) => !bad).length, 0);
    const hits = players.map(() => 0), sunk = players.map(() => 0);
    let aims = players.map(() => []);
    let stage = 'hide';
    let round = 0;
    paint();

    // Ядра: летят от плиток игроков.
    const balls = players.map((one) => Array.from({ length: shots(ROUNDS, n) }, () => {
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
      const list = shuffle([].concat(...players.map(({ i }) => aims[i].filter((c) => !decks(i).includes(c)).map((c, k) => ({ i, c, k })))));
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
        victims.forEach((one) => ships[one].forEach((ship, k) => {
          const deck = cellsOf(ship, fleet[k], cols).indexOf(c);
          if (deck < 0 || hurt[one][k][deck]) return;
          hurt[one][k][deck] = true;
          hits[i]++;
        }));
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
        if (what.do === 'ship' && stage === 'hide' && Array.isArray(what.list) && what.list.length === fleet.length * 3) {
          const next = fleet.map((long, k) => inside(what.list.slice(k * 3, k * 3 + 3), long, cols, rows));
          if (apart(next, fleet, cols)) ships[i] = next;
          ready[i] = Boolean(what.ready);
          show(i, ready[i] ? 'done' : '');
          if (ready[i]) scene.sound.mark(true, 1);
          scene.changed();
          if (players.every((one) => ready[one.i] || !one.on) && scene.left > 0.9) scene.timer(0.9, aim);
        } else if (what.do === 'steam' && stage === 'aim' && !steamed[i] && Array.isArray(what.place)) {
          const [k, x, y] = what.place;
          if (!fleet[k] || hurt[i][k].every(Boolean) || !steams(ships[i], k, [x, y], { fleet, cols, rows, marks })) return;
          ships[i][k] = [x, y, ships[i][k][2]];
          steamed[i] = true;
          const seat = scene.seat(i);
          if (seat) scene.float(scene.center(seat.getBoundingClientRect()), t('Полный ход!'), true);
          scene.sound.next();
          scene.changed();
        } else if (what.do === 'aim' && stage === 'aim' && Array.isArray(what.list)) {
          const most = sunk[i] ? 1 : shots(round, n), mine = decks(i);
          aims[i] = Array.from(new Set(what.list)).filter((c) => c >= 0 && c < total && !marks[c] && !mine.includes(c)).slice(0, most);
          show(i, aims[i].length === most ? 'done' : '');
          if (aims[i].length === most) scene.sound.mark(true, 1);
          if (players.every((one) => !one.on || aims[one.i].length >= (sunk[one.i] ? 1 : shots(round, n))) && scene.left > 1.5) scene.timer(1.5, fire);
        }
      },
      state: () => ({ cols, rows, fleet, stage, round, most: shots(round, n), marks, sunk }),
      own: (i) => ({ ships: ships[i], hurt: hurt[i], ready: ready[i], steamed: steamed[i] }),
    };
  },

  pad(key) {
    let mini = null;
    let ships = null;
    let hurt = [];
    let sure = false;
    let steamed = false;
    let picks = [];
    let round = 0;
    let cells = [];
    let drag = null; // корабль под пальцем: { k, dx, dy, to, moved, good }

    const mineAt = (c) => ships.findIndex((ship, k) => cellsOf(ship, mini.fleet[k], mini.cols).includes(c));
    const many = () => (mini.sunk[key.i] ? 1 : mini.most);
    const tellShips = () => key.act({ do: 'ship', list: [].concat(...ships), ready: sure });

    /** Клетки квадратные и такие крупные, как позволяет экран. */
    function layout() {
      if (!mini || !cells.length) return;
      const { cols, rows } = mini, [waters, foot] = key.root.children, gap = 3, edge = 12;
      const beside = getComputedStyle(key.root).flexDirection === 'row'; // телефон боком: кнопки справа от моря, а не под ним
      const wide = key.root.clientWidth - (beside ? foot.offsetWidth + 14 : 0), tall = key.root.clientHeight - (beside ? 0 : foot.offsetHeight + 14);
      const cell = Math.floor(Math.min((wide - edge - gap * (cols - 1)) / cols, (tall - edge - gap * (rows - 1)) / rows));
      waters.style.width = `${cell * cols + gap * (cols - 1) + edge}px`;
    }

    function build() {
      const { cols, rows } = mini;
      key.root.innerHTML = `<div class="waters">${'<button><i></i></button>'.repeat(cols * rows)}</div><div class="foot"><button class="key white"><b>${t('Готово')}</b></button><button class="key"><b>${t('Расставить за меня')}</b></button><p></p></div>`;
      const [waters, foot] = key.root.children, [done, random] = foot.children;
      waters.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
      cells = Array.from(waters.children);
      done.addEventListener('click', () => {
        sure = true;
        tellShips();
        paint();
      });
      random.addEventListener('click', () => {
        ships = scatter(mini.fleet, cols, rows);
        tellShips();
        key.sound.mark(true, 2);
        paint();
      });
      // Клетку под пальцем считаем сами: он уезжает далеко от той, которой коснулся.
      const under = ({ clientX, clientY }) => {
        const { left, top, width, height } = waters.getBoundingClientRect(), pad = 6;
        const x = Math.floor(((clientX - left - pad) / (width - 2 * pad)) * cols), y = Math.floor(((clientY - top - pad) / (height - 2 * pad)) * rows);
        return [Math.max(0, Math.min(cols - 1, x)), Math.max(0, Math.min(rows - 1, y))];
      };
      touch(waters, {
        down(event) {
          const [x, y] = under(event), c = y * cols + x, k = mineAt(c);
          const mayMove = k >= 0 && (mini.stage === 'hide' ? !sure : mini.stage === 'aim' && !steamed && !hurt[k].every(Boolean));
          if (mayMove) drag = { id: event.pointerId, k, dx: x - ships[k][0], dy: y - ships[k][1], to: ships[k], moved: false, good: true };
          else if (k < 0) shoot(c);
          paint();
        },
        move(event) {
          if (!drag || event.pointerId !== drag.id) return;
          const [x, y] = under(event), { k } = drag, long = mini.fleet[k], to = inside([x - drag.dx, y - drag.dy, ships[k][2]], long, cols, rows);
          if (to[0] === drag.to[0] && to[1] === drag.to[1]) return;
          drag.to = to;
          drag.moved = true;
          drag.good = mini.stage === 'hide' ? apart(ships.map((ship, n) => (n === k ? to : ship)), mini.fleet, cols) : steams(ships, k, to, mini);
          key.buzz(8);
          paint();
        },
        up(event) {
          if (!drag || event.pointerId !== drag.id) return;
          const { k, to, moved, good } = drag;
          drag = null;
          if (mini.stage === 'hide' && !sure) {
            if (!moved) turn(k);
            else if (good) ships[k] = to;
            tellShips();
          } else if (mini.stage === 'aim' && moved && good) {
            ships[k] = to;
            steamed = true;
            picks = picks.filter((c) => mineAt(c) < 0);
            key.act({ do: 'steam', place: [k, to[0], to[1]] });
            key.sound.next();
            say();
          }
          key.sound.mark(good, 1);
          paint();
        },
      });
    }

    /** Повернуть корабль. Мешает другой — сдвинемся, сколько нужно; совсем никак — останется как был. */
    function turn(k) {
      const { cols, rows, fleet } = mini, [x, y, down] = ships[k];
      for (const [dx, dy] of [[0, 0], [0, -1], [-1, 0], [0, 1], [1, 0], [0, -2], [-2, 0]]) {
        const to = inside([x + dx, y + dy, down ? 0 : 1], fleet[k], cols, rows);
        if (!apart(ships.map((ship, n) => (n === k ? to : ship)), fleet, cols)) continue;
        ships[k] = to;
        return;
      }
    }

    function shoot(c) {
      if (mini.stage !== 'aim' || mini.marks[c]) return;
      if (picks.includes(c)) picks = picks.filter((one) => one !== c);
      else picks = picks.concat(c).slice(-many());
      key.act({ do: 'aim', list: picks });
      key.sound.mark(picks.includes(c), picks.length);
      key.buzz(15);
    }

    function paint() {
      const { cols, rows, fleet, marks, stage } = mini, hue = key.hues[key.i], own = {};
      ships.forEach((ship, k) => {
        const lifted = drag && drag.k === k, place = cellsOf(lifted ? drag.to : ship, fleet[k], cols), down = ship[2];
        place.forEach((c, n) => (own[c] = { bad: lifted && !drag.good, lifted, hurt: hurt[k] && hurt[k][n], link: n < place.length - 1 ? (down ? 'sail-y' : 'sail-x') : '' }));
      });
      cells.forEach((el, c) => {
        const mark = marks[c], mine = own[c];
        el.className = [mine ? `own ${mine.link}` : '', mine && mine.lifted ? 'lifted' : '', mine ? (mine.hurt ? 'hurt' : '') : mark ? (mark === 'o' ? 'miss' : 'hit') : '', picks.includes(c) ? 'pick' : ''].join(' ');
        const deck = mine ? (mine.bad ? 'red-side' : hue) : mark && mark !== 'o' ? mark : 'blue-side';
        el.style.setProperty('--deck', `var(--${deck})`);
        el.style.setProperty('--paint', `url(#paint-${deck})`);
      });
      const [done, random, note] = key.root.children[1].children;
      done.hidden = random.hidden = stage !== 'hide' || sure;
      note.hidden = stage === 'hide';
      note.textContent = steamed ? t('Полный ход сделан') : t('Полный ход: один раз можно сдвинуть корабль');
      key.root.classList.toggle('wait', stage === 'fire' || (stage === 'hide' && sure));
      if (cells.length === cols * rows) layout();
    }

    function say() {
      if (mini.stage === 'hide') key.say(sure ? t('Корабли спрятаны') : t('Спрячь корабли'), sure ? t('Ждём остальных') : t('Тяни пальцем, нажми — повернётся'));
      else if (mini.stage === 'aim') key.say(mini.sunk[key.i] ? t('На дне, но стреляй!') : t('Куда стреляешь?'), t('Выстрелов: {n}', { n: many() }));
      else key.say(t('Огонь!'), t('Смотри на телевизор'));
    }

    return {
      layout,
      show(next, own) {
        if (!next || !own.ships) return;
        const fresh = !mini;
        mini = next;
        if (fresh) build();
        ({ hurt } = own);
        if (!ships || mini.stage !== 'hide') ships = own.ships;
        sure = sure || own.ready;
        steamed = own.steamed;
        if (mini.round !== round) {
          ({ round } = mini);
          picks = [];
          key.buzz(30);
        }
        if (mini.stage === 'fire') picks = [];
        if (drag && (mini.stage === 'fire' || (mini.stage === 'hide' && sure))) drag = null;
        say();
        paint();
      },
      tell({ sunk }) {
        key.buzz(sunk ? [80, 50, 80, 50, 200] : [80, 40, 80]);
      },
    };
  },
};
