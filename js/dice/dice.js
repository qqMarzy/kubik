// Кубик целиком. Мини-играм нужен только этот файл:
//
//   const dice = createDice(canvas, { colors });
//   const value = await dice.roll();     // бросок, а потом число 1–6
//   dice.on('value', (value) => { … });  // или подписка на каждый бросок
//
// Пока кубик в движении, новый roll() ничего не делает и возвращает null.

import { HALF } from './physics.js';
import { createThrower, fairValue, poseAt, topValue } from './throw.js';
import { createRenderer } from './render.js';
import { matrix, smooth, turnBetween } from './math.js';

const SPEED = 1.1; // во сколько раз быстрее показывать рассчитанный бросок
const PRESS = 0.065; // касание сначала прижимает кубик к столу, секунд

/**
 * colors — цвета в виде #rrggbb: table, shade, wave, body, pip, one;
 * calm — без волн и сжатия, для тех, кто просит меньше движения.
 */
export function createDice(canvas, { colors, calm = false }) {
  const view = createRenderer(canvas, colors);
  const thrower = createThrower();
  const listeners = { throw: [], hit: [], value: [] };
  const emit = (name, data) => listeners[name].forEach((fn) => fn(data));
  const pose = { x: 0, y: 0, z: 0, rot: new Float32Array(9) };

  let rest = null; // как кубик лежит сейчас
  let motion = null; // бросок, который сейчас показываем
  let waves = [];
  let ticking = false;
  let before = 0;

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

  function paint(time, shutter, now) {
    const squash = squashAt(time);
    const here = motion ? poseAt(motion.path, time) : rest;
    const was = motion ? poseAt(motion.path, time - shutter) : rest;
    pose.x = here.x;
    pose.y = here.y - HALF * (1 - squash); // сжимается к столу, а не к своей середине
    pose.z = here.z;
    matrix(here.q, pose.rot);
    const blur = { x: here.x - was.x, y: here.y - was.y, z: here.z - was.z, ...turnBetween(was.q, here.q) };
    const rings = waves.map((wave) => {
      const k = Math.min(1, Math.max(0, (now - wave.start) / 1000 / wave.life));
      const fade = (1 - k) ** 2;
      return { x: wave.x, z: wave.z, radius: wave.to + (wave.from - wave.to) * fade, power: wave.power * fade };
    });
    view.draw(pose, blur, squash, rings);
  }

  function wave(x, z, from, to, power, life, now) {
    if (calm) return;
    waves.push({ x, z, from, to, power, life, start: now });
    waves = waves.slice(-3);
  }

  function frame(now) {
    ticking = false;
    const step = Math.min(Math.max(now - before, 4), 34) / 1000;
    before = now;
    waves = waves.filter((w) => now - w.start < w.life * 1000);

    let finished = null;
    let time = 0;
    if (motion) {
      motion.start ??= now;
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
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(frame);
  }

  function run(next, press) {
    before = performance.now();
    return new Promise((done) => {
      motion = { ...next, press, next: 0, start: null, done };
      emit('throw');
      tick();
    });
  }

  view.onRestore(() => rest && !motion && paint(0, 0, 0));

  return {
    /**
     * Бросает кубик и возвращает обещание с числом. point — где коснулись
     * экрана { x, y }: кубик отпрыгнет от этого места. Если он ещё летит — null.
     */
    roll(point) {
      if (motion) return null;
      const value = fairValue();
      if (!rest) return run(thrower.fall(value), 0);
      let away = null;
      if (point) {
        const spot = view.spotAt(point.x, point.y);
        const far = Math.hypot(spot.x, spot.z);
        if (far > 0.5) away = { x: -spot.x / far, z: -spot.z / far };
        wave(spot.x, spot.z, 0.05, 1.9, 0.5, 0.5, performance.now());
      }
      let move = thrower.hop(rest, value, away);
      for (let i = 0; i < 8 && !view.fits(move.path); i++) move = thrower.hop(rest, value, away);
      return run(move, PRESS);
    },

    /** Размер экрана, место и ширина кубика — см. resize в render.js. */
    resize(screen) {
      view.resize(screen);
      if (rest && !motion) paint(0, 0, 0);
    },

    /** События: throw — бросок начался, hit — удар о стол, value — выпало число. */
    on(name, fn) {
      listeners[name].push(fn);
      return () => (listeners[name] = listeners[name].filter((other) => other !== fn));
    },

    get busy() {
      return motion !== null;
    },

    /** Число сверху или null, пока кубик летит. */
    get value() {
      return rest && !motion ? topValue(rest.q) : null;
    },
  };
}
