// Горсть кубиков для мини-игр:
//
//   const hand = createHandful(view, 6);
//   hand.put(0, { x: 0, z: 0, value: 5 });          // положить на стол
//   hand.plan([0, 1, 2], room);                     // придумать бросок заранее (можно и без этого)
//   await hand.toss([0, 1, 2], [4, 1, 6], room);    // бросить три кубика
//   await hand.fly(1, { x: 2, z: 3, size: 0.7 });   // перенести дугой
//   hand.shake([0, 1], [{ x: 0, z: 0 }, …]);        // трясти в руке, пока не полетят дальше
//   hand.mark(2, true); hand.dim(0, true);          // отметить, погасить
//
// Если кроме кубиков на столе есть фишки, горсть двигает и рисует и их: createHandful(view, 1,
// { crew }), где crew.step(время, секунд) — сделать шаг и ответить, движется ли кто-нибудь, а
// crew.poses — что рисовать, см. ludo/crew.js.
//
// Координаты — на столе, в ширинах кубика: x вправо, z к игроку.

import { HALF, HZ } from './physics.js';
import { TILT } from './camera.js';
import { AXES, FACES, heading, topValue } from './throw.js';
import { createPlan, toss } from './toss.js';
import { ripple } from './dice.js';
import { DEG, around, between, blend, matrix, mul, normalize, smooth, turnBetween, yaw } from './math.js';
import { panAt, sound } from '../sound/sound.js';

const SPEED = 1.45; // маленькие кубики и двигаются быстрее большого
const PRESS = 0.05; // касание сначала прижимает кубики к столу, секунд
const POP = 0.26; // за столько кубик вылетает из плитки игрока и вырастает
const SPECK = 0.06; // мельче этого кубик уже не рисуем: он ушёл игроку в телефон

const LIFT = 0.75; // на столько кубик приподнят над столом, когда его трясут
const SLIP = 0.2; // а за столько секунд бросок подхватывает его из руки
const THINK = 4, REST = 14; // мс: столько за раз придумываем бросок — и столько отдыхаем

const random = (a, b) => a + Math.random() * (b - a);

/** Где кубик через time секунд полёта по дорожке из toss.js. */
function poseAt({ pose, count }, time) {
  const f = Math.max(0, time * HZ), i = Math.floor(f);
  if (i >= count - 1) return pose(count - 1);
  const a = pose(i), b = pose(i + 1), k = f - i;
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k, q: blend(a.q, b.q, k) };
}

/** Поворот лежащего кубика: какое число сверху и на сколько градусов он развёрнут. */
const lying = (value, angle = 0) => mul(yaw(angle * DEG), between(AXES[FACES.indexOf(value)], [0, 1, 0]));

