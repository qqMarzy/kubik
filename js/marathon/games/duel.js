// Перебивка «Дуэль»: торт кидают, когда большой кубик покажет то, что в задании. До этого он обманывает.

import { createChoice, createPress } from '../keys.js';
import { ranking } from '../plan.js';
import { face, splat } from '../../art.js';
import { format, t } from '../../lang.js';

const AIM = 6; // секунд: за столько выбирают, в кого целиться
const READ = 2000; // мс: вдвоём целиться не в кого, успеть бы прочитать задание
const LIES = [2, 6]; // столько раз кубик обманет
const HOP = 340; // мс в прыжке
const HOLD = [430, 1050]; // мс: столько он лежит, притворяясь
const WAIT = 1700; // мс: столько ждём самых медленных
const FLY = 430; // мс летит торт

const roundsFor = (n) => (n < 3 ? 5 : 3);
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const but = (...not) => [1, 2, 3, 4, 5, 6].filter((n) => !not.includes(n));

/**
 * Задания. say — что написать, lie — чем обмануть после кубика was, truth — на что пора жать; aim —
 * загаданное число. Кубик — { n, hue, size, fade }: n — сколько точек, size и fade — насколько он
 * сжался и побледнел.
 */
const TASKS = {
  number: {
    say: (aim) => t('Жми на {n}!', { n: aim }),
    // Чаще всего врёт соседними числами: пятёрку легко принять за шестёрку.
    lie(was, aim) {
      const list = but(aim, was.n), near = list.filter((n) => Math.abs(n - aim) < 3);
      return { n: pick(near.length && Math.random() < 0.7 ? near : list) };
    },
    truth: (was, aim) => ({ n: aim }),
  },
  even: {
    say: () => t('Жми на чётное!'),
    lie: (was) => ({ n: pick(but(2, 4, 6, was.n)) }),
    truth: () => ({ n: pick([2, 4, 6]) }),
  },
  twin: {
    say: () => t('Жми на повтор!'),
    lie: (was) => ({ n: pick(but(was.n)) }),
    truth: (was) => ({ n: was.n }),
  },
  red: {
    say: () => t('Жми на красный!'),
    lie: (was) => ({ n: pick(but()), hue: pick(['orange', 'pink', 'orange', 'pink', 'yellow'].filter((hue) => hue !== was.hue)) }),
    truth: () => ({ n: pick(but()), hue: 'red' }),
  },
  gone: {
    say: () => t('Жми, когда кубик исчезнет!'),
    lie: (was) => pick([{ size: 0.4 }, { fade: 0.35 }, { size: 0.55, fade: 0.5 }, { size: 1.15 }].map((trick) => Object.assign({ n: pick(but(was.n)) }, trick))),
    truth: () => ({ n: 0, size: 0.2, fade: 0 }),
  },
};

