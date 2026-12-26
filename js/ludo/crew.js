// Фишки на поле: кто где стоит и как прыгает. Рисует их та же кисть, что и кубик, поэтому и
// кадры отсчитывает горсть кубиков: createHandful(view, 1, { crew }).
//
// Места — в клетках поля, как в field.js; сколько клетка занимает на столе, говорит fit().

import { TALL } from '../dice/shapes.js';
import { around, matrix, smooth } from '../dice/math.js';

export const SIZE = 0.78; // ширина подошвы в клетках
export const HEIGHT = TALL * SIZE;

const PACE = 0.2, HURRY = 0.155; // секунд на клетку: сначала и если идти далеко
const HOP = 0.5; // высота прыжка в клетках
const GROUND = 0.12; // какую часть прыжка фишка прижимается к полю
const PRESS = 0.17; // и насколько сплющивается
const CALL = 1.15, SHY = 0.36; // фишка, которой можно пойти, раз в столько секунд подскакивает, и столько это длится

const UP = matrix([0, 0, 0, 1]);

/** Прыжок по дуге: k от 0 до 1. Возвращает, какая часть пути пройдена, высоту от 0 до 1 и сжатие. */
function hop(k) {
  const u = Math.min(1, Math.max(0, (k - GROUND) / (1 - 2 * GROUND)));
  const edge = k < GROUND ? 1 - k / GROUND : k > 1 - GROUND ? 1 - (1 - k) / GROUND : 0;
  return { way: u, up: 4 * u * (1 - u), squash: (1 - PRESS * smooth(edge)) * (1 + 0.1 * Math.sin(Math.PI * u)) };
}

