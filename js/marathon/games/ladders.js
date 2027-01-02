// Мини-игра «Горки и лестницы»: гонка на вершину горы. Каждый ход все сразу решают, бросать один
// кубик или два: с одним идёшь осторожно и с горки не съедешь, с двумя — быстро, но рискованно.

import { createHandful } from '../../dice/handful.js';
import { fairValue } from '../../dice/throw.js';
import { DEEP, LAST, RANKS, WIDE, chute, level, makeField, middle, settle } from '../layouts.js';
import { ranking } from '../plan.js';
import { block, ring } from '../plane.js';
import { face } from '../../art.js';
import { t } from '../../lang.js';

const THINK = [13, 9]; // секунд на выбор: в первый ход и потом
const ROLL = 1250; // мс: столько кубики катятся в телефоне, раньше фишки не трогаются
const HOP = 0.15, CLIMB = 0.8, SLIP = 0.75; // секунд: прыжок на клетку, подъём по лестнице, спуск с горки
const TURNS = 14; // дольше не играем: кто впереди, тот и победил

/** Полоса шириной wide вдоль точек; round — с круглыми концами. */
function band(points, wide, round = false) {
  const half = wide / 2, left = [], right = [];
  const ahead = (i) => {
    const [ax, az] = points[Math.max(0, i - 1)], [bx, bz] = points[Math.min(points.length - 1, i + 1)], far = Math.hypot(bx - ax, bz - az) || 1;
    return [(bx - ax) / far, (bz - az) / far];
  };
  points.forEach(([x, z], i) => {
    const [dx, dz] = ahead(i);
    left.push([x - dz * half, z + dx * half]);
    right.unshift([x + dz * half, z - dx * half]);
  });
  // Полукруг вокруг конца полосы: way — 1 у последней точки и −1 у первой.
  const cap = (i, way) => {
    const [dx, dz] = ahead(i), [x, z] = points[i];
    return [1, 2, 3, 4, 5, 6, 7].map((k) => {
      const a = (k / 8) * Math.PI, side = Math.cos(a) * half * way, on = Math.sin(a) * half * way;
      return [x - dz * side + dx * on, z + dx * side + dz * on];
    });
  };
  return round ? left.concat(cap(points.length - 1, 1), right, cap(0, -1)) : left.concat(right);
}

const signed = (n) => (n > 0 ? `+${n}` : `−${-n}`);

