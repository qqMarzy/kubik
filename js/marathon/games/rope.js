// Мини-игра «Канатоходцы»: идёшь по канату сам, а палец или наклон телефона держит равновесие.

import { createStick } from '../keys.js';
import { ranking } from '../plan.js';
import { tilt } from '../tilt.js';
import { t } from '../../lang.js';

const ROW = 2.75; // клеток на ряд; клетка — ширина фишки
const EDGE = 1.5; // площадка по краям каната
const WALK = 1 / 30; // доля каната в секунду, если держаться ровно
const LIMIT = 70; // секунд
const FALL = 0.98; // радиан: дальше уже не удержаться
const BACK = 0.06; // на столько отбрасывает падение
const HANG = 1.5; // секунд висит вниз головой
// Подобрано на «игроках», которые замечают наклон через 0,2–0,45 секунды и ошибаются: ловкие проходят
// за сорок секунд, растерянные — за шестьдесят, и никто не застревает.
const PULL = 2.2, PUSH = 5.4, SLOW = 4.2; // как падает, как слушается, как гасит раскачку
const WIND = [1.7, 0.25, 4]; // сила первого порыва, прибавка с каждым и предел
const BIRD = 2.3, SWAY = 0.6; // сколько тянет птица и сколько просто качает
const KIND = [0.18, 0.3]; // после каждого падения помехи слабее на столько, но не меньше…
const TRIED = 0.4; // …если перед падением палец работал хотя бы столько секунд: брошенный телефон сам не пройдёт

const FEATHERS = `<svg viewBox="0 0 60 44"><path d="M8 26q-9-3-7-9 8 4 14 2z" fill="var(--die-side)"/><path d="M12 24q3-13 18-13 6-8 15-6 7 2 7 9l7 4-8 2q-3 14-19 14-15 0-20-10z" fill="var(--die)"/><path d="M17 23q8-7 18 0-7 8-18 0z" fill="var(--die-side)"/><circle cx="45" cy="13" r="2.6" fill="var(--pip)"/><path d="M52 15l8 3-8 2z" fill="var(--orange)"/><path d="M27 33v8M35 33v8" stroke="var(--orange)" stroke-width="3" stroke-linecap="round"/></svg>`;

