// Один кубик на весь экран:
//
//   const dice = createDice(view);
//   const value = await dice.roll();     // бросок, а потом число 1–6
//   dice.on('value', (value) => { … });  // или подписка на каждый бросок
//
// Пока кубик в движении, новый roll() ничего не делает и возвращает null.
// Несколько кубиков сразу — в handful.js.

import { HALF } from './physics.js';
import { createThrower, fairValue, poseAt, topValue } from './throw.js';
import { matrix, smooth, turnBetween } from './math.js';
import { panAt, sound } from '../sound/sound.js';

/** Волна на столе: быстро расходится и гаснет. */
export function ripple({ x, z, from, to, power, life, start }, now) {
  const k = Math.min(1, Math.max(0, (now - start) / 1000 / life));
  const fade = (1 - k) ** 2;
  const radius = to + (from - to) * fade;
  return { x, z, radius, width: 0.05 + 0.1 * radius, color: 'wave', power: power * fade };
}

const SPEED = 1.1; // во сколько раз быстрее показывать рассчитанный бросок
const PRESS = 0.065; // касание сначала прижимает кубик к столу, секунд

/** view — рисовальщик из render.js; calm — без волн и сжатия, если просят меньше движения. */
export function createDice(view, { calm = false } = {}) {
  const thrower = createThrower();
  const listeners = { throw: [], hit: [], value: [] };
  const emit = (name, data) => listeners[name].forEach((fn) => fn(data));
  const pose = { x: 0, y: 0, z: 0, rot: new Float32Array(9), size: 1, squash: 1, dim: 0, blur: null };

  let rest = null; // как кубик лежит сейчас
  let motion = null; // бросок, который сейчас показываем
  let waves = [];
  let ticking = false;
  let before = 0;
  let fresh = true; // движение только начинается
  let shown = false; // холст общий: пока на нём другая игра, этот кубик не рисуется

  /** Пружинит от касания и чуть сминается от ударов. */
  function squashAt(time) {
    if (calm || !motion) return 1;
    let s = 1;
    if (motion.press) {
      if (time < 0) s -= 0.075 * smooth(1 + time / PRESS);
      else s -= 0.075 * Math.cos((time * Math.PI) / 0.09) * Math.exp(-time / 0.07);
    }
    for (const hit of motion.hits) {
      const after = time - hit.t;
      if (after < 0) break;
      s -= Math.min(0.045, hit.power * 0.0022) * Math.sin((after * Math.PI) / 0.075) * Math.exp(-after / 0.055);
    }
    return s;
  }

  /** Стук отдаём весь сразу, пока кубик только взлетает: так он точно совпадёт с картинкой. */
  function racket({ hits, press }) {
    return sound.racket(hits.map(({ t, power, x, z }) => ({
      after: press + t / SPEED,
      force: Math.min(1, power / 22),
      pan: panAt(view.toScreen(x, 0, z).x),
      big: true,
    })));
  }

  function paint(time, shutter, now) {
    const squash = (pose.squash = squashAt(time));
    const here = motion ? poseAt(motion.path, time) : rest;
    const was = motion ? poseAt(motion.path, time - shutter) : rest;
    pose.x = here.x;
    pose.y = here.y - HALF * (1 - squash); // сжимается к столу, а не к своей середине
    pose.z = here.z;
    matrix(here.q, pose.rot);
    pose.blur = { x: here.x - was.x, y: here.y - was.y, z: here.z - was.z, ...turnBetween(was.q, here.q) };
    view.draw({ dice: [pose], waves: waves.map((wave) => ripple(wave, now)), fresh });
    fresh = false;
  }

  function wave(x, z, from, to, power, life, now) {
    if (calm) return;
    waves.push({ x, z, from, to, power, life, start: now });
    waves = waves.slice(-3);
  }

  function frame(now) {
    ticking = false;
    if (!shown) return;
    const step = Math.min(Math.max(now - before, 4), 34) / 1000;
    before = now;
    waves = waves.filter((w) => now - w.start < w.life * 1000);

    let finished = null;
    let time = 0;
    if (motion) {
      if (motion.start === null) {
        motion.start = now;
        motion.quiet = racket(motion);
      }
      time = (now - motion.start) / 1000 - motion.press;
      if (time > 0) time *= SPEED;
      while (motion.next < motion.hits.length && motion.hits[motion.next].t <= time) {
        const hit = motion.hits[motion.next++];
        const force = Math.min(1, hit.power / 22);
        if (force > 0.25) wave(hit.x, hit.z, 0.45, 1.1 + 1.5 * force, 0.42 * force, 0.55, now);
        emit('hit', { force, x: hit.x, z: hit.z });
      }
      if (time >= motion.length) {
        finished = motion;
        rest = motion.rest;
        motion = null;
      }
    }
    paint(time, step * SPEED * 0.5, now);
    if (motion || waves.length) tick();
    if (finished) {
      emit('value', finished.value);
      finished.done(finished.value);
    }
  }

  function tick() {
    if (ticking || !shown) return;
    ticking = true;
    requestAnimationFrame(frame);
  }

  function run(next, press) {
    before = performance.now();
    fresh = true;
    return new Promise((done) => {
      motion = { ...next, press, next: 0, start: null, done };
      emit('throw');
      tick();
    });
  }

  return {
    /**
     * Бросает кубик и возвращает обещание с числом. point — где коснулись
     * экрана { x, y }: кубик отпрыгнет от этого места. Если он ещё летит — null.
     * wanted — если кубик не решает, а показывает готовое число.
     */
    roll(point, wanted) {
      if (motion) return null;
      const value = wanted || fairValue();
      if (!rest) return run(thrower.fall(value), 0);
      let away = null;
      if (point) {
        const spot = view.spotAt(point.x, point.y);
        const far = Math.hypot(spot.x, spot.z);
        if (far > 0.5) away = { x: -spot.x / far, z: -spot.z / far };
        sound.hop(panAt(point.x));
        wave(spot.x, spot.z, 0.05, 1.9, 0.5, 0.5, performance.now());
      }
      let move = thrower.hop(rest, value, away);
      for (let i = 0; i < 8 && !view.fits(move.path); i++) move = thrower.hop(rest, value, away);
      return run(move, PRESS);
    },

    /** Перерисовать лежащий кубик: экран или камера изменились. */
    redraw() {
      if (!shown || !rest || motion) return;
      fresh = true;
      paint(0, 0, 0);
    },

    /** Показать кубик на холсте или убрать. */
    show(on) {
      shown = on;
      if (on && motion) tick();
    },

    /** Положить кубик в середину стола с поворотом q, без броска. */
    lay(q) {
      rest = { x: 0, y: HALF, z: 0, q };
    },

    /** Закончить бросок сразу, не показывая. */
    finish() {
      if (!motion) return;
      const { value, done, quiet } = motion;
      if (quiet) quiet();
      rest = motion.rest;
      motion = null;
      waves = [];
      emit('value', value);
      done(value);
    },

    /** События: throw — бросок начался, hit — удар о стол, value — выпало число. */
    on(name, fn) {
      listeners[name].push(fn);
      return () => (listeners[name] = listeners[name].filter((other) => other !== fn));
    },

    get busy() {
      return motion !== null;
    },

    /** Как повёрнут лежащий кубик, или null. */
    get turn() {
      return rest && !motion ? rest.q : null;
    },

    /** Число сверху или null, пока кубик летит. */
    get value() {
      return rest && !motion ? topValue(rest.q) : null;
    },
  };
}
