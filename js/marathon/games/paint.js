// Мини-игра «Закрась поле»: каждая фишка красит пол своим цветом, у кого больше — тот и выиграл.

import { createStick } from '../keys.js';
import { fit, ranking } from '../plan.js';
import { createWalkers, spread } from '../walkers.js';
import { percent, t } from '../../lang.js';

const FINE = 5; // клеточек, по которым считаем площадь, в одной клетке поля
const TIME = 48; // секунд
const HIDE = 9; // за столько секунд до конца счёт прячется: кто выиграл, видно только в конце
const SPEED = 3.5, WIDE = 0.5; // клеток в секунду и половина ширины валика
const BONUS = 4200; // мс: раз в столько на поле падает подарок
const LASTS = 5.5; // секунд действует
const SPLASH = 1.75; // радиус кляксы

const GIFTS = {
  fast: '<svg viewBox="0 0 24 24"><path d="M13.6 2 5 13.4h5.4L9.6 22 19 9.8h-5.8z" fill="var(--pip)"/></svg>',
  wide: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="15" height="6.4" rx="2" fill="var(--pip)"/><path d="M18 7h3v5.4h-9V15" fill="none" stroke="var(--pip)" stroke-width="2"/><rect x="10.4" y="15" width="3.2" height="7" rx="1.2" fill="var(--pip)"/></svg>',
  splash: '<svg viewBox="0 0 24 24"><path d="M12 2.6c3.6 4.7 6 7.6 6 11a6 6 0 0 1-12 0c0-3.4 2.4-6.3 6-11z" fill="var(--pip)"/></svg>',
};

