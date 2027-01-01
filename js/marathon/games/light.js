// Перебивка «Светофор»: держишь палец — бежишь, но на красный надо замереть.

import { createTrack, pawnOf } from '../track.js';
import { createPress } from '../keys.js';
import { ranking } from '../plan.js';
import { t } from '../../lang.js';

const RUN = 8.6; // секунд бега от старта до финиша
const LIMIT = 40;
const GREEN = [1400, 3300], RED = [1100, 2300]; // мс
const WARN = 560; // жёлтый
const FAIR = 300; // мс: столько после красного ещё можно убирать палец — пока человек заметит

export const light = {
  id: 'light',
  short: true,
  title: () => t('Светофор'),
  rule: () => t('Держишь палец — фишка бежит. Загорелся красный, а палец на экране — назад на старт!'),
  how: () => t('Держи палец на экране, чтобы бежать. Загорится жёлтый — отпускай!'),
  more: () => [
    t('На жёлтый ещё бегут, но красный загорится через полсекунды.'),
    t('Время вышло раньше — места по тому, кто убежал дальше.'),
  ],

  tv(scene) {
    const { players } = scene;
    const track = createTrack(scene, players.map((one) => ({ parts: pawnOf(one), tag: one.name })), 21);
    const lamp = scene.add('<div class="lamps"><i></i><i></i><i></i></div>');
    const list = players.map(() => ({ at: 0, held: false, back: 0, done: 0 }));
    let color = 'red';
    let since = 0; // когда загорелся (по часам телевизора)
    let running = false;

    function show(next) {
      color = next;
      since = Date.now();
      lamp.dataset.on = next;
      if (next === 'green') scene.sound.go();
      else if (next === 'yellow') scene.sound.tick(1.2, 2);
      else scene.sound.wrong();
      scene.changed();
    }

    function turn() {
      if (!running) return;
      show('green');
      scene.after(scene.random(...GREEN), () => {
        show('yellow');
        scene.after(WARN, () => {
          show('red');
          scene.after(scene.random(...RED), turn);
        });
      });
    }

    /** Кто не успел убрать палец. */
    function caught(i) {
      const one = list[i];
      if (one.back || one.done || one.at < 0.004) return;
      one.back = 0.75;
      const { x, y } = track.plane.spot(track.men[i].at * (track.plane.w - 2) + 0.8, i + 0.5, 0.8);
      scene.fx.pop(x, y, { count: 14, power: 0.35, life: 0.9 });
      scene.sound.fall(scene.pan(x));
      scene.tell(i, { back: 1 });
    }

    function end() {
      if (!running) return;
      running = false;
      scene.finish(ranking(list.map(({ at, done }) => (done ? 1e4 - done : at)), list.some(({ at }) => at > 0)));
    }

    return {
      start() {
        running = true;
        scene.timer(LIMIT, end);
        turn();
      },
      /** Палец: [держит ли, с какого времени]. */
      keys(i, [held]) {
        list[i].held = Boolean(held);
      },
      act(i, { do: what, time }) {
        // Отпустил после красного: смотрим, не слишком ли поздно.
        if (what === 'off' && color === 'red' && time - since > FAIR) caught(i);
      },
      frame(passed) {
        const late = color === 'red' && Date.now() - since > FAIR + 260; // записка о пальце могла задержаться в пути
        let place = list.filter(({ done }) => done).length;
        list.forEach((one, i) => {
          if (one.back) {
            one.at = Math.max(0, one.at - passed / one.back);
            if (!one.at) one.back = 0;
          } else if (running && !one.done && one.held) {
            if (color !== 'red') one.at = Math.min(1, one.at + passed / RUN);
            else if (late) caught(i);
          }
          track.show(i, one.at, passed);
          if (one.at < 1 || one.done) return;
          one.done = ++place;
          scene.seat(i, t('{n}-е место', { n: place }), place === 1 ? 'lead' : 'done');
          const { x, y } = track.plane.spot(track.plane.w - 0.8, i + 0.5, 0.8);
          scene.fx.pop(x, y);
          if (place === 1) scene.sound.gain(500, 0);
          else scene.sound.six();
          scene.tell(i, { home: 1 });
          if (place >= players.filter(({ on }) => on).length) scene.after(500, end);
          else if (place === 1) scene.after(9000, end); // остальным ещё немного времени
        });
      },
      state: () => ({ color, done: list.map(({ done }) => done) }),
    };
  },

  pad(key) {
    const press = createPress(key.root, {
      label: t('Держи'),
      down: () => key.keys([1]),
      up(event, count) {
        if (count) return;
        key.keys([0]);
        key.act({ do: 'off' });
      },
    });
    return {
      show(mini) {
        if (!mini) return;
        key.root.dataset.light = mini.color;
        key.say(t('Светофор'), t('Смотри на телевизор'));
        press.label(mini.color === 'red' ? t('Стой!') : t('Держи'));
        if (mini.done[key.i]) key.rest(t('{n}-е место', { n: mini.done[key.i] }));
      },
      tell({ back }) {
        if (back) key.buzz([80, 40, 160]);
      },
    };
  },
};