export const ladders = {
  id: 'ladders',
  title: () => t('Горки и лестницы'),
  rule: () => t('Лестница поднимает, горка спускает. Один кубик — медленно, но с горки не съедешь, два — быстро, но рискованно. Кто первым на вершине?'),
  how: () => t('Посмотри, что впереди, и выбери, сколько кубиков бросить'),
  more: () => [t('Ходов не больше {n}: потом побеждает тот, кто забрался выше.', { n: TURNS })],

  tv(scene) {
    const { players } = scene;
    const jumps = makeField();
    const plane = scene.plane({ w: WIDE, d: DEEP, edge: 0, high: 1.7, tilt: 52, rect: () => scene.field({ side: 7, top: 4, bottom: 22 }) });
    const small = players.length > 5 ? 0.5 : 0.6;
    // На одной клетке уместятся все: у каждого в ней своё место.
    const nooks = players.map((one, i) => (players.length < 2 ? [0, 0] : [0.25 * Math.cos((i / players.length) * 2 * Math.PI), 0.2 * Math.sin((i / players.length) * 2 * Math.PI) + 0.06]));
    const men = players.map((one) => ({ man: plane.figure([{ color: one.hue, size: small }]), way: [], u: 0, x: 0, z: 0 }));
    const rows = scene.aloft(() => '<span class="thrown"></span>').map((el) => el.firstElementChild);
    const at = players.map(() => 0); // кто на какой клетке
    const far = players.map(() => 0); // то же, но и за финишем: кто перелетел дальше, тот выше
    let roll = players.map(() => null); // что бросили в этот ход
    let rolled = players.map(() => 0); // когда
    let turn = 0;
    let stage = 'rest';
    let beat = 0; // когда в последний раз стукнули фишки: стучат все разом

    plane.draw(() => {
      const cx = WIDE / 2, road = Array.from({ length: LAST + 1 }, (_, k) => middle(k));
      // Гора из уступов: каждый следующий выше и дальше, поэтому рисуем снизу вверх. На вершине снег.
      const hill = RANKS.map((n, row) => {
        const half = (row ? n : n + 1) / 2 + (row === RANKS.length - 1 ? 0.5 : 0.28), z = level(row);
        return plane.tile(block(cx - half, z - 0.64, cx + half, z + 0.54, 0.5), row === RANKS.length - 1 ? 'snow' : 'board', 0.2);
      }).join('');
      const cells = road.slice(1, LAST).map(([x, z], n) => {
        const jump = jumps[n + 1], color = !jump ? 'plum' : jump > n + 1 ? 'olive' : 'red';
        return plane.tile(ring(x, z, 0.42), color, 0.05);
      }).join('');
      const path = `<path d="${plane.line(road.slice(0, LAST))}" fill="none" stroke="var(--board-side)" stroke-width="${(plane.cell * 0.36).toFixed(1)}" stroke-linejoin="round" stroke-linecap="round"/>`;
      const shifted = (points, d) => points.map(([x, z]) => [x + d, z + d * 1.1]);
      const slides = [], stairs = [];
      Object.keys(jumps).map(Number).forEach((k) => {
        if (jumps[k] < k) {
          const way = chute(k, jumps[k]);
          slides.push(`<path d="${plane.shape(shifted(band(way, 0.42, true), 0.07))}" fill="var(--shade)" opacity="0.3"/><path d="${plane.shape(band(way, 0.42, true))}" fill="var(--pink-side)"/><path d="${plane.shape(band(way, 0.29, true))}" fill="var(--pink)"/><path d="${plane.shape(band(way.slice(1, -1), 0.05))}" fill="var(--flash)" opacity="0.45"/>`);
          return;
        }
        const [x0, z0] = middle(k), [x1, z1] = middle(jumps[k]), long = Math.hypot(x1 - x0, z1 - z0), nx = (-(z1 - z0) / long) * 0.17, nz = ((x1 - x0) / long) * 0.17;
        const rail = (s) => band([[x0 + nx * s, z0 + nz * s], [x1 + nx * s, z1 + nz * s]], 0.085), many = Math.round(long / 0.3), rungs = [];
        for (let i = 1; i < many; i++) {
          const u = i / many, x = x0 + (x1 - x0) * u, z = z0 + (z1 - z0) * u;
          rungs.push(plane.shape(band([[x + nx, z + nz], [x - nx, z - nz]], 0.07)));
        }
        stairs.push(`<path d="${plane.shape(shifted(rail(1), 0.08))}${plane.shape(shifted(rail(-1), 0.08))}" fill="var(--shade)" opacity="0.35"/><path d="${rungs.join('')}" fill="var(--yellow-side)"/><path d="${plane.shape(rail(1))}${plane.shape(rail(-1))}" fill="var(--yellow)"/>`);
      });
      // Флаг на вершине.
      const [fx, fz] = middle(LAST), at = (x, up) => {
        const spot = plane.spot(x, fz - 0.3, up);
        return `${spot.x.toFixed(1)} ${spot.y.toFixed(1)}`;
      };
      const flag = `<path d="M${at(fx - 0.3, 0)}L${at(fx - 0.3, 1.66)}" stroke="var(--die-side)" stroke-width="${(plane.cell * 0.1).toFixed(1)}" stroke-linecap="round"/><path d="M${at(fx - 0.26, 1.62)}L${at(fx + 0.86, 1.24)}L${at(fx - 0.26, 0.86)}Z" fill="var(--citron)"/>`;
      return `${hill}${path}${cells}${slides.join('')}${stairs.join('')}${flag}`;
    });

    /** Место игрока i на клетке k. */
    const nook = (i, k) => {
      const [x, z] = middle(k);
      return [x + nooks[i][0], z + nooks[i][1]];
    };
    men.forEach((one, i) => {
      [one.x, one.z] = nook(i, 0);
      one.man.put(one.x, one.z);
    });

    const show = (i) => scene.seat(i, at[i] < LAST ? t('ещё {n}', { n: LAST - at[i] }) : '★', far[i] && far[i] === Math.max(...far) ? 'lead' : '');

    function choose() {
      if (turn >= TURNS) {
        end();
        return;
      }
      turn++;
      stage = 'choose';
      roll = players.map(() => null);
      rolled = players.map(() => 0);
      rows.forEach((row) => (row.innerHTML = ''));
      players.forEach(({ i }) => show(i));
      scene.timer(THINK[turn > 1 ? 1 : 0], go);
      scene.changed();
    }

    /** Все выбрали или время вышло: ждём, пока кубики докатятся, и ходим. */
    function go() {
      if (stage !== 'choose') return;
      stage = 'roll';
      scene.calmFuse();
      players.forEach(({ i }) => {
        if (roll[i]) return;
        roll[i] = [fairValue()]; // кто не выбрал, идёт осторожно
        rolled[i] = Date.now();
      });
      scene.changed();
      scene.after(Math.max(150, Math.max(...rolled) + ROLL - Date.now()), move);
    }

    function move() {
      stage = 'move';
      players.forEach(({ i }) => {
        const careful = roll[i].length < 2, steps = roll[i].reduce((sum, v) => sum + v, 0), from = at[i], stop = Math.min(LAST, from + steps), to = settle(jumps, stop, careful);
        const way = [];
        for (let k = from; k < stop; k++) way.push({ kind: 'hop', points: [nook(i, k), nook(i, k + 1)], time: HOP });
        if (to > stop) way.push({ kind: 'climb', points: [nook(i, stop), middle(stop), middle(to), nook(i, to)], time: CLIMB });
        if (to < stop) way.push({ kind: 'slip', points: [nook(i, stop)].concat(chute(stop, to), [nook(i, to)]), time: SLIP });
        Object.assign(men[i], { way, u: 0, from: at[i] });
        far[i] = from + steps >= LAST ? from + steps : to;
        at[i] = to;
        rows[i].innerHTML = roll[i].map((v) => `<i>${face(v)}</i>`).join('');
        scene.pop(rows[i], 260);
      });
      scene.sound.mark(true, 3);
    }

    function landed() {
      stage = 'rest';
      players.forEach(({ i }) => show(i));
      if (at.some((k) => k >= LAST)) {
        end();
        return;
      }
      scene.after(260, choose);
    }

    function end() {
      stage = 'over';
      scene.calmFuse();
      scene.changed();
      const places = ranking(far);
      places.forEach((place, i) => {
        scene.seat(i, undefined, place === 1 ? 'lead' : '');
        if (place !== 1 || at[i] < LAST) return;
        const { x, y } = plane.spot(...middle(LAST));
        scene.fx.pop(x, y, { count: 44 });
      });
      scene.sound.six();
      scene.after(1700, () => scene.finish(places));
    }

    /** Точка пути на доле u. */
    function along(points, u) {
      const k = Math.min(points.length - 2, Math.floor(u * (points.length - 1))), part = u * (points.length - 1) - k;
      return [points[k][0] + (points[k + 1][0] - points[k][0]) * part, points[k][1] + (points[k + 1][1] - points[k][1]) * part];
    }

    return {
      start() {
        scene.after(500, choose);
      },
      act(i, { do: what, turn: when, values }) {
        if (what !== 'roll' || stage !== 'choose' || when !== turn || roll[i] || !Array.isArray(values) || values.length < 1 || values.length > 2) return;
        roll[i] = values.map((v) => scene.clamp(Math.round(v) || 1, 1, 6));
        rolled[i] = Date.now();
        scene.seat(i, '✓', 'done');
        scene.sound.mark(true, roll.filter(Boolean).length);
        scene.changed();
        if (players.every((one) => !one.on || roll[one.i])) go();
      },
      people() {
        if (stage === 'choose' && players.some((one) => one.on) && players.every((one) => !one.on || roll[one.i])) go();
      },
      frame(passed) {
        if (stage !== 'move') return;
        let busy = false, hops = 0;
        men.forEach((one, i) => {
          const [step] = one.way;
          if (!step) return;
          busy = true;
          one.u += passed / step.time;
          const u = Math.min(1, one.u), eased = step.kind === 'slip' ? u ** 1.5 : step.kind === 'climb' ? u : u;
          [one.x, one.z] = along(step.points, eased);
          const up = step.kind === 'hop' ? 0.34 * Math.sin(Math.PI * u) : step.kind === 'climb' ? 0.12 * Math.abs(Math.sin(Math.PI * 4 * u)) : 0;
          one.man.put(one.x, one.z, up, { turn: step.kind === 'slip' ? 0.35 * Math.sin(Math.PI * u) : 0 });
          if (one.u < 1) return;
          one.u = 0;
          one.way.shift();
          if (step.kind === 'hop') hops++;
          const next = one.way[0], pan = scene.pan(plane.spot(one.x, one.z).x);
          if (next && next.kind !== 'hop') {
            const { x, y } = plane.spot(one.x, one.z, 0.8), jump = at[i] - (one.from + roll[i].reduce((sum, v) => sum + v, 0));
            scene.float({ x, y }, signed(jump), jump > 0);
            if (next.kind === 'climb') scene.sound.gain(200, 0);
            else scene.sound.fall(pan);
          }
        });
        if (hops && Date.now() - beat > 90) {
          beat = Date.now();
          scene.sound.step(1 + (Math.round(Date.now() / 170) % 5), 9, 0);
        }
        if (!busy) landed();
      },
      state: () => ({ stage, turn, jumps }),
      own: (i) => ({ at: stage === 'move' || stage === 'roll' ? null : at[i], roll: roll[i] }),
    };
  },

  pad(key) {
    const { view, calm } = key;
    key.root.innerHTML = `<div class="ahead"></div><div class="tray"></div>
      <div class="picks two choose"><button class="key"><i>${face(3)}</i><b></b><span></span></button><button class="key"><i>${face(5)}${face(2)}</i><b></b><span></span></button></div>`;
    const [ahead, tray, choice] = key.root.children, keys = Array.from(choice.children);
    keys[0].children[1].textContent = t('Один');
    keys[0].children[2].textContent = t('Горки не страшны');
    keys[1].children[1].textContent = t('Два');
    keys[1].children[2].textContent = t('Быстро, но рискованно');
    const hand = createHandful(view, 2, { calm });
    let room = null;
    let turn = 0; // какой ход показан
    let at = 0;
    let jumps = {};
    let tossed = 0; // в какой ход уже бросили
    let lying = []; // что сейчас лежит на столе
    let over = false;

    /** Клетка впереди: через сколько шагов она и что на ней. */
    function cell(k) {
      const there = at + k, jump = jumps[there], end = there >= LAST;
      if (there > LAST) return '<svg viewBox="0 0 60 60" aria-hidden="true"></svg>';
      const color = end ? 'die' : !jump ? 'plum' : jump > there ? 'green' : 'red', side = end ? 'die-side' : `${color}-side`;
      const mark = end ? '<path d="M21 46V16h22l-5 7 5 7H25v16z" fill="var(--pip)"/>'
        : !jump ? '' : `<path d="${jump > there ? 'M30 10l11 13H19z' : 'M30 52 19 39h22z'}" fill="var(--flash)"/><text x="30" y="${jump > there ? 44 : 34}" text-anchor="middle" font-size="19" font-weight="700" fill="var(--flash)">${signed(jump - there)}</text>`;
      return `<svg viewBox="0 0 60 60" aria-hidden="true"><rect width="60" height="60" rx="12" fill="var(--${side})"/><rect width="60" height="56" rx="12" fill="var(--${color})"/>${mark || `<text x="30" y="35" text-anchor="middle" font-size="18" font-weight="600" fill="var(--die-side)">${k}</text>`}</svg>`;
    }

    const paint = (lit = 0) => (ahead.innerHTML = Array.from({ length: 12 }, (_, i) => `<i class="${lit === i + 1 ? 'lit' : lit ? 'dim' : ''}">${cell(i + 1)}</i>`).join(''));

    const place = (many) => Array.from({ length: many }, (_, k) => ({ x: (k - (many - 1) / 2) * 1.7, z: 0 }));

    function layout() {
      const box = tray.getBoundingClientRect();
      if (!box.width || !box.height) return;
      const unit = Math.min(box.width / 4.4, box.height / 2.3, 92);
      view.aim({ x: box.left + box.width / 2, y: box.top + box.height / 2, unit, far: 16 });
      room = { x0: -box.width / unit / 2 + 0.1, x1: box.width / unit / 2 - 0.1, z0: -box.height / unit / 2 + 0.1, z1: box.height / unit / 2 - 0.05 };
      lying.forEach((value, k) => hand.put(k, Object.assign({ value, angle: 0 }, place(lying.length)[k])));
      [0, 1].slice(lying.length).forEach((k) => hand.put(k, { x: 60, z: 60 }));
    }

    async function toss(values) {
      const mine = turn;
      tossed = turn;
      keys.forEach((button) => (button.disabled = true));
      lying = values;
      hand.show(true);
      layout();
      await hand.toss(values.map((v, k) => k), values, room);
      if (over || turn !== mine) return;
      const sum = values.reduce((a, b) => a + b, 0), stop = Math.min(LAST, at + sum), to = settle(jumps, stop, values.length < 2), jump = to - stop;
      place(values.length).forEach((spot, k) => hand.fly(k, Object.assign({ value: values[k], angle: 0 }, spot), { time: 0.18, height: 0.05 }));
      paint(sum);
      if (stop >= LAST) key.say(t('Вершина!'), t('Смотри на телевизор'));
      else if (jump > 0) key.say(t('Лестница! {n}', { n: signed(jump) }), t('Смотри на телевизор'));
      else if (jump < 0) key.say(t('Горка! {n}', { n: signed(jump) }), t('Смотри на телевизор'));
      else key.say(jumps[stop] ? t('Горка не страшна!') : t('Выпало {n}', { n: sum }), t('Смотри на телевизор'));
      key.buzz(jump > 0 || stop >= LAST ? [30, 40, 60] : jump < 0 ? [70, 50, 70] : 20);
    }

    keys.forEach((button, k) => {
      const pick = () => {
        if (button.disabled || over || tossed === turn) return;
        const values = k ? [fairValue(), fairValue()] : [fairValue()];
        key.act({ do: 'roll', turn, values });
        button.setAttribute('aria-pressed', 'true');
        toss(values);
      };
      button.addEventListener('pointerdown', (event) => !event.button && pick());
      button.addEventListener('click', (event) => event.detail === 0 && pick());
    });

    key.say(t('Приготовься!'), '');
    return {
      layout,
      show(mini, own) {
        if (!mini) return;
        ({ jumps } = mini);
        if (mini.stage === 'over') {
          over = true;
          return;
        }
        if (mini.stage === 'choose' && mini.turn !== turn && own.at !== null) {
          turn = mini.turn;
          at = own.at;
          lying = [];
          hand.show(false);
          view.draw({ dice: [] });
          paint();
          keys.forEach((button) => {
            button.disabled = false;
            button.setAttribute('aria-pressed', 'false');
          });
          key.say(t('До вершины: {n}', { n: LAST - at }), t('Сколько кубиков?'));
          if (own.roll) toss(own.roll); // страницу открыли заново, а бросок уже был
          else key.buzz(30);
        } else if (mini.stage === 'roll' && tossed !== turn && own.roll) toss(own.roll); // не успели выбрать
      },
      stop() {
        over = true;
        hand.show(false);
        view.draw({ dice: [] });
      },
    };
  },
};
