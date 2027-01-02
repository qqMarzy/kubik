// Перебивка «Скачки»: рожицы бегут сами, а ты ставишь на одну из них.

import { createChoice } from '../keys.js';
import { fit } from '../plan.js';
import { createTrack } from '../track.js';
import { FACES } from '../../art.js';
import { t } from '../../lang.js';

const ALL = ['laugh', 'wow', 'sad', 'cool', 'luck', 'tomato'];
const runners = (n) => ALL.slice(0, fit(n, 4, 6, 6)); // кто бежит, если играют n человек
const BET = 9; // секунд на ставку
const RACE = 9.5; // примерно столько бежит победитель

export const race = {
  id: 'race',
  short: true,
  count: false,
  title: () => t('Скачки'),
  rule: () => t('Бегуны обойдутся без тебя. Поставь на того, кто придёт первым!'),
  how: () => t('Выбери бегуна, пока не начался забег. Можно передумать'),
  more: () => [t('Чем раньше прибежит твой бегун, тем выше место. Не успеешь выбрать — решит случай.')],

  tv(scene) {
    const { players, n } = scene;
    const RUNNERS = runners(n);
    const track = createTrack(scene, RUNNERS.map(() => ({ parts: [{ shape: 'puck', color: 'snow', size: 0.6 }], tag: '' })));
    const { plane } = track;
    const faces = track.men.map(({ man }, i) => {
      const box = document.createElement('i');
      box.className = 'runner';
      box.innerHTML = FACES[RUNNERS[i]];
      man.el.lastElementChild.append(box);
      return box;
    });
    const bets = players.map(() => -1);
    // У каждого свой характер: рывки случайные, поэтому лидеры меняются.
    const list = RUNNERS.map(() => ({ at: 0, base: scene.random(0.93, 1.07), pace: 1, change: 0, done: 0 }));
    let running = false; // забег начался: ставки больше не принимаются, даже когда все добежали
    let over = false;

    /** Чьи ставки на бегуне: цветные кружки в начале дорожки. */
    function showBets() {
      plane.root.querySelectorAll('.bets').forEach((el) => el.remove());
      RUNNERS.forEach((name, k) => {
        const mine = players.filter(({ i }) => bets[i] === k);
        if (!mine.length) return;
        const { x, y } = plane.spot(1.9, k + 0.5);
        const row = scene.add(`<div class="bets">${mine.map(({ hue }) => `<i class="hue-${hue}"></i>`).join('')}</div>`);
        row.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      });
    }

    function go() {
      players.forEach(({ i }) => {
        if (bets[i] < 0) bets[i] = scene.int(0, RUNNERS.length - 1); // не выбрал — поставит случай
        scene.seat(i, '', '');
      });
      showBets();
      running = true;
      scene.changed();
      scene.sound.go();
    }

    function end() {
      // Место бегуна — место того, кто на него поставил; у кого бегуны одинаковые, те поровну.
      const mine = bets.map((bet) => list[bet].done);
      scene.finish(mine.map((place) => 1 + mine.filter((other) => other < place).length));
    }

    return {
      start() {
        scene.timer(BET, go);
        scene.changed();
      },
      act(i, { do: what, id }) {
        if (what !== 'bet' || running || !RUNNERS[id]) return;
        bets[i] = id;
        showBets();
        scene.seat(i, '✓', 'done');
        scene.sound.mark(true, 1 + i);
        scene.changed();
        if (players.every((one) => !one.on || bets[one.i] >= 0) && scene.left > 2.5) scene.timer(2.5, go);
      },
      frame(passed) {
        if (!running || over) return;
        const front = Math.max(...list.map(({ at }) => at));
        list.forEach((one, k) => {
          if (!one.done) {
            one.change -= passed;
            if (one.change <= 0) {
              one.change = scene.random(0.35, 1.1);
              // Отставшие чаще ускоряются: до самого финиша неясно, кто победит.
              one.pace = scene.random(0.45, 1.5) + (front - one.at) * scene.random(0.4, 2.2);
            }
            one.at = Math.min(1, one.at + (one.base * one.pace * passed) / RACE);
          }
          track.show(k, one.at, passed);
          faces[k].style.transform = `translate(-50%, 0) rotate(${(Math.sin(track.men[k].phase * Math.PI * 2) * 7).toFixed(1)}deg)`;
          if (one.at < 1 || one.done) return;
          one.done = 1 + list.filter(({ done }) => done).length;
          const { x, y } = plane.spot(plane.w - 0.8, k + 0.5, 0.6);
          if (one.done === 1) {
            scene.fx.pop(x, y, { count: 40 });
            scene.sound.gain(700, 0);
          } else scene.sound.step(3, 9);
          players.forEach(({ i }) => bets[i] === k && scene.seat(i, t('{n}-е место', { n: one.done }), one.done === 1 ? 'lead' : ''));
          scene.changed();
          // Пришли все, на кого ставили, — ждать остальных незачем.
          if (bets.every((bet) => list[bet].done)) {
            over = true;
            scene.after(900, end);
          }
        });
      },
      layout: showBets,
      state: () => ({ running, bets, done: list.map(({ done }) => done), n }),
    };
  },

  pad(key) {
    const choice = createChoice(key.root, runners(key.n).map((name, id) => ({ id, html: `<i class="face">${FACES[name]}</i>` })), {
      kind: 'faces',
      on(id) {
        key.act({ do: 'bet', id });
        choice.show(id);
      },
    });
    return {
      show(mini) {
        if (!mini) return;
        const mine = mini.bets[key.i];
        choice.show(mine, () => mini.running);
        if (!mini.running) key.say(t('На кого ставишь?'), mine >= 0 ? t('Можно передумать') : t('Выбери бегуна'));
        else if (mini.done[mine]) key.say(t('{n}-е место', { n: mini.done[mine] }), t('Смотри на телевизор'));
        else key.say(t('Забег!'), t('Смотри на телевизор'));
        key.root.classList.toggle('run', mini.running);
        key.chat(mini.running);
      },
    };
  },
};