export function createHandful(view, total, { calm = false, crew = null } = {}) {
  const dice = Array.from({ length: total }, () => ({
    rest: { x: 0, y: HALF, z: 0, q: lying(1), size: 1 },
    motion: null,
    mark: 0, markGoal: 0,
    dim: 0, dimGoal: 0,
    pose: { x: 0, y: 0, z: 0, rot: new Float32Array(9), size: 1, squash: 1, dim: 0, blur: null },
  }));
  let waves = [];
  let zoom = null;
  let ticking = false;
  let before = 0;
  let fresh = true; // движение только начинается
  let shown = false;
  let next = null; // придуманный заранее бросок: { key, plan }
  let thinking = 0;
  const fist = { x: 0, z: 0, force: 1, quiet: 0 }; // рука, в которой трясут кубики: сдвиг, сила и до какого времени не стучать

  function at(die, time) {
    const m = die.motion;
    if (!m) return die.rest;
    if (m.pose) return m.pose;
    if (m.path) {
      const pose = poseAt(m.path, Math.max(0, time - PRESS) * SPEED);
      if (m.grip && time < SLIP) {
        // Бросили из руки, в которой трясли: первые мгновения кубик ещё там.
        const e = smooth(time / SLIP), mix = (a, b) => a + (b - a) * e, { grip } = m;
        return { x: mix(grip.x, pose.x), y: mix(grip.y, pose.y), z: mix(grip.z, pose.z), q: blend(grip.q, pose.q, e), size: mix(grip.size, 1) };
      }
      if (!m.out) return Object.assign({ size: die.rest.size }, pose);
      const late = 1 - smooth(time / POP), start = m.path.pose(0);
      return {
        x: pose.x + (m.out.x - start.x) * late,
        y: pose.y,
        z: pose.z + (m.out.z - start.z) * late,
        q: pose.q,
        size: 1 + (m.out.size - 1) * late,
      };
    }
    const k = Math.min(1, Math.max(0, time / m.time));
    const e = smooth(k);
    const lift = m.height * 4 * k * (1 - k);
    const size = m.from.size + (m.to.size - m.from.size) * e;
    return {
      x: m.from.x + (m.to.x - m.from.x) * e,
      y: m.from.y + (m.to.y - m.from.y) * e + lift,
      z: m.from.z + (m.to.z - m.from.z) * e,
      q: mul(around([1, 0, 0], -m.twirl * 2 * Math.PI * e), blend(m.from.q, m.to.q, e)),
      size,
    };
  }

  /** Кубик в руке: соседи его то и дело толкают, а он тянется обратно к своему месту. */
  function jostle(m, step, now) {
    const { force } = fist;
    m.kick -= step;
    if (m.kick <= 0) {
      m.kick = random(0.05, 0.12);
      m.off = [random(-0.2, 0.2), random(0, 0.4), random(-0.2, 0.2)];
      m.axis = normalize([random(-1, 1), random(-1, 1), random(-1, 1), 0]);
      m.speed = random(7, 17);
      if (m.loud && now > fist.quiet) {
        sound.rattle(Math.min(1, force) * random(0.3, 1), side(m.pose.x, m.pose.z));
        fist.quiet = now + random(40, 95) * (m.alone ? 2.5 : 1);
      }
    }
    const was = m.pose, { to } = m;
    const pull = 1 - Math.exp(-step / m.lag);
    m.pose = {
      x: was.x + (to.x + fist.x + m.off[0] * force - was.x) * pull,
      y: was.y + (to.y + LIFT + m.off[1] * force - was.y) * pull,
      z: was.z + (to.z + fist.z + m.off[2] * force - was.z) * pull,
      q: normalize(mul(around(m.axis, m.speed * force * step), was.q)),
      size: was.size + (to.size - was.size) * pull,
    };
    // Где он был полкадра назад — для смаза, как у остальных движений.
    m.was = { x: (was.x + m.pose.x) / 2, y: (was.y + m.pose.y) / 2, z: (was.z + m.pose.z) / 2, q: blend(was.q, m.pose.q, 0.5) };
  }

  /** Плавно подводит значение к цели; возвращает true, пока ещё движется. */
  function ease(die, key, step) {
    const goal = die[`${key}Goal`];
    die[key] += (goal - die[key]) * (1 - Math.exp(-step / 0.055));
    if (Math.abs(goal - die[key]) > 0.004) return true;
    die[key] = goal;
    return false;
  }

  /** По этим словам узнаём, что бросок придуман именно для этих кубиков. */
  const keyOf = (from, room) => JSON.stringify([from.map(({ x, z, q }) => [x, z, q]), room]);

  /** С какой стороны слышен звук от места (x, z) на столе. */
  const side = (x, z) => panAt(view.toScreen(x, 0, z).x);

  /** Весь стук броска отдаём сразу, пока кубики взлетают: так он точно совпадёт с картинкой. */
  function racket({ hits, clacks }) {
    const after = ({ t }) => PRESS + t / SPEED;
    return sound.racket(
      hits.map((hit) => ({ after: after(hit), force: Math.min(1, hit.power / 17), pan: side(hit.x, hit.z) })).concat(
        clacks.map((hit) => ({ after: after(hit), force: Math.min(1, hit.power / 8) * (hit.solid ? 0.5 : 1), pan: side(hit.x, hit.z), die: !hit.solid }))
      )
    );
  }

  /** Кубик опустили на стол: слышно, если это место видно. */
  function land({ to, height }) {
    if (height < 0.3 || to.size < 0.3) return;
    const spot = view.toScreen(to.x, 0, to.z);
    if (spot.y > 0) sound.land(panAt(spot.x));
  }

  function frame(now) {
    ticking = false;
    if (!shown) return;
    const step = Math.min(Math.max(now - before, 4), 34) / 1000;
    before = now;
    waves = waves.filter((w) => now - w.start < w.life * 1000);
    let busy = waves.length > 0;
    const done = [];

    if (zoom) {
      if (zoom.start === null) zoom.start = now;
      const k = Math.min(1, (now - zoom.start) / 1000 / zoom.time);
      const e = smooth(k);
      const mix = (a, b) => a + (b - a) * e;
      const { from, to } = zoom;
      view.aim(k === 1 ? to : {
        x: mix(from.x, to.x),
        y: mix(from.y, to.y),
        unit: from.unit * (to.unit / from.unit) ** e,
        far: from.far * (to.far / from.far) ** e,
        tilt: mix(from.tilt || TILT, to.tilt || TILT),
      });
      if (k === 1) {
        done.push(zoom.done);
        zoom = null;
      } else busy = true;
    }

    if (crew) busy = crew.step(now, step) || busy;
    for (const die of dice) {
      busy = ease(die, 'mark', step) || busy;
      busy = ease(die, 'dim', step) || busy;
      const m = die.motion;
      let time = 0;
      if (m) {
        if (m.start === null) {
          m.start = now + m.delay * 1000;
          if (m.noise) m.quiet = racket(m.noise);
        }
        time = (now - m.start) / 1000;
        if (m.pose) jostle(m, step, now);
        while (m.hits && m.hits.length && m.hits[0].t / SPEED + PRESS <= time) {
          const hit = m.hits.shift();
          if (!calm) waves.push({ x: hit.x, z: hit.z, from: 0.35, to: 1.15, power: 0.3, life: 0.4, start: now });
        }
        if (time >= m.time) {
          die.rest = m.to;
          die.motion = null;
          if (!m.path) land(m);
          done.push(m.done);
        } else busy = true;
      }
      const here = at(die, time);
      const was = m && m.was ? m.was : at(die, time - step * 0.5);
      const p = die.pose;
      const squash = m && m.path && !m.out && !calm ? squashAt(time) : 1;
      Object.assign(p, { x: here.x, y: here.y - HALF * here.size * (1 - squash), z: here.z, size: here.size, squash, dim: die.dim });
      matrix(here.q, p.rot);
      p.blur = { x: here.x - was.x, y: here.y - was.y, z: here.z - was.z, ...turnBetween(was.q, here.q) };
    }

    paint(now);
    if (busy) tick();
    done.forEach((fn) => fn());
  }

  function squashAt(time) {
    if (time < 0) return 1;
    if (time < PRESS) return 1 - 0.07 * smooth(time / PRESS);
    const after = time - PRESS;
    return 1 - 0.07 * Math.cos((after * Math.PI) / 0.07) * Math.exp(-after / 0.05);
  }

  function paint(now) {
    view.draw({
      fresh,
      dice: dice.map((die) => die.pose).filter((pose) => pose.size > SPECK),
      pawns: crew ? crew.poses : [],
      waves: waves.map((wave) => ripple(wave, now)),
      marks: dice.filter((die) => die.mark > 0).map((die) => ({
        x: die.pose.x,
        z: die.pose.z,
        radius: HALF * die.pose.size + 0.17 - 0.08 * (1 - die.mark),
        width: 0.085,
        color: 'one',
        power: die.mark * Math.max(0, 1 - (die.pose.y - HALF * die.pose.size) * 3),
        square: 1,
        angle: heading(die.rest.q) * DEG,
      })),
    });
    fresh = false;
  }

  function tick() {
    if (ticking || !shown) return;
    ticking = true;
    requestAnimationFrame(frame);
  }

  function wake() {
    if (!ticking) {
      before = performance.now();
      fresh = true;
    }
    tick();
  }

  if (crew) crew.wake = wake;

  /** Кубик перехватили в полёте: тот, кто ждал конца, дальше не ждёт. */
  function stop({ motion }) {
    if (!motion) return;
    if (motion.quiet) motion.quiet();
    motion.done();
  }

  return {
    total,

    /** Показать горсть или убрать её с холста. */
    show(on) {
      shown = on;
      if (on) wake();
    },

    /** Положить кубик на стол сразу, без движения: числом value вверх или с поворотом q. */
    put(i, { x, z, value = topValue(dice[i].rest.q), angle = 0, size = 1, q = lying(value, angle) }) {
      const die = dice[i];
      stop(die);
      die.motion = null;
      die.rest = { x, y: HALF * size, z, q, size };
      wake();
    },

    /**
     * Перенести кубик дугой: место, размер и разворот меняются, а число сверху — только
     * если указать value. twirl — сколько раз кубик перевернётся в полёте.
     */
    fly(i, { x, z, angle = 0, size = 1, value = 0 }, { delay = 0, time = 0.45, height = 1.1, twirl = 0 } = {}) {
      const die = dice[i];
      const now = performance.now();
      const from = die.motion ? at(die, die.motion.start === null ? 0 : (now - die.motion.start) / 1000) : die.rest;
      stop(die);
      const q = value ? lying(value, angle) : mul(yaw((angle - heading(die.rest.q)) * DEG), die.rest.q);
      const to = { x, y: HALF * size, z, q, size };
      return new Promise((done) => {
        die.motion = { from, to, delay, time, height, twirl, start: null, done };
        wake();
      });
    },

    /**
     * Придумать бросок заранее, понемногу, пока игрок не бросил: на телевизоре это долго, и
     * без этого картинка перед броском замирала бы. spots — если перед броском кубики
     * переложат: где они тогда окажутся. Не угадали — toss() придумает заново.
     */
    plan(which, room, spots = null) {
      const from = which.map((i, k) => {
        const { x, z, q } = dice[i].motion ? dice[i].motion.to : dice[i].rest;
        return Object.assign({ x, z, q }, spots && { x: spots[k].x, z: spots[k].z });
      });
      const key = keyOf(from, room);
      if (next && next.key === key) return;
      const mine = (next = { key, plan: createPlan(from, room) });
      clearTimeout(thinking);
      const think = () => {
        if (next === mine && !mine.plan.work(THINK)) thinking = setTimeout(think, ticking ? REST : 1);
      };
      thinking = setTimeout(think, REST);
    },

    /**
     * Бросить кубики which так, чтобы выпали числа values. Остальные лежат, где
     * лежали: место для броска (room) должно их не задевать. out — откуда вылетает
     * каждый кубик { x, z, size }, если до броска его на столе не было.
     */
    toss(which, values, room, out = null) {
      const from = which.map((i) => dice[i].rest);
      const ready = next && next.key === keyOf(from, room) ? next.plan : undefined;
      clearTimeout(thinking);
      next = null;
      const run = toss(from, values, room, ready);
      return Promise.all(which.map((i, k) => new Promise((done) => {
        const path = run.paths[k], { rest, length } = path;
        const hits = run.hits.filter((hit) => hit.i === k).slice(0, 1);
        const grip = dice[i].motion && dice[i].motion.pose;
        stop(dice[i]);
        dice[i].motion = { path, out: out && out[k], grip, to: Object.assign({ size: 1 }, rest), hits, delay: 0, time: PRESS + length / SPEED, start: null, done };
        if (!k) dice[i].motion.noise = run; // стук у всей горсти общий
        wake();
      })));
    },

    /**
     * Взять кубики which в руку: каждый трясётся вокруг своего места spots[k], пока его не
     * отправят лететь дальше. loud — слышно, как они стучат друг о друга.
     */
    shake(which, spots, { loud = false } = {}) {
      Object.assign(fist, { x: 0, z: 0, force: 1 });
      if (calm) return;
      which.forEach((i, k) => {
        const die = dice[i], { x, z, size = 1 } = spots[k];
        const pose = Object.assign({}, die.motion ? at(die, die.motion.start === null ? 0 : (performance.now() - die.motion.start) / 1000) : die.rest);
        stop(die);
        const to = { x, y: HALF * size, z, q: die.rest.q, size };
        die.motion = { pose, to, loud, alone: which.length < 2, kick: 0, lag: random(0.035, 0.075), delay: 0, time: Infinity, start: null, done() {} };
      });
      wake();
    },

    /** Кубики which отпустили, не бросив: они ложатся, как лежали. */
    drop(which) {
      for (const i of which) {
        const { motion, rest } = dice[i];
        if (motion && motion.pose) dice[i].motion = { from: motion.pose, to: rest, delay: 0, time: 0.26, height: 0, twirl: 0, start: null, done() {} };
      }
      wake();
    },

    /** Трясут ли сейчас кубик i. */
    shaking: (i) => Boolean(dice[i].motion && dice[i].motion.pose),

    /** Рука с кубиками сдвинулась на (x, z) от того места, где их взяли; force — как сильно трясёт. */
    lead(x, z, force = 1) {
      Object.assign(fist, { x, z, force });
    },

    mark(i, on) {
      dice[i].markGoal = on ? 1 : 0;
      wake();
    },

    dim(i, on) {
      dice[i].dimGoal = on ? 1 : 0;
      wake();
    },

    /** Волна от касания, если точка на столе. */
    ripple(x, z) {
      if (calm) return;
      waves.push({ x, z, from: 0.1, to: 3.4, power: 0.45, life: 0.5, start: performance.now() });
      wake();
    },

    /** Плавно перевести камеру из одного положения в другое (см. aim в render.js). */
    zoom(from, to, time = 0.7) {
      return new Promise((done) => {
        zoom = { from, to, time, start: null, done };
        wake();
      });
    },

    /** Где кубик лежит (или куда летит) и что на нём выпало. */
    look(i) {
      const { x, z, size, q } = dice[i].motion ? dice[i].motion.to : dice[i].rest;
      return { x, z, size, value: topValue(q) };
    },

    /** Какой из кубиков which под этой точкой экрана; палец толстый, поэтому с запасом. −1 — мимо. */
    near(x, y, which) {
      let best = -1, close = 1;
      for (const i of which) {
        const { x: at, z, size } = this.look(i);
        const spot = view.toScreen(at, HALF * size, z);
        const away = Math.hypot(spot.x - x, spot.y - y) / Math.max(spot.size * size * 0.85, 34);
        if (away < close) {
          best = i;
          close = away;
        }
      }
      return best;
    },

    /** Как повёрнут лежащий кубик i. */
    turn: (i) => dice[i].rest.q,

    get moving() {
      return dice.some((die) => die.motion);
    },

    redraw: wake,
  };
}