export const duel = {
  id: 'duel',
  short: true,
  title: () => t('Дуэль'),
  rule: () => t('Кинь торт, когда кубик покажет то, что в задании. Поспешишь — торт прилетит тебе'),
  how: () => t('Смотри на большой кубик. Сначала он попробует тебя обмануть!'),
  more: () => [
    t('Задание каждый раз другое: число, чётное, повтор, красный цвет или пустое место.'),
    t('Если игроков больше двух, сначала каждый тайно выбирает, в кого целится. Первым летит торт самого быстрого, а в кого он попал, тот свой кинуть уже не успеет.'),
    t('Попал — 2 очка, остался чистым — ещё 1.'),
  ],

  tv(scene) {
    const { players, n } = scene;
    const ROUNDS = roundsFor(n), W = 16, D = 6;
    const plane = scene.plane({ w: W, d: D, edge: 0.3, high: 1.4, rect: () => scene.field({ side: 10, top: 34, bottom: 15 }) });
    plane.draw(() => plane.slab(0.6));
    const omen = scene.add('<div class="omen"><b></b><p></p><i></i></div>');
    const [order, note, die] = omen.children;
    const spots = players.map((one, i) => {
      const k = n > 1 ? i / (n - 1) - 0.5 : 0;
      return [W / 2 + k * Math.min(W - 3.4, n * 2.3) - 0.3, 3.4 + 1.2 * (1 - 4 * k * k)];
    });
    const hand = (i) => [spots[i][0] + 1.05, spots[i][1] + 0.1]; // торт стоит рядом
    const men = players.map((one, i) => {
      const man = plane.figure([{ color: one.hue, size: 1.15 }], one.name);
      man.put(...spots[i]);
      return man;
    });
    const cakes = players.map((one, i) => {
      const cake = plane.figure([{ shape: 'cupcake', color: 'snow', size: 0.78 }, { shape: 'ball', color: 'red', size: 0.3, y: 0.98 }]);
      cake.put(...hand(i));
      return cake;
    });
    const tasks = scene.shuffle(Object.keys(TASKS));
    const score = players.map(() => 0);
    let round = 0;
    let aim = 0; // какое число загадано в этом раунде
    let stage = 'rest'; // 'aim' — выбирают цель, 'go' — кубик скачет, 'show' — летят торты
    let targets = [];
    let times = []; // за сколько нажал; −1 — поспешил
    let down = []; // кто уже в торте
    let gains = []; // кто сколько набрал за раунд
    let cream = [];
    let rang = 0; // когда кубик показал то, что надо
    let stop = () => {};

    const task = () => TASKS[tasks[round - 1]];

    function begin() {
      round++;
      stage = 'aim';
      rang = 0;
      aim = scene.int(1, 6);
      targets = players.map(() => -1);
      times = players.map(() => 0);
      down = players.map(() => false);
      gains = players.map(() => 0);
      cream.forEach((el) => el.remove());
      cream = [];
      players.forEach(({ i }) => {
        men[i].put(...spots[i]);
        cakes[i].put(...hand(i));
        scene.seat(i, score[i], '');
      });
      order.textContent = task().say(aim);
      note.textContent = t('Раунд {n} из {all}', { n: round, all: ROUNDS });
      show({ n: pick(but(aim)), fade: 0.35 });
      scene.squeeze(order);
      scene.pop(order, 320);
      scene.sound.next();
      if (n < 3) scene.after(READ, go);
      else scene.timer(AIM, go);
      scene.changed();
    }

    // ---------- Кубик ----------

    function show({ n: pips, hue = '', size = 1, fade = 1 }, turn = 0) {
      die.innerHTML = face(pips, hue);
      die.style.transform = `rotate(${turn.toFixed(1)}deg) scale(${size})`;
      die.style.opacity = fade;
    }

    /** Подпрыгнуть и замереть другим. В воздухе кубик пустой: мелькать нужным числом было бы нечестно. */
    function hop(next, then) {
      show({ n: 0 });
      if (!scene.calm) {
        const turn = Math.random() < 0.5 ? 1 : -1;
        die.animate([{ transform: 'translateY(0) rotate(0) scale(1, 0.86)' }, { transform: `translateY(-16%) rotate(${turn * 100}deg) scale(1)`, offset: 0.5 }, { transform: `translateY(0) rotate(${turn * 180}deg) scale(1)` }], HOP);
      }
      scene.sound.whoosh(0.05);
      stop = scene.after(HOP, () => {
        show(next, scene.random(-9, 9));
        scene.sound.thud(0.5);
        then();
      });
    }

    function go() {
      if (stage !== 'aim') return;
      stage = 'go';
      players.forEach(({ i }) => scene.seat(i, score[i], ''));
      scene.changed();
      let left = scene.int(...LIES), was = { n: 0 };
      (function next() {
        if (stage !== 'go') return;
        if (left--) {
          was = task().lie(was, aim);
          hop(was, () => (stop = scene.after(scene.random(...HOLD), next)));
        } else {
          hop(task().truth(was, aim), () => {
            rang = Date.now();
            stop = scene.after(WAIT, settle);
          });
        }
      })();
    }

    // ---------- Торты ----------

    /** Торт игрока i летит в игрока to. */
    function toss(i, to, then = () => {}) {
      const [x0, z0] = hand(i), [x1, z1] = spots[to], high = i === to ? 9 : 5, start = performance.now();
      scene.sound.whoosh(0.1, scene.pan(plane.spot(x0, z0).x));
      (function fly() {
        const u = Math.min(1, (performance.now() - start) / FLY);
        cakes[i].put(x0 + (x1 - x0) * u, z0 + (z1 - z0) * u + 0.05, 1.1 * u + high * u * (1 - u), { turn: (x1 < x0 ? -1 : 1) * u * 2.6, fade: u < 1 ? 1 : 0 });
        if (u < 1) {
          requestAnimationFrame(fly);
          return;
        }
        const { x, y } = plane.spot(x1, z1, 1.1);
        cream[to] = men[to].badge(splat(), 1.05);
        cream[to].className = 'badge cream';
        scene.pop(cream[to], 260);
        scene.sound.splat(scene.pan(x));
        scene.fx.pop(x, y, { count: 10, power: 0.35 });
        then();
      })();
    }

    /** Поспешил: торт в собственное лицо. */
    function foul(i) {
      times[i] = -1;
      down[i] = true;
      toss(i, i);
      scene.seat(i, t('Рано!'), 'out');
      scene.sound.wrong();
      scene.changed();
      if (players.every((one) => !one.on || down[one.i])) {
        stop();
        scene.after(700, settle);
      }
    }

    /** В кого полетит торт игрока i: цель уже в торте — тогда в самого сильного из чистых. */
    function victim(i) {
      if (targets[i] >= 0 && !down[targets[i]]) return targets[i];
      const clean = scene.shuffle(players.map((one) => one.i).filter((k) => k !== i && !down[k]));
      return clean.length ? clean.sort((a, b) => score[b] - score[a])[0] : -1;
    }

    async function settle() {
      if (stage !== 'go') return;
      stage = 'show';
      scene.changed();
      const list = players.map(({ i }) => i).filter((i) => times[i] > 0).sort((a, b) => times[a] - times[b]);
      for (const i of list) {
        const to = down[i] ? -1 : victim(i);
        if (to < 0) continue;
        down[to] = true;
        toss(i, to, () => scene.seat(to, undefined, 'out'));
        gains[i] += 2;
        await scene.wait(FLY + 170);
      }
      await scene.wait(350);
      players.forEach(({ i }) => {
        if (!down[i]) gains[i]++;
        score[i] += gains[i];
        scene.seat(i, gains[i] ? `+${gains[i]}` : '0', down[i] ? 'out' : gains[i] > 1 ? 'lead' : 'done');
      });
      scene.changed();
      await scene.wait(1900);
      if (round < ROUNDS) begin();
      else scene.finish(ranking(score, score.some(Boolean)));
    }

    return {
      start: begin,
      act(i, { do: what, id, time }) {
        if (what === 'aim' && stage === 'aim' && n > 2 && id !== i && players[id]) {
          targets[i] = id;
          scene.seat(i, '✓', 'done');
          scene.sound.mark(true, 1);
          scene.changed();
          if (players.every((one) => !one.on || targets[one.i] >= 0) && scene.left > 0.9) scene.timer(0.9, go);
        } else if (what === 'fire' && stage === 'go' && !times[i]) {
          if (!rang || time < rang) foul(i);
          else {
            times[i] = Math.max(1, Math.round(time - rang));
            scene.seat(i, t('{n} мс', { n: format(times[i]) }), 'done');
            scene.changed();
            if (players.every((one) => !one.on || times[one.i])) {
              stop();
              stop = scene.after(450, settle);
            }
          }
        }
      },
      layout() {
        men.forEach((man, i) => man.put(...spots[i]));
      },
      state: () => ({ round, stage, task: round ? [tasks[round - 1], aim] : null, times, score }),
      own: (i) => ({ aim: targets.length ? targets[i] : -1 }),
    };
  },

  pad(key) {
    const rivals = key.names.map((name, i) => ({ name, i })).filter(({ i }) => i !== key.i);
    let round = 0;
    let stage = '';
    let lever = ''; // что под пальцем: 'aim' — соперники, 'fire' — «Бросай!»
    let target = -1;
    let fired = false;

    /** Соперники: в кого целимся. */
    function foes() {
      if (lever === 'aim') return;
      lever = 'aim';
      key.root.textContent = '';
      const choice = createChoice(key.root, rivals.map(({ name, i }) => ({ id: i, html: '<b></b>', name })), {
        kind: `foes${rivals.length > 4 ? ' paired' : ''}`,
        on(id) {
          target = id;
          key.act({ do: 'aim', id });
          key.buzz(20);
          button();
          name();
        },
      });
      const tiles = Array.from(choice.el.children);
      tiles.forEach((el, k) => {
        el.classList.add(`hue-${key.hues[rivals[k].i]}`);
        el.firstElementChild.textContent = rivals[k].name;
      });
      tiles.forEach((el) => key.squeeze(el.firstElementChild));
    }

    function button() {
      if (lever === 'fire') return;
      lever = 'fire';
      key.root.textContent = '';
      createPress(key.root, {
        label: t('Кидай торт!'),
        down() {
          if (stage !== 'go' || fired) return;
          fired = true;
          key.act({ do: 'fire' });
          key.buzz(30);
        },
      });
    }

    let order = '';
    const name = () => key.say(order, target < 0 ? t('Жди, пока кубик это покажет') : t('Цель: {name}', { name: key.names[target] }));

    return {
      show(mini, own) {
        if (!mini || !mini.task) return;
        const mine = mini.times[key.i];
        order = TASKS[mini.task[0]].say(mini.task[1]);
        stage = mini.stage;
        if (mini.round !== round) {
          round = mini.round;
          target = -1;
          fired = false;
          lever = '';
          key.wake();
          key.buzz(30);
        }
        if (own && own.aim >= 0) target = own.aim;
        if (stage === 'aim' && key.n > 2 && target < 0) {
          foes();
          key.say(order, t('В кого целишься?'));
          return;
        }
        button();
        if (mine < 0) key.rest(t('Рано!'), t('Торт прилетел тебе'));
        else if (stage === 'show') key.rest(mine ? t('{n} мс', { n: format(mine) }) : t('Поздно!'), t('Твой счёт: {n}', { n: mini.score[key.i] }));
        else if (mine) key.say(t('{n} мс', { n: format(mine) }), t('Смотри на телевизор'));
        else name();
      },
    };
  },
};
