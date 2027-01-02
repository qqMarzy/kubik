// Мини-игра «Змейки»: ешь и расти, а в хвосты не врезайся — ни в чужие, ни в свой.

import { createStick } from '../keys.js';
import { fit, ranking } from '../plan.js';
import { block } from '../plane.js';
import { spread } from '../walkers.js';
import { t } from '../../lang.js';

const SPEED = 3, HASTE = 0.035; // клеток в секунду и насколько она растёт каждую секунду
const TURN = 4.6; // радиан в секунду: круче змейка не повернёт
const THICK = 0.44; // толщина хвоста
const NEAR = 0.38; // голова к хвосту ближе — врезалась
const NECK = 1.3; // столько клеток своего хвоста сразу за головой не считается
const EDGE = 0.2; // ближе к краю — врезалась
const BORN = 2; // такой хвост в начале раунда
const STEP = 0.2; // через столько клеток запоминаем, где проползла голова
const EAT = 0.52; // с такого расстояния дотянешься до еды
const PIECE = 0.5; // рассыпалась змейка — кусочек еды на каждые столько клеток хвоста
const LOOK = 1600; // мс: осмотреться перед стартом
const TIME = 35; // секунд на раунд
const LIMIT = 80000; // мс: новый раунд после этого не начинаем

export const snakes = {
  id: 'snakes',
  title: () => t('Змейки'),
  rule: () => t('Ешь и расти. Врежешься в хвост, чужой или свой, или в край — рассыплешься. Дольше продержишься — больше очков'),
  how: () => t('Веди пальцем: куда тянешь, туда змейка и ползёт'),
  more: () => [
    t('За раунд — по очку за каждого, кто выбыл раньше тебя.'),
    t('Кто врезался, рассыпается едой, и её могут съесть другие.'),
    t('Время вышло, а змеек ещё несколько — выше та, что длиннее.'),
  ],

  tv(scene) {
    const { players, n } = scene;
    const W = fit(n, 16.4, 18.2, 20), D = fit(n, 9.3, 10.4, 11.4);
    const FOOD = fit(n, 6, 9, 14), BITE = fit(n, 0.9, 0.75, 0.6); // сколько еды на поле и на сколько клеток от неё растёшь
    const plane = scene.plane({ w: W, d: D, edge: 0.3, high: 0.5, rect: () => scene.field({ side: 7, top: 4, bottom: 14 }) });
    plane.draw(() => `${plane.slab(0.5)}<path d="${plane.shape(block(0, 0, W, D, 0.35))}" fill="none" stroke="var(--plum)" stroke-width="${(plane.cell * 0.1).toFixed(1)}"/>`);
    const plate = plane.sheet(700 / W, { keep: true }), sheet = plane.sheet(860 / W); // еда лежит подолгу, а змеек рисуем каждый кадр
    const css = getComputedStyle(document.documentElement);
    const both = (name) => [css.getPropertyValue(`--${name}`), css.getPropertyValue(`--${name}-side`)];
    const paint = players.map(({ hue }) => both(hue)), citron = both('citron'), shine = css.getPropertyValue('--flash'), pupil = css.getPropertyValue('--pip');
    const labels = players.map(({ name }) => {
      const el = scene.add('<div class="man"><b class="tag"></b></div>');
      el.firstElementChild.textContent = name;
      return el;
    });
    const score = players.map(() => 0), sticks = players.map(() => null);
    let list = []; // змейки: голова { x, z, a }, сколько проползла at, где была path [[x, z, at]…], длина long и какой станет grown
    let food = [];
    let live = false;
    let round = 0;
    let began = 0;
    let clock = 0;

    // ---------- Раунд ----------

    function lay() {
      round++;
      food = [];
      const spots = scene.shuffle(spread(n, W, D, 2.4));
      list = players.map((one, i) => {
        const [x, z] = spots[i], a = Math.atan2(D / 2 - z, W / 2 - x) + 0.9; // сначала все ползут по кругу, а не лоб в лоб
        const path = Array.from({ length: Math.round(BORN / STEP) + 1 }, (_, k, back = BORN - k * STEP) => [x - Math.cos(a) * back, z - Math.sin(a) * back, -back]);
        return { i, x, z, a, want: null, on: true, path, at: 0, long: BORN, grown: BORN };
      });
      for (let k = 0; k < FOOD; k++) grow();
      serve();
      label();
      labels.forEach((el) => el.classList.add('named'));
      live = false;
      clock = 0;
      scene.changed();
      scene.after(LOOK, () => {
        labels.forEach((el) => el.classList.remove('named'));
        live = true;
        scene.timer(TIME, late);
        scene.sound.go();
      });
    }

    /** Имена над головами: видны, пока все ищут себя. */
    const label = () => list.forEach(({ i, x, z }) => {
      const spot = plane.spot(x, z);
      labels[i].style.transform = `translate(${spot.x.toFixed(1)}px, ${spot.y.toFixed(1)}px)`;
    });

    /** Новый кусочек еды: подальше от голов и не под хвостом. */
    function grow() {
      for (let k = 0; k < 30; k++) {
        const x = scene.random(0.7, W - 0.7), z = scene.random(0.7, D - 0.7);
        const far = (p, q, r) => (p - x) ** 2 + (q - z) ** 2 > r * r;
        const free = list.every((one) => !one.on || (far(one.x, one.z, 1.5) && one.path.every(([p, q]) => far(p, q, 0.5)))) && food.every((one) => far(one.x, one.z, 0.9));
        if (!free && k < 29) continue;
        food.push({ x, z, color: citron, own: true });
        return;
      }
    }

    function crash(one) {
      one.on = false;
      list.forEach((other) => other.on && score[other.i]++);
      players.forEach(({ i }) => scene.seat(i, score[i]));
      scene.seat(one.i, undefined, 'out');
      const { x, y } = plane.spot(one.x, one.z, 0.2);
      scene.fx.pop(x, y, { count: 18, power: 0.4, life: 1.1 });
      scene.sound.thud(1, scene.pan(x));
      scene.sound.splat(scene.pan(x));
      scene.tell(one.i, { hit: 1 });
      // Хвост рассыпается едой.
      for (let back = 0.2; back < one.long; back += PIECE) {
        const spot = one.path.find(([, , at]) => at >= one.at - one.long + back);
        if (spot) food.push({ x: scene.clamp(spot[0] + scene.random(-0.16, 0.16), 0.3, W - 0.3), z: scene.clamp(spot[1] + scene.random(-0.16, 0.16), 0.3, D - 0.3), color: paint[one.i], own: false });
      }
      serve();
    }

    /** Время вышло: среди тех, кто ещё ползёт, выше тот, у кого хвост длиннее. */
    function late() {
      if (!live) return;
      const rest = list.filter(({ on }) => on);
      rest.forEach((one) => (score[one.i] += rest.filter(({ grown }) => grown < one.grown - 0.01).length));
      players.forEach(({ i }) => scene.seat(i, score[i]));
      over(rest.sort((a, b) => b.grown - a.grown)[0]);
    }

    /** Этот раунд последний? Раз стал, таким и останется. */
    function last() {
      const spent = Date.now() - began;
      return round >= 5 || spent > LIMIT || (round >= 3 && spent > LIMIT * 0.55);
    }

    function over(best) {
      live = false;
      scene.calmFuse();
      if (best) {
        const { x, y } = plane.spot(best.x, best.z, 0.3);
        scene.seat(best.i, undefined, 'lead');
        scene.fx.pop(x, y, { count: 30 });
        scene.sound.six();
      }
      scene.changed();
      const enough = last();
      scene.after(1600, () => {
        if (enough) scene.finish(ranking(score));
        else {
          players.forEach(({ i }) => scene.seat(i, undefined, ''));
          lay();
        }
      });
    }

    // ---------- Движение ----------

    function crawl(one, passed, fast) {
      if (one.want !== null) {
        const off = one.want - one.a;
        one.a += scene.clamp(Math.atan2(Math.sin(off), Math.cos(off)), -TURN * passed, TURN * passed);
      }
      one.x += Math.cos(one.a) * fast * passed;
      one.z += Math.sin(one.a) * fast * passed;
      one.at += fast * passed;
      one.long = Math.min(one.grown, one.long + 2.4 * passed);
      if (one.at - one.path[one.path.length - 1][2] >= STEP) one.path.push([one.x, one.z, one.at]);
      while (one.path.length > 2 && one.path[1][2] < one.at - one.long) one.path.shift();
    }

    function hits({ i, x, z, at }) {
      if (x < EDGE || z < EDGE || x > W - EDGE || z > D - EDGE) return true;
      return list.some((other) => {
        if (!other.on) return false;
        const mine = other.i === i;
        if (!mine && (other.x - x) ** 2 + (other.z - z) ** 2 < 0.25) return true; // лоб в лоб
        return other.path.some(([p, q, when]) => (p - x) ** 2 + (q - z) ** 2 < NEAR * NEAR && (!mine || at - when > NECK));
      });
    }

    function feed(one) {
      const near = food.filter(({ x, z }) => (x - one.x) ** 2 + (z - one.z) ** 2 < EAT * EAT);
      if (!near.length) return;
      food = food.filter((piece) => !near.includes(piece));
      near.forEach(({ own }) => {
        one.grown += own ? BITE : BITE * 0.6;
        if (own) grow();
      });
      serve();
      scene.sound.mark(true, 1 + (Math.round(one.grown / BITE) % 6));
      scene.tell(one.i, { bite: 1 });
    }

    // ---------- Рисование ----------

    function dot({ pen }, x, z, r, color) {
      pen.fillStyle = color;
      pen.beginPath();
      pen.arc(x, z, r, 0, 7);
      pen.fill();
    }

    /** Еда лежит на своём холсте: перерисовывать её нужно, только когда она появилась или её съели. */
    function serve() {
      plate.pen.clearRect(0, 0, W + 1, D + 1);
      food.forEach(({ x, z, color }) => {
        dot(plate, x, z + 0.08, 0.2, color[1]);
        dot(plate, x, z, 0.2, color[0]);
        dot(plate, x - 0.06, z - 0.07, 0.055, shine);
      });
    }

    /** Голова смотрит туда, куда ползёт. */
    function head({ i, x, z, a }) {
      const c = Math.cos(a), s = Math.sin(a), top = z - 0.05;
      dot(sheet, x, z + 0.13, 0.34, paint[i][1]);
      dot(sheet, x, top, 0.34, paint[i][0]);
      [-1, 1].forEach((side) => {
        const p = x + c * 0.1 - s * 0.155 * side, q = top + s * 0.1 + c * 0.155 * side;
        dot(sheet, p, q, 0.125, shine);
        dot(sheet, p + c * 0.04, q + s * 0.04, 0.068, pupil);
      });
    }

    /** Где голова была, когда проползла at клеток. */
    function past({ path }, at) {
      let k = 1;
      while (k < path.length - 1 && path[k][2] < at) k++;
      const [x0, z0, from] = path[k - 1], [x1, z1, to] = path[k], u = scene.clamp((at - from) / (to - from || 1), 0, 1);
      return [x0 + (x1 - x0) * u, z0 + (z1 - z0) * u];
    }

    /** Хвост: к концу он сужается. drop — насколько ниже рисуем, skip — через сколько точек. */
    function body(one, color, drop, skip) {
      const { x, z, at, long, path } = one, { pen } = sheet, end = at - long, neck = end + 0.9;
      const stroke = (wide, points) => {
        pen.lineWidth = THICK * wide;
        pen.beginPath();
        points.forEach(([p, q], k) => (k ? pen.lineTo(p, q + drop) : pen.moveTo(p, q + drop)));
        pen.stroke();
      };
      pen.strokeStyle = color;
      const back = [[x, z]];
      for (let k = path.length - 1; k >= 0 && path[k][2] > neck; k -= skip) back.push(path[k]);
      stroke(1, back.concat([past(one, neck)]));
      if (!drop) {
        // Узор на спине ползёт вместе со змейкой. Путь тот же, поэтому второй раз его не ведём.
        pen.strokeStyle = paint[one.i][1];
        pen.lineWidth = THICK * 0.34;
        pen.setLineDash([0.01, 0.5]);
        pen.lineDashOffset = -at;
        pen.stroke();
        pen.setLineDash([]);
        pen.strokeStyle = color;
      }
      [[0.9, 0.6, 0.86], [0.6, 0.3, 0.68], [0.3, 0, 0.46]].forEach(([from, to, wide]) => stroke(wide, [past(one, end + from), past(one, end + to)]));
    }

    function draw() {
      const { pen } = sheet;
      pen.clearRect(0, 0, W + 1, D + 1);
      pen.lineCap = pen.lineJoin = 'round';
      const alive = list.filter(({ on }) => on);
      alive.forEach((one) => body(one, paint[one.i][1], 0.11, 2));
      alive.forEach((one) => body(one, paint[one.i][0], 0, 1));
      alive.forEach(head);
    }

    return {
      start() {
        began = Date.now();
        players.forEach(({ i }) => scene.seat(i, 0));
        lay();
      },
      keys(i, [x, z = 0]) {
        sticks[i] = Math.hypot(x, z) > 0.25 ? Math.atan2(z, x) : null;
        if (list[i] && sticks[i] !== null) list[i].want = sticks[i];
      },
      frame(passed) {
        if (live) {
          clock += passed;
          const crashed = [];
          for (const one of list) {
            if (!one.on) continue;
            if (one.want === null) one.want = sticks[one.i];
            for (let left = passed; left > 1e-4; left -= 0.02) crawl(one, Math.min(left, 0.02), SPEED + HASTE * clock);
            feed(one);
          }
          for (const one of list) if (one.on && hits(one)) crashed.push(one);
          crashed.forEach((one) => (one.on = false));
          crashed.forEach(crash);
          if (crashed.length) {
            scene.changed();
            const rest = list.filter(({ on }) => on);
            if (rest.length < 2) over(rest[0]);
          }
        }
        draw();
      },
      layout: label,
      state: () => ({ round, live, on: list.map(({ on }) => on), score, last: last() }),
    };
  },

  pad(key) {
    createStick(key.root, { on: (keys) => key.keys(keys) });
    let shown = '';
    return {
      show(mini) {
        if (!mini) return;
        const on = mini.on[key.i] !== false, now = `${mini.round}${on}`, fresh = now !== shown;
        const mine = t('Твой счёт: {n}', { n: mini.score[key.i] });
        shown = now;
        if (on) {
          if (fresh) key.wake();
          key.say(t('Раунд {n}', { n: mini.round }), mine);
        } else {
          if (fresh) key.buzz([60, 40, 120]);
          key.rest(t('Бум!'), mini.last ? mine : t('Скоро новый раунд'));
        }
      },
      tell({ hit, bite }) {
        if (hit) key.buzz(90);
        else if (bite) key.buzz(15);
      },
    };
  },
};
