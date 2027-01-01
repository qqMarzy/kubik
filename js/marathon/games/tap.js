// Перебивка «Жми!»: фишка бежит, пока жмёшь.

import { createTrack, pawnOf } from '../track.js';
import { createPress } from '../keys.js';
import { ranking } from '../plan.js';
import { t } from '../../lang.js';

const GOAL = 62; // нажатий до финиша
const LIMIT = 13; // секунд
const HUMAN = 22; // нажатий в секунду: быстрее не бывает даже двумя руками

export const tap = {
  id: 'tap',
  short: true,
  title: () => t('Жми!'),
  rule: () => t('Фишка бежит, пока ты жмёшь. Кто первым добежит до финиша?'),
  how: () => t('Жми на экран как можно чаще, хоть двумя пальцами'),
  more: () => [t('Время вышло раньше — места по тому, кто убежал дальше.')],

  tv(scene) {
    const { players } = scene;
    const track = createTrack(scene, players.map((one) => ({ parts: pawnOf(one), tag: one.name })));
    const taps = players.map(() => 0), shown = players.map(() => 0), done = players.map(() => 0), places = players.map(() => 0);
    let began = 0;
    let over = false;

    function end() {
      if (over) return;
      over = true;
      scene.changed();
      const score = taps.map((count, i) => (done[i] ? 1e6 - done[i] : count));
      scene.finish(ranking(score.map((v) => v || null)));
    }

    return {
      start() {
        began = Date.now();
        scene.timer(LIMIT, end);
      },
      keys(i, [count]) {
        const most = ((Date.now() - began) / 1000 + 0.5) * HUMAN;
        if (began && !over && count > taps[i]) taps[i] = Math.min(count, most, GOAL);
      },
      frame(passed) {
        players.forEach((one, i) => {
          shown[i] += (taps[i] - shown[i]) * Math.min(1, passed * 9);
          if (taps[i] >= GOAL && GOAL - shown[i] < 0.4) shown[i] = GOAL;
          track.show(i, shown[i] / GOAL, passed);
          if (shown[i] < GOAL || done[i]) return;
          done[i] = Date.now() - began;
          const place = (places[i] = done.filter(Boolean).length);
          scene.changed();
          scene.seat(i, t('{n}-е место', { n: place }), place === 1 ? 'lead' : 'done');
          const { x, y } = track.plane.spot(track.plane.w - 0.8, i + 0.5, 0.8);
          scene.fx.pop(x, y);
          if (place === 1) scene.sound.gain(500, 0);
          else scene.sound.six();
          if (place >= players.filter(({ on }) => on).length) scene.after(500, end);
        });
      },
      state: () => ({ places, over }),
    };
  },

  pad(key) {
    let count = 0;
    const press = createPress(key.root, {
      label: t('Жми!'),
      down() {
        count++;
        key.keys([count]);
        press.label(String(count));
      },
    });
    return {
      show(mini) {
        const place = mini && mini.places[key.i];
        if (place) key.rest(t('{n}-е место', { n: place }), t('Смотри на телевизор'));
        else if (mini && mini.over) key.rest(t('Время вышло'), t('Смотри на телевизор'));
        else key.say(t('Жми!'), t('Чем чаще, тем быстрее'));
      },
    };
  },
};
