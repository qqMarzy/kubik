// Мини-игра «Чапаев»: у каждого свои шашки, все целятся тайно, потом общий залп. Доска тает с краёв.

import { touch } from '../keys.js';
import { fit, ranking } from '../plan.js';
import { ring } from '../plane.js';
import { t } from '../../lang.js';

const SIZE = 0.86, R = SIZE / 2;
const AIM = [10, 7]; // секунд, чтобы прицелиться: в первый раз и потом
const FAST = [2.4, 13]; // самый слабый и самый сильный щелчок, клеток в секунду
const DRAG = 6.2; // на столько клеток в секунду за секунду шашка тормозит
const MELT = 0.7; // сколько клеток края тает после залпа
const LEAST = 1.5; // меньше доска не станет
const ROUNDS = 8;

const angle = (i, n) => Math.PI / 2 + (i / n) * 2 * Math.PI; // где чья сторона: первый игрок — ближе всех

export const chapaev = {
  id: 'chapaev',
  title: () => t('Чапаев'),
  rule: () => t('У каждого свои шашки. Все целятся тайно, потом общий залп: выбей чужие с доски. С каждым залпом она меньше'),
  how: () => t('Тяни от своей шашки туда, куда хочешь её толкнуть: чем дальше, тем сильнее'),
  more: () => [t('Побеждает тот, у кого шашки остались последними. Залпов не больше восьми.')],

  tv(scene) {
    const { players, n } = scene;
    const BIG = 4.2 + n * 0.18;
    const EACH = fit(n, 5, 4, 3), MAIN = Math.floor(EACH / 2); // шашек у каждого; над средней — имя
    const plane = scene.plane({ w: 2 * BIG, d: 2 * BIG, edge: 0.1, high: 0.4, rect: () => scene.field({ side: 10, top: 4, bottom: 14 }) });
    let edge = BIG; // где доска кончается сейчас
    let hot = false; // край вот-вот отвалится
    let arrows = [];
    const paint = () => plane.draw(() => `${plane.tile(ring(BIG, BIG, edge, 80), edge > LEAST ? 'plum' : 'board', 0.22)}
      ${hot ? `<path class="hot" d="${plane.shape(ring(BIG, BIG, edge, 80))}" fill="var(--red)"/>` : ''}
      ${edge > LEAST ? `<path d="${plane.shape(ring(BIG, BIG, edge - MELT, 80))}" fill="var(--board)"/>` : ''}
      ${arrows.map(({ x, z, ux, uz, hue }) => {
        const side = (k, w) => [x + ux * k - uz * w, z + uz * k + ux * w], far = 0.6 + Math.hypot(ux, uz) * 0.6;
        return `<path d="${plane.shape([side(0, 0.09), side(far, 0.09), side(far, 0.26), side(far + 0.42, 0), side(far, -0.26), side(far, -0.09), side(0, -0.09)])}" fill="var(--${hue})"/>`;
      }).join('')}`);
    paint();

    const men = [];
    players.forEach((one, i) => {
      for (let k = 0; k < EACH; k++) {
        const far = BIG - 1.15, a = angle(i, n) + ((k - (EACH - 1) / 2) * 1.04) / far;
        const man = plane.figure([{ shape: 'disc', color: one.hue, size: SIZE }], k === MAIN ? one.name : '');
        const x = BIG + far * Math.cos(a), z = BIG + far * Math.sin(a);
        men.push({ i, k, x, z, vx: 0, vz: 0, on: true, sink: 0, man });
        man.put(x, z);
        if (k === MAIN) man.el.classList.add('named');
      }
    });
    const count = (i) => men.filter((man) => man.i === i && man.on).length;
    const score = players.map(() => 0);
    let order = 0; // который по счёту вылетает
    let round = 0;
    let stage = 'wait';
    let aims = [];
    let flying = 0; // секунд летят шашки

    function aim() {
      round++;
      stage = 'aim';
      aims = players.map(() => null);
      players.forEach(({ i }) => scene.seat(i, count(i), count(i) ? '' : 'out'));
      scene.timer(round === 1 ? AIM[0] : AIM[1], shoot);
      scene.changed();
    }

    function shoot() {
      stage = 'fly';
      flying = 0;
      const shots = aims.map((aim, i) => {
        const man = aim && men.find((one) => one.i === i && one.k === aim[0] && one.on);
        const far = man ? Math.hypot(aim[1], aim[2]) : 0;
        if (far < 0.04) return null;
        return { man, ux: aim[1] / far, uz: aim[2] / far, power: Math.min(1, far) };
      }).filter(Boolean);
      men.forEach(({ man }) => man.el.classList.remove('named'));
      arrows = shots.map(({ man, ux, uz, power }) => ({ x: man.x, z: man.z, ux: ux * (0.4 + power), uz: uz * (0.4 + power), hue: players[man.i].hue }));
      paint();
      players.forEach(({ i }) => scene.seat(i, count(i), count(i) ? '' : 'out'));
      scene.sound.go();
      scene.changed();
      scene.after(850, () => {
        arrows = [];
        paint();
        shots.forEach(({ man, ux, uz, power }) => {
          const fast = FAST[0] + (FAST[1] - FAST[0]) * power;
          man.vx = ux * fast;
          man.vz = uz * fast;
        });
        scene.sound.whoosh(0.2);
        flying = 0.001;
      });
    }

    /** Край краснеет и отваливается вместе со всеми, кто на нём стоял. */
    function melt() {
      stage = 'melt';
      if (edge <= LEAST || over()) {
        next();
        return;
      }
      hot = true;
      paint();
      [0, 220, 440].forEach((ms, k) => scene.after(ms, () => scene.sound.tick(0.7, k)));
      scene.after(850, () => {
        hot = false;
        edge = Math.max(LEAST, edge - MELT);
        paint();
        scene.sound.thud(0.8);
        drop();
        scene.after(750, next);
      });
    }

    const over = () => players.filter(({ i }) => count(i)).length <= 1;

    function next() {
      if (!over() && round < ROUNDS) {
        aim();
        return;
      }
      players.forEach(({ i }) => count(i) && (score[i] = 1000 + count(i)));
      const top = Math.max(...score);
      players.forEach(({ i }) => scene.seat(i, count(i), score[i] === top ? 'lead' : count(i) ? '' : 'out'));
      const last = men.find((man) => man.on && score[man.i] === top);
      if (last) {
        const { x, y } = plane.spot(last.x, last.z, 0.3);
        scene.fx.pop(x, y, { count: 40 });
        scene.sound.six();
      }
      scene.after(1500, () => scene.finish(ranking(score)));
    }

    /** Кто за краем, тот падает. */
    function drop() {
      const lost = men.filter((man) => man.on && Math.hypot(man.x - BIG, man.z - BIG) > edge);
      if (!lost.length) return;
      lost.forEach((man) => {
        man.on = false;
        man.man.el.classList.remove('named');
        scene.sound.fall(scene.pan(plane.spot(man.x, man.z).x));
      });
      const gone = Array.from(new Set(lost.map(({ i }) => i))).filter((i) => !count(i));
      if (gone.length) order++;
      gone.forEach((i) => {
        score[i] = order;
        scene.tell(i, { hit: 1 });
      });
      lost.forEach(({ i }) => scene.seat(i, count(i), count(i) ? '' : 'out'));
    }

    function bump(a, b) {
      const dx = b.x - a.x, dz = b.z - a.z, far = Math.hypot(dx, dz) || 1e-3, deep = SIZE - far;
      if (deep <= 0) return;
      const nx = dx / far, nz = dz / far, hit = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
      a.x -= nx * deep * 0.5;
      a.z -= nz * deep * 0.5;
      b.x += nx * deep * 0.5;
      b.z += nz * deep * 0.5;
      if (hit <= 0) return;
      const push = hit * 0.95;
      a.vx -= nx * push;
      a.vz -= nz * push;
      b.vx += nx * push;
      b.vz += nz * push;
      if (hit > 0.6) scene.sound.thud(Math.min(1, hit / 9), scene.pan(plane.spot(a.x, a.z).x));
    }

    return {
      start: () => scene.after(300, aim),
      keys(i, [turn, k, x, z]) {
        if (stage !== 'aim' || turn !== round || !count(i)) return;
        if (!aims[i]) {
          scene.seat(i, count(i), 'done');
          scene.sound.mark(true, 1);
        }
        aims[i] = [k, Number(x) || 0, Number(z) || 0];
      },
      frame(passed, play) {
        let moving = false;
        if (play && flying) {
          flying += passed;
          for (let left = passed; left > 0; left -= 0.006) {
            const dt = Math.min(left, 0.006);
            for (const man of men) {
              const fast = man.on ? Math.hypot(man.vx, man.vz) : 0;
              if (!fast) continue;
              const slow = Math.max(0, fast - DRAG * dt) / fast;
              man.vx *= slow;
              man.vz *= slow;
              man.x += man.vx * dt;
              man.z += man.vz * dt;
            }
            for (let a = 0; a < men.length; a++) for (let b = a + 1; b < men.length; b++) if (men[a].on && men[b].on) bump(men[a], men[b]);
            drop();
          }
          moving = men.some((man) => man.on && Math.hypot(man.vx, man.vz) > 0.05);
        }
        men.forEach((man) => {
          if (man.on) man.man.put(man.x, man.z);
          else if (man.sink < 1) {
            man.sink = Math.min(1, man.sink + passed * 2.2);
            man.x += man.vx * passed * 0.7;
            man.z += man.vz * passed * 0.7;
            man.man.put(man.x, man.z, -2 * man.sink, { fade: 1 - man.sink, grow: 1 - 0.3 * man.sink });
            moving = true;
          }
        });
        if (play && flying > 0.3 && !moving) {
          flying = 0;
          men.forEach((man) => (man.vx = man.vz = 0));
          melt();
        }
      },
      state: () => ({
        round, stage, big: BIG, edge: Math.round(edge * 100) / 100,
        men: men.filter(({ on }) => on).map(({ i, k, x, z }) => [i, k, Math.round((x - BIG) * 100) / 100, Math.round((z - BIG) * 100) / 100]),
      }),
    };
  },

  pad(key) {
    const spin = (key.i / key.n) * 2 * Math.PI, cos = Math.cos(spin), sin = Math.sin(spin);
    key.root.innerHTML = '<div class="touch map"><svg aria-hidden="true"></svg></div>';
    const [box] = key.root.children, [svg] = box.children;
    let mini = null;
    let aim = null; // [шашка, куда]: в клетках доски, длина — сила от 0 до 1
    let finger = null;
    let turn = 0;

    /** Пиксели экрана — в клетки доски: на телефоне она повёрнута своей стороной вниз. */
    const scale = () => (2 * mini.big + 0.4) / Math.min(svg.clientWidth, svg.clientHeight);
    const turned = (x, y) => [x * cos - y * sin, x * sin + y * cos];
    const mine = () => mini.men.filter(([i]) => i === key.i);

    function paint() {
      const { big, men } = mini, edge = Number(mini.edge), view = big + 0.2, chosen = aim && men.find(([i, k]) => i === key.i && k === aim[0]);
      let arrow = '';
      if (chosen) {
        const [, , x, z] = chosen, far = Math.hypot(aim[1], aim[2]) || 1, ux = aim[1] / far, uz = aim[2] / far, long = 0.55 + far * 2.6;
        const side = (k, w) => `${(x + ux * k - uz * w).toFixed(2)} ${(z + uz * k + ux * w).toFixed(2)}`;
        arrow = `<path d="M${[side(0, 0.13), side(long, 0.13), side(long, 0.36), side(long + 0.6, 0), side(long, -0.36), side(long, -0.13), side(0, -0.13)].join('L')}Z" fill="var(--citron)"/>`;
      }
      svg.setAttribute('viewBox', `${-view} ${-view} ${2 * view} ${2 * view}`);
      svg.innerHTML = `<g transform="rotate(${((-spin * 180) / Math.PI).toFixed(2)})"><circle r="${edge}" fill="var(--plum-side)"/><circle r="${edge > LEAST ? edge - MELT : edge}" fill="var(--board)"/>
        ${men.map((man) => man.map(Number)).map(([i, , x, z]) => `${i === key.i ? `<circle cx="${x}" cy="${z}" r="${R + 0.09}" fill="var(--die)"/>` : ''}<circle cx="${x}" cy="${z}" r="${i === key.i ? R - 0.04 : R}" fill="var(--${key.hues[i]})"/>`).join('')}${arrow}</g>`;
    }

    touch(box, {
      down(event) {
        if (finger || !mini || mini.stage !== 'aim' || !mine().length) return;
        const area = svg.getBoundingClientRect(), k = scale();
        const [x, z] = turned((event.clientX - area.left - area.width / 2) * k, (event.clientY - area.top - area.height / 2) * k);
        const near = mine().sort((a, b) => Math.hypot(a[2] - x, a[3] - z) - Math.hypot(b[2] - x, b[3] - z))[0];
        finger = { id: event.pointerId, x: event.clientX, y: event.clientY, man: near[1] };
      },
      move(event) {
        if (!finger || event.pointerId !== finger.id || mini.stage !== 'aim') return;
        const dx = event.clientX - finger.x, dy = event.clientY - finger.y, far = Math.hypot(dx, dy);
        if (far < 12) return;
        const power = Math.min(1, far / 120) / far, [x, z] = turned(dx * power, dy * power);
        if (!aim) key.say(t('Есть прицел'), t('Можно поправить'));
        aim = [finger.man, Math.round(x * 100) / 100, Math.round(z * 100) / 100];
        key.keys([turn, ...aim]);
        paint();
      },
      up(event) {
        if (finger && event.pointerId === finger.id) finger = null;
      },
    });

    return {
      show(next) {
        if (!next) return;
        mini = next;
        const alive = mine().length > 0;
        if (mini.round !== turn) {
          turn = mini.round;
          aim = finger = null;
          key.keys(null);
        }
        box.classList.toggle('wait', mini.stage !== 'aim');
        if (!alive) key.rest(t('Шашек не осталось'), t('Смотри, кто останется последним'));
        else if (mini.stage === 'aim') !aim && key.say(t('Целься!'), t('Тяни от своей шашки'));
        else key.say(t('Залп!'), t('Смотри на телевизор'));
        if (mini.stage !== 'aim') aim = null;
        paint();
      },
      tell: () => key.buzz([50, 40, 120]),
    };
  },
};