export const rope = {
  id: 'rope',
  title: () => t('Канатоходцы'),
  rule: () => t('Фишка идёт сама, а ты держи её ровно: чем меньше качает, тем она быстрее. Берегись ветра и птиц!'),
  how: () => t('Веди пальцем влево и вправо: куда ведёшь, туда фишка и наклоняется'),
  more: () => [
    t('Держать равновесие можно и наклоном телефона.'),
    t('Упадёшь — повисишь вниз головой и чуть отступишь назад, зато дальше помехи слабее.'),
  ],

  tv(scene) {
    const { players, n } = scene;
    const cols = n > 4 ? 2 : 1, rows = Math.ceil(n / cols);
    const cell = Math.min(11, 78 / (rows * ROW)); // в сотых долях высоты экрана
    const w = Math.round(158 / cell), gap = cols > 1 ? 1.2 : 0, long = (w - gap) / cols;
    const plane = scene.plane({ w, d: 1, tilt: 12, edge: 0, far: 60, high: rows * ROW - 0.55, rect: () => scene.field({ side: 9, top: 6, bottom: 17 }) });
    const place = (i) => ({ x0: (i % cols) * (long + gap), up: (rows - 1 - Math.floor(i / cols)) * ROW });
    const sag = (k) => -0.3 * 4 * k * (1 - k); // канат провисает посередине

    const men = players.map((one, i) => {
      const man = plane.figure([{ color: one.hue, size: 1 }], one.name);
      const pole = man.badge('<u></u>', 0.62);
      pole.className = 'pole';
      const over = man.badge('', 1.62);
      over.className = 'pole';
      over.append(man.el.querySelector('.tag')); // имя поднимается вместе с фишкой
      man.el.classList.add('named');
      return { i, man, pole, lean: 0, spin: 0, k: 0, key: 0, hang: 0, side: 1, eased: 0, tried: 0, birds: 0, bird: null, done: 0, phase: 0, noise: 0 };
    });

    const point = (x, up) => {
      const p = plane.spot(x, 0.5, up);
      return `${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
    };
    plane.draw(() => men.map(({ i }) => {
      const { x0, up } = place(i), ends = [x0, x0 + long - EDGE];
      const line = Array.from({ length: 13 }, (_, s) => point(x0 + EDGE + ((long - 2 * EDGE) * s) / 12, up + sag(s / 12) - 0.04)).join('L');
      const deck = (x, thick, color) => `<path d="M${[[x, up], [x + EDGE, up], [x + EDGE, up - thick], [x, up - thick]].map((p) => point(...p)).join('L')}Z" fill="var(--${color})"/>`;
      return `${ends.map((x) => deck(x, 0.5, 'board-side') + deck(x, 0.3, 'board')).join('')}
        <path d="M${line}" fill="none" stroke="var(--die-side)" stroke-width="${(plane.cell * 0.1).toFixed(1)}" stroke-linecap="round"/>
        <path d="M${point(x0 + long - 0.3, up)}L${point(x0 + long - 0.3, up + 1.6)}" stroke="var(--die-side)" stroke-width="${(plane.cell * 0.09).toFixed(1)}" stroke-linecap="round"/>
        <path d="M${[[0.26, 1.6], [-0.7, 1.32], [0.26, 1.04]].map(([x, y]) => point(x0 + long - 0.56 + x, up + y)).join('L')}Z" fill="var(--citron)"/>`;
    }).join(''));

    let live = false;
    let order = 0;
    let wind = null; // { force, side, left }
    let gusts = 0;

    function put(one, passed = 0) {
      const { x0, up } = place(one.i), k = Math.min(1, one.k);
      const x = x0 + EDGE * 0.55 + (long - EDGE * 1.1) * k, on = scene.clamp((x - x0 - EDGE) / (long - 2 * EDGE), 0, 1);
      one.phase += passed * 7 * (one.hang || one.done || !live ? 0 : 1);
      const step = one.hang || one.done ? 0 : 0.05 * Math.abs(Math.sin(one.phase));
      one.man.put(x, 0.5, up + sag(on) + step, { turn: one.lean });
      one.x = x;
      one.up = up;
    }

    function blow() {
      if (!live) return;
      gusts++;
      const side = Math.random() < 0.5 ? -1 : 1, time = scene.random(1.5, 2.5);
      wind = { force: Math.min(WIND[2], WIND[0] + gusts * WIND[1]), side, left: time };
      scene.sound.whoosh(0.2, -0.6 * side);
      if (!scene.calm) {
        for (let i = 0; i < 12; i++) {
          const el = scene.add(`<i class="gust ${side < 0 ? 'left' : ''}" style="top:${scene.random(6, 82).toFixed(1)}%;animation-duration:${scene.random(0.7, 1.2).toFixed(2)}s;animation-delay:${scene.random(0, time * 0.7).toFixed(2)}s"></i>`);
          scene.after(time * 1000 + 900, () => el.remove());
        }
      }
      scene.after(time * 1000 + scene.random(2600, 4200), blow);
    }

    /** Птица садится на шест тому, к кому прилетала реже. */
    function land() {
      if (!live) return;
      const free = men.filter((one) => !one.done && !one.hang && !one.bird && one.k > 0.05 && one.k < 0.93);
      if (free.length) {
        const least = Math.min(...free.map(({ birds }) => birds)), one = scene.pick(free.filter(({ birds }) => birds === least)), side = Math.random() < 0.5 ? -1 : 1;
        one.birds++;
        const el = scene.add(`<i class="bird ${side < 0 ? 'left' : 'right'}">${FEATHERS}</i>`, one.pole);
        const bird = (one.bird = { el, side, sits: false });
        scene.after(520, () => one.bird === bird && (bird.sits = true) && scene.sound.mark(true, 2));
        scene.after(4300, () => one.bird === bird && shoo(one));
      }
      scene.after(scene.random(2600, 4200) / Math.min(2, 0.6 + n * 0.22), land);
    }

    function shoo(one) {
      const { el } = one.bird;
      one.bird = null;
      el.classList.add('off');
      scene.after(700, () => el.remove());
    }

    function drop(one) {
      one.hang = 0.001;
      if (one.tried > TRIED) one.eased++;
      one.tried = 0;
      one.side = one.lean < 0 ? -1 : 1;
      one.k = Math.max(0, one.k - BACK);
      if (one.bird) shoo(one);
      scene.sound.fall(scene.pan(plane.spot(one.x, 0.5, one.up).x));
      scene.tell(one.i, { hit: 1 });
    }

    function arrive(one) {
      one.done = ++order;
      one.lean = one.spin = 0;
      if (one.bird) shoo(one);
      scene.seat(one.i, order === 1 ? '★' : order, 'lead');
      const { x, y } = plane.spot(one.x, 0.5, one.up + 1.2);
      scene.fx.pop(x, y, { count: order === 1 ? 40 : 20 });
      if (order === 1) scene.sound.six();
      else scene.sound.coin(scene.pan(x));
      scene.changed();
      if (men.filter(({ done }) => !done).length <= 1) stop();
    }

    function stop() {
      if (!live) return;
      live = false;
      scene.calmFuse();
      scene.changed();
      scene.after(1300, () => scene.finish(ranking(men.map(({ done, k }) => (done ? 100 - done : k)))));
    }

    men.forEach((one) => put(one));

    return {
      start() {
        live = true;
        scene.timer(LIMIT, stop);
        scene.after(1800, () => men.forEach(({ man }) => man.el.classList.remove('named')));
        scene.after(4200, blow);
        scene.after(6500, land);
        scene.changed();
      },
      keys(i, [x]) {
        men[i].key = scene.clamp(Number(x) || 0, -1, 1);
      },
      frame(passed, play) {
        if (play && live) {
          if (wind && (wind.left -= passed) <= 0) wind = null;
          for (const one of men) {
            if (one.done) continue;
            if (one.hang) {
              // Перевернулся, повисел и снова встал.
              one.hang += passed / HANG;
              const h = one.hang, soft = (v) => v * v * (3 - 2 * v);
              one.lean = one.side * (h < 0.25 ? FALL + (Math.PI - FALL) * soft(h / 0.25) : h < 0.72 ? Math.PI + 0.3 * Math.sin((h - 0.25) * 16) * (0.72 - h) * 2 : Math.PI + Math.PI * soft(Math.min(1, (h - 0.72) / 0.28)));
              if (h >= 1) one.hang = one.lean = one.spin = 0;
              continue;
            }
            one.noise += (scene.random(-1, 1) * 2.6 - one.noise) * Math.min(1, passed * 3);
            if (Math.abs(one.key) > 0.15) one.tried += passed;
            const mercy = Math.max(KIND[1], 1 - KIND[0] * one.eased);
            const push = PULL * Math.sin(one.lean) + (wind ? wind.side * wind.force : 0) + (one.bird && one.bird.sits ? one.bird.side * BIRD : 0) + one.noise * SWAY;
            one.spin += (one.key * PUSH + push * mercy - one.spin * SLOW) * passed;
            one.lean += one.spin * passed;
            if (Math.abs(one.lean) > FALL) {
              if (one.k > 0.02) drop(one);
              else one.lean = one.spin = 0; // на площадке не упадёшь
              continue;
            }
            one.k += WALK * passed * Math.max(0.12, 1 - 1.15 * Math.abs(one.lean));
            if (one.k >= 1) arrive(one);
          }
          const best = men.filter(({ done }) => !done).sort((a, b) => b.k - a.k)[0];
          men.forEach((one) => !one.done && scene.seat(one.i, `${Math.floor(one.k * 100)} %`, !order && one === best && one.k > 0.1 ? 'lead' : ''));
        }
        men.forEach((one) => put(one, passed));
      },
      state: () => ({ live, done: men.map(({ done }) => done) }),
    };
  },

  pad(key) {
    let finger = 0, body = 0, sent = null;
    const send = () => {
      const now = Math.round(Math.min(Math.max(finger + body, -1), 1) * 100) / 100;
      if (now !== sent) key.keys([(sent = now)]);
    };
    const { el } = createStick(key.root, {
      on([x]) {
        finger = x;
        send();
      },
    });
    const lean = (x) => {
      body = x;
      send();
    };
    let button = null;
    if (tilt.able) {
      const box = document.createElement('div');
      box.innerHTML = '<button class="key white tilt"><b></b></button>';
      [button] = box.children;
      key.root.append(button);
      const label = (on) => {
        button.firstElementChild.textContent = on ? t('Управлять пальцем') : t('Управлять наклоном');
        button.setAttribute('aria-pressed', String(on));
      };
      const turn = async (on) => {
        const ok = on && (await tilt.listen(lean));
        if (!on) tilt.stop();
        body = 0;
        send();
        label(ok);
        return ok;
      };
      button.addEventListener('click', async () => {
        const on = button.getAttribute('aria-pressed') !== 'true';
        const ok = await turn(on);
        tilt.want(ok);
        if (on && !ok) key.say(t('Держи равновесие'), t('Телефон не разрешил игре следить за движением'));
      });
      label(false);
      if (tilt.wanted) {
        turn(true);
        el.addEventListener('pointerup', () => button.getAttribute('aria-pressed') !== 'true' && tilt.wanted && turn(true), { once: true });
      }
    }
    return {
      show(mini) {
        if (!mini) return;
        const place = mini.done[key.i];
        if (place) key.rest(place === 1 ? t('Первое место!') : t('Канат пройден'), t('Смотри на телевизор'));
        else key.say(t('Держи равновесие'), t('Смотри на телевизор'));
      },
      tell: () => key.buzz([60, 40, 160]),
      stop: () => tilt.stop(),
    };
  },
};