export const paint = {
  id: 'paint',
  title: () => t('Закрась поле'),
  rule: () => t('Крась пол своим цветом, чужое тоже можно закрасить. Лови подарки: скорость, широкий след и кляксу. Побеждает самая большая площадь'),
  how: () => t('Положи палец на экран и веди: фишка бежит туда же'),
  more: () => [
    t('Молния — скорость, валик — широкий след, капля — клякса вокруг тебя.'),
    t('Последние секунды счёт спрятан: кто впереди, видно только в конце.'),
  ],

  tv(scene) {
    const { players, n } = scene;
    const W = fit(n, 12, 14, 16), D = fit(n, 7, 8, 9);
    const plane = scene.plane({ w: W, d: D, edge: 0.3, rect: () => scene.field({ side: 9, top: 5, bottom: 14 }) });
    plane.draw(() => plane.slab(0.4));
    const { pen } = plane.sheet(672 / W, { keep: true });
    const css = getComputedStyle(document.documentElement);
    const colors = players.map(({ hue }) => css.getPropertyValue(`--${hue}`));
    const owner = new Uint8Array(W * FINE * D * FINE), area = players.map(() => 0);
    const boost = players.map(() => ({ fast: 0, wide: 0 }));
    const walkers = createWalkers(scene, plane, players, spread(n, W, D, 1.3), { speed: (i) => SPEED * (boost[i].fast > 0 ? 1.65 : 1) });
    let gifts = [];
    let told = 0;

    /** Закрасить круг: и на глазах, и в подсчёте. */
    function blot(i, x, z, r) {
      for (let row = Math.max(0, Math.floor((z - r) * FINE)); row < Math.min(D * FINE, (z + r) * FINE); row++) {
        for (let col = Math.max(0, Math.floor((x - r) * FINE)); col < Math.min(W * FINE, (x + r) * FINE); col++) {
          if (((col + 0.5) / FINE - x) ** 2 + ((row + 0.5) / FINE - z) ** 2 > r * r) continue;
          const at = row * W * FINE + col, was = owner[at];
          if (was === i + 1) continue;
          if (was) area[was - 1]--;
          owner[at] = i + 1;
          area[i]++;
        }
      }
    }

    function dot(x, z, r) {
      pen.beginPath();
      pen.arc(x, z, r, 0, 7);
      pen.fill();
    }

    function roll(one, x, z) {
      const r = WIDE * (boost[one.i].wide > 0 ? 1.75 : 1);
      pen.strokeStyle = pen.fillStyle = colors[one.i];
      pen.lineWidth = r * 2;
      pen.lineCap = 'round';
      pen.beginPath();
      pen.moveTo(x, z);
      pen.lineTo(one.x, one.z);
      pen.stroke();
      // Живая краска: по краям валика брызги.
      if (Math.random() < 0.5) {
        const a = scene.random(0, 7);
        dot(one.x + Math.cos(a) * r * 1.02, one.z + Math.sin(a) * r * 1.02, scene.random(0.05, 0.16));
      }
      blot(one.i, one.x, one.z, r);
    }

    function splash(one) {
      pen.fillStyle = colors[one.i];
      dot(one.x, one.z, SPLASH * 0.86);
      for (let k = 0; k < 15; k++) {
        const a = (k / 15) * 2 * Math.PI + scene.random(-0.15, 0.15), far = SPLASH * scene.random(0.72, 1.12);
        dot(one.x + Math.cos(a) * far, one.z + Math.sin(a) * far, scene.random(0.14, 0.42));
      }
      blot(one.i, one.x, one.z, SPLASH);
      scene.sound.splat(scene.pan(plane.spot(one.x, one.z).x));
      const { x, y } = plane.spot(one.x, one.z);
      scene.fx.pop(x, y, { count: 20, power: 0.4, life: 0.9 });
    }

    function drop() {
      if (gifts.length < 3) {
        const kind = scene.pick(Object.keys(GIFTS));
        let spot = null;
        for (let k = 0; k < 20 && !spot; k++) {
          const next = [scene.random(1, W - 1), scene.random(1, D - 1)];
          if (walkers.list.every(({ x, z }) => Math.hypot(x - next[0], z - next[1]) > 2) && gifts.every(({ x, z }) => Math.hypot(x - next[0], z - next[1]) > 2)) spot = next;
        }
        if (spot) {
          const man = plane.figure([{ shape: 'disc', color: 'snow', size: 0.86 }]);
          man.badge(GIFTS[kind], 0.2);
          gifts.push({ kind, x: spot[0], z: spot[1], up: 5, fall: 0, man });
          scene.sound.whoosh(0.08);
        }
      }
      scene.after(BONUS * (n > 4 ? 0.7 : 1), drop);
    }

    function take(one, gift) {
      plane.drop(gift.man);
      gifts = gifts.filter((other) => other !== gift);
      if (gift.kind === 'splash') splash(one);
      else {
        boost[one.i][gift.kind] = LASTS;
        scene.sound.coin(scene.pan(plane.spot(one.x, one.z).x));
      }
      scene.tell(one.i, { gift: 1 });
    }

    const share = (i) => percent(area[i] / owner.length);

    function end() {
      walkers.list.forEach((one) => (one.keys = [0, 0]));
      players.forEach(({ i }) => scene.seat(i, share(i), area[i] === Math.max(...area) ? 'lead' : ''));
      scene.sound.last();
      scene.after(700, () => scene.finish(ranking(area)));
    }

    return {
      start() {
        scene.timer(TIME, end);
        scene.after(1800, drop);
      },
      keys(i, keys) {
        walkers.list[i].keys = keys;
      },
      frame(passed, live) {
        const was = walkers.list.map(({ x, z }) => [x, z]);
        if (live) walkers.step(passed);
        walkers.draw(passed);
        if (!live) return;
        const running = scene.left > 0;
        walkers.list.forEach((one, i) => {
          boost[i].fast -= passed;
          boost[i].wide -= passed;
          one.grow = boost[i].wide > 0 ? 1.18 : 1;
          if (!running) return;
          roll(one, ...was[i]);
          const gift = gifts.find(({ x, z, up }) => up < 0.5 && Math.hypot(x - one.x, z - one.z) < 0.75);
          if (gift) take(one, gift);
        });
        gifts.forEach((gift) => {
          if (gift.up > 0) {
            gift.fall += 22 * passed;
            gift.up = Math.max(0, gift.up - gift.fall * passed);
          }
          gift.man.put(gift.x, gift.z, gift.up);
        });
        told -= passed;
        if (told > 0 || !running) return;
        told = 0.4;
        const secret = scene.left < HIDE;
        players.forEach(({ i }) => scene.seat(i, secret ? '?' : share(i)));
      },
    };
  },

  pad(key) {
    createStick(key.root, { on: (keys) => key.keys(keys) });
    return {
      show: () => key.say(t('Крась!'), t('Веди пальцем и смотри на телевизор')),
      tell: ({ gift }) => gift && key.buzz(40),
    };
  },
};
