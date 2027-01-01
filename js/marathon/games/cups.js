// Перебивка «Стаканчики»: шарик прячется под одним из трёх, их перемешивают. Где он теперь?

import { createChoice } from '../keys.js';
import { ranking } from '../plan.js';
import { matrix } from '../../dice/math.js';
import { t } from '../../lang.js';

const ROUNDS = 3;
const SWAPS = [6, 9, 13]; // сколько раз меняют местами в каждом раунде…
const PACE = [430, 310, 215]; // …и за сколько мс каждый раз
const THINK = 6; // секунд на ответ
const GAP = 3.1; // клеток между стаканчиками
const SIZE = 2; // ширина стаканчика
const HIGH = 2.1; // насколько его поднимают
const UP = matrix([0, 0, 0, 1]);

const smooth = (k) => k * k * (3 - 2 * k);

export const cups = {
  id: 'cups',
  short: true,
  title: () => t('Стаканчики'),
  rule: () => t('Шарик прячется под стаканчиком, и их перемешивают. Угадай, под каким он теперь. Три раунда, и каждый быстрее'),
  how: () => t('Следи за шариком на телевизоре, а потом выбери стаканчик здесь'),
  more: () => [t('Поровну угадали — выше тот, кто отвечал быстрее.')],

  tv(scene) {
    const { players, view } = scene;
    const plane = scene.plane({ w: 13, d: 5.4, edge: 0.4, high: 2.2, rect: () => scene.field({ side: 16, top: 8, bottom: 17 }) });
    plane.draw(() => plane.slab(0.7));
    const marks = [0, 1, 2].map(() => scene.add('<div class="bets under"></div>'));
    const cup = (color) => ({ shape: 'cup', x: 0, y: 0, z: 0, rot: UP, size: SIZE, squash: 1, dim: 0, color, blur: null });
    const list = ['citron', 'citron', 'citron'].map((color, at) => ({ at, up: 0, pose: cup(color) })); // at — место, где стоит
    const ball = { shape: 'ball', x: 0, y: 0, z: 0, rot: UP, size: 0.95, squash: 1, dim: 0, color: 'red', blur: null };
    const right = players.map(() => 0), spent = players.map(() => 0);
    let holder = 0; // под каким стаканчиком шарик
    let picks = [];
    let round = 0;
    let stage = 'show';
    let asked = 0;
    let dirty = true;

    const xOf = (at) => (at - 1) * GAP;
    const placeMarks = () => marks.forEach((el, at) => {
      const { x, y } = plane.spot(6.5 + xOf(at), 4.75);
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    });
    placeMarks();

    function draw() {
      list.forEach((one) => {
        if (!one.moving) {
          one.pose.x = xOf(one.at);
          one.pose.z = -0.1 - 0.6 * one.up; // поднятый стаканчик отводят назад, иначе он закроет шарик
        }
        one.pose.y = one.up;
      });
      const under = list[holder];
      ball.x = under.pose.x;
      ball.z = -0.05;
      view.draw({ dice: [], pawns: list.map(({ pose }) => pose).concat(under.up > 0.02 ? ball : []) });
    }

    /** Движение длиной ms: fn(k) от 0 до 1, потом ждущие идут дальше. */
    const glide = (ms, fn) => new Promise((done) => {
      const start = performance.now();
      (function step(now) {
        const k = Math.min(1, Math.max(0, (now - start) / ms));
        fn(k);
        dirty = true;
        if (k < 1) requestAnimationFrame(step);
        else done();
      })(start);
    });

    const lift = (who, high, ms = 420) => glide(ms, (k) => who.forEach((one) => (one.up = high ? high * smooth(k) : one.top * (1 - smooth(k))))).then(() => who.forEach((one) => (one.top = high)));

    async function swap(ms) {
      const a = scene.int(0, 2), b = (a + scene.int(1, 2)) % 3;
      const one = list.find(({ at }) => at === a), two = list.find(({ at }) => at === b), side = Math.random() < 0.5 ? 1 : -1;
      one.moving = two.moving = true;
      scene.sound.whoosh(0.05, scene.pan(plane.spot(6.5 + xOf(a), 2).x));
      const wide = Math.abs(a - b) === 2 ? 1.35 : 1.05;
      await glide(ms * (Math.abs(a - b) === 2 ? 1.2 : 1), (k) => {
        const s = smooth(k), bow = Math.sin(Math.PI * s) * wide * side;
        one.pose.x = xOf(a) + (xOf(b) - xOf(a)) * s;
        two.pose.x = xOf(b) + (xOf(a) - xOf(b)) * s;
        one.pose.z = -0.1 + bow;
        two.pose.z = -0.1 - bow;
      });
      one.at = b;
      two.at = a;
      one.moving = two.moving = false;
      scene.sound.land(scene.pan(plane.spot(6.5 + xOf(b), 2).x));
    }

    async function play() {
      round++;
      stage = 'show';
      picks = players.map(() => -1);
      players.forEach(({ i }) => scene.seat(i, right[i], ''));
      marks.forEach((el) => (el.innerHTML = ''));
      holder = scene.int(0, 2);
      scene.changed();
      await lift([list[holder]], HIGH);
      await scene.wait(round === 1 ? 900 : 550);
      await lift([list[holder]], 0, 300);
      scene.sound.land();
      await scene.wait(250);
      for (let k = 0; k < SWAPS[round - 1]; k++) await swap(PACE[round - 1]);
      stage = 'ask';
      asked = Date.now();
      scene.sound.next();
      scene.timer(THINK, open);
      scene.changed();
    }

    async function open() {
      if (stage !== 'ask') return;
      stage = 'lift'; // стаканчики ещё поднимаются: телефон не должен сказать раньше телевизора
      scene.changed();
      marks.forEach((el, at) => (el.innerHTML = players.filter(({ i }) => picks[i] === at).map(({ hue }) => `<i class="hue-${hue}"></i>`).join('')));
      await scene.wait(500);
      await lift(list, HIGH, 380);
      const answer = list[holder].at;
      let lucky = false;
      players.forEach(({ i }) => {
        const good = picks[i] === answer;
        lucky = lucky || good;
        if (good) right[i]++;
        scene.seat(i, right[i], good ? 'done' : 'out');
      });
      const { x, y } = plane.spot(6.5 + xOf(answer), 2.6, 0.5);
      if (lucky) {
        scene.fx.pop(x, y);
        scene.sound.gain(300, 0);
      } else scene.sound.fall();
      stage = 'open';
      scene.changed();
      await scene.wait(1500);
      await lift(list, 0, 260);
      if (round < ROUNDS) play();
      else scene.finish(ranking(right.map((count, i) => count * 1e6 - spent[i]), right.some(Boolean))); // поровну — выше тот, кто отвечал быстрее
    }

    return {
      start: play,
      act(i, { do: what, id, time }) {
        if (what !== 'pick' || stage !== 'ask' || picks[i] >= 0 || !(id >= 0 && id < 3)) return;
        picks[i] = id;
        spent[i] += scene.clamp(time - asked, 0, THINK * 1000);
        scene.seat(i, '✓', 'done');
        scene.sound.mark(true, 1);
        scene.changed();
        if (players.every((one) => !one.on || picks[one.i] >= 0)) scene.after(300, open);
      },
      frame() {
        if (dirty) draw();
        dirty = false;
      },
      layout() {
        placeMarks();
        dirty = true;
      },
      state: () => ({ round, stage, answer: stage === 'open' ? list[holder].at : -1, right }),
      own: (i) => ({ pick: picks[i] === undefined ? -1 : picks[i] }),
      stop: () => view.draw({ dice: [] }),
    };
  },

  pad(key) {
    const { canvas, width, height } = key.view.portrait([{ shape: 'cup', color: 'citron' }], { unit: 84, tilt: 48, far: 14 }).body;
    const picture = canvas.toDataURL();
    const choice = createChoice(key.root, [0, 1, 2].map((id) => ({ id, html: `<img src="${picture}" alt="" style="width:${width}px;height:${height}px">`, name: String(id + 1) })), {
      kind: 'three',
      on(id) {
        key.act({ do: 'pick', id });
        choice.show(id, () => true);
      },
    });
    let told = 0; // в каком раунде уже дрогнул
    return {
      show(mini, own) {
        if (!mini) return;
        choice.show(mini.stage === 'show' ? -1 : own.pick, () => mini.stage !== 'ask' || own.pick >= 0);
        if (mini.stage === 'show') key.say(t('Следи за шариком!'), t('Раунд {n} из {all}', { n: mini.round, all: ROUNDS }));
        else if (mini.stage === 'ask') key.say(own.pick < 0 ? t('Под каким он?') : t('Есть!'), own.pick < 0 ? t('Кто быстрее, тот и выше') : t('Ждём остальных'));
        else if (mini.stage === 'lift') key.say(t('Под каким он?'), t('Смотри на телевизор'));
        else {
          const good = own.pick === mini.answer;
          key.say(good ? t('Верно!') : t('Мимо!'), t('Угадано: {n}', { n: mini.right[key.i] }));
          if (told !== mini.round) key.buzz(good ? [40, 50, 40] : 120);
          told = mini.round;
        }
      },
    };
  },
};