export function createCrew({ calm = false } = {}) {
  let men = [];
  let scale = 1; // ширина клетки в ширинах кубика
  const crew = {
    poses: [],
    wake() {}, // сюда горсть кладёт «пора рисовать»

    fit(next) {
      scale = next;
      crew.wake();
    },

    /** Новый набор фишек: list — их цвета и места { color, x, y }. */
    cast(list) {
      men.forEach(stop);
      men = list.map(({ color, x, y }) => ({
        x, y,
        motion: null,
        landed: -1e4, // когда фишка последний раз коснулась поля: ещё немного она пружинит
        call: -1, // если ею можно пойти — какая она по счёту
        pose: { x: 0, y: 0, z: 0, rot: UP, size: 1, squash: 1, dim: 0, color, blur: null },
      }));
      crew.show(true);
    },

    /** Рисовать ли фишки: пока камера едет к столу, их на нём ещё нет. */
    show(on) {
      crew.poses = on ? men.map(({ pose }) => pose) : [];
      crew.wake();
    },

    /** Все фишки сыплются на свои места сверху; step(n) — упала n-я. */
    drop({ step = () => {} } = {}) {
      crew.show(true);
      return Promise.all(men.map((man, i) => start(man, [man.x, man.y], {
        time: calm ? 0.01 : 0.42, delay: calm ? 0 : i * 0.035, step, done: i, last: i + 1,
        pose: (t) => ({ x: man.x, y: man.y, up: calm ? 0 : 9 * (1 - (t / 0.42) ** 2), squash: 1.06, steps: i }),
      })));
    },

    /** Где стоит фишка i. */
    where: (i) => [men[i].x, men[i].y],

    /** Поставить сразу, без движения. */
    put(i, x, y) {
      const man = men[i];
      if (man.x === x && man.y === y && !man.motion) return;
      stop(man);
      Object.assign(man, { x, y });
      crew.wake();
    },

    /** Пойти по клеткам route, прыгая с одной на другую; step(n) — коснулась n-й. high — последний прыжок выше. */
    walk(i, route, { step = () => {}, high = 1 } = {}) {
      const man = men[i], pace = Math.max(HURRY, PACE - 0.009 * (route.length - 1));
      const spots = [[man.x, man.y]].concat(route), last = route.length;
      const time = calm ? 0.01 : pace * (last - 1) + pace * Math.sqrt(high);
      return start(man, route[last - 1], {
        time, step, done: 0, last,
        pose(t) {
          const n = Math.min(last - 1, Math.floor(t / pace)), long = n === last - 1 ? time - pace * n : pace;
          const { way, up, squash } = hop(Math.min(1, (t - pace * n) / long));
          const [a, b] = [spots[n], spots[n + 1]];
          return { x: a[0] + (b[0] - a[0]) * way, y: a[1] + (b[1] - a[1]) * way, up: up * HOP * (n === last - 1 ? high : 1), squash, steps: n };
        },
      });
    },

    /** Перелететь на место дугой: со старта, из дома или обратно, когда съели. spin — сколько раз перевернуться. */
    leap(i, [x, y], { time = 0.55, high = 1.6, spin = 0, delay = 0 } = {}) {
      const man = men[i], from = [man.x, man.y], long = calm ? 0.01 : time;
      const far = Math.hypot(x - from[0], y - from[1]) || 1, axis = [(y - from[1]) / far, 0, -(x - from[0]) / far];
      return start(man, [x, y], {
        time: long, delay,
        pose(t) {
          const { way, up, squash } = hop(t / long);
          return { x: from[0] + (x - from[0]) * way, y: from[1] + (y - from[1]) * way, up: up * high, squash, turn: spin && way < 1 ? around(axis, spin * 2 * Math.PI * smooth(way)) : null };
        },
      });
    },

    /** Какими фишками можно пойти: они по очереди подскакивают. */
    call(list) {
      men.forEach((man, i) => (man.call = calm ? -1 : list.indexOf(i)));
      crew.wake();
    },

    dim(i, dim) {
      men[i].pose.dim = dim;
      crew.wake();
    },

    get busy() {
      return men.some(({ motion }) => motion);
    },

    /** Кадр: now — время в мс, step — сколько секунд прошло. true — ещё кто-то движется. */
    step(now, step) {
      let busy = false;
      const landed = [];
      for (const man of men) {
        const { motion: m, pose } = man;
        let here = { x: man.x, y: man.y, up: 0, squash: 1 }, was = null;
        if (m) {
          if (m.start === null) m.start = now + (m.delay || 0) * 1000;
          const time = Math.max(0, (now - m.start) / 1000);
          here = m.pose(Math.min(time, m.time));
          was = m.pose(Math.min(Math.max(0, time - step * 0.5), m.time));
          for (; m.step && m.done < (time >= m.time ? m.last : here.steps); m.done++) landed.push(m.step.bind(null, m.done + 1));
          if (time >= m.time) {
            [man.x, man.y] = m.to;
            man.motion = null;
            man.landed = now;
            landed.push(m.end);
            was = null;
          }
          busy = true;
        }
        const since = (now - man.landed) / 1000;
        if (since < 0.4 && !man.motion && !calm) {
          here.squash = 1 - PRESS * Math.exp(-since / 0.07) * Math.cos(since / 0.045);
          busy = true;
        }
        if (man.call >= 0 && !man.motion) {
          const time = (now / 1000 + CALL - man.call * 0.17) % CALL;
          if (time < SHY) {
            const { up, squash } = hop(time / SHY);
            here.up = up * 0.34;
            here.squash = squash;
          }
          busy = true;
        }
        set(pose, here, was);
      }
      landed.forEach((fn) => fn());
      return busy;
    },
  };

  function set(pose, { x, y, up, squash, turn }, was) {
    const size = SIZE * scale;
    Object.assign(pose, { x: (x - 5) * scale, y: up * scale, z: (y - 5) * scale, size, squash, rot: UP, blur: null });
    if (was) pose.blur = { x: (x - was.x) * scale, y: (up - was.up) * scale, z: (y - was.y) * scale };
    if (!turn) return;
    // Кувыркается вокруг своей середины, а не вокруг подошвы.
    const rot = matrix(turn, new Float32Array(9)), half = 0.6 * size;
    pose.rot = rot;
    pose.x -= rot[3] * half;
    pose.y += half * (1 - rot[4]);
    pose.z -= rot[5] * half;
  }

  /** Фишку перехватили по дороге: тот, кто ждал конца, дальше не ждёт. */
  function stop(man) {
    const { motion } = man;
    man.motion = null;
    if (motion) motion.end();
  }

  function start(man, to, motion) {
    stop(man);
    return new Promise((end) => {
      man.motion = Object.assign({ start: null, to, end }, motion);
      crew.wake();
    });
  }

  return crew;
}
