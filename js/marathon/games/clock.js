// Перебивка «Внутренние часы»: часы на телевизоре гаснут, дальше секунды считаешь сам.

import { createPress } from '../keys.js';
import { ranking } from '../plan.js';
import { block } from '../plane.js';
import { format, plural, t } from '../../lang.js';

const RANGE = [4, 15]; // сколько секунд загадывают
const SEEN = 2600; // мс: столько часы ещё идут на виду

const say = (seconds) => format(Math.round(seconds * 10) / 10);

export const clock = {
  id: 'clock',
  short: true,
  title: () => t('Внутренние часы'),
  rule: () => t('Часы погаснут, а время пойдёт дальше. Нажми ровно в ту секунду, которую загадал телевизор'),
  how: () => t('Считай про себя и нажми один раз. Побеждает самый точный'),
  more: () => [t('Нажать можно только один раз. Не нажмёшь — останешься без места.')],

  tv(scene) {
    const { players, n } = scene;
    const goal = scene.int(...RANGE);
    const w = 16, d = Math.max(3, n * 0.62 + 1);
    const plane = scene.plane({ w, d, edge: 0.4, rect: () => scene.field({ side: 14, top: 34, bottom: 15 }) });
    const most = goal * 1.6; // секунд на всей доске
    const at = (seconds) => 0.5 + (w - 1) * Math.min(1, seconds / most);
    plane.draw(() => {
      const mark = (x, wide, color) => `<path d="${plane.shape(block(x - wide / 2, 0.25, x + wide / 2, d - 0.25, 0.05))}" fill="var(--${color})"/>`;
      return `${plane.slab(0.4)}${Array.from({ length: Math.floor(most) + 1 }, (_, i) => mark(at(i), 0.05, 'plum')).join('')}${mark(at(goal), 0.24, 'citron')}`;
    });
    const face = scene.add('<div class="dial"><p></p><b>0,0</b></div>');
    const [task, digits] = face.children;
    task.textContent = plural('Ровно {n} секунда|Ровно {n} секунды|Ровно {n} секунд', goal);
    const men = players.map((one, i) => {
      const man = plane.figure([{ color: one.hue, size: 0.8 }], one.name);
      man.put(at(0), 0.75 + i * 0.62);
      return man;
    });
    const times = players.map(() => 0);
    let since = 0;
    let live = false;

    function open() {
      if (!live) return;
      live = false;
      face.classList.remove('dark');
      digits.textContent = say(goal);
      task.textContent = t('А было так');
      scene.changed();
      const order = players.map(({ i }) => i).sort((a, b) => Math.abs(times[a] - goal) - Math.abs(times[b] - goal));
      const miss = (i) => (times[i] ? Math.abs(times[i] - goal) : null);
      // Фишки прыгают на свои секунды: сначала самые неточные.
      order.slice().reverse().forEach((i, k) => scene.after(350 + k * 420, () => {
        if (!times[i]) {
          scene.seat(i, '–', 'out');
          return;
        }
        const from = at(0), to = at(times[i]), start = performance.now();
        (function hop() {
          const u = Math.min(1, (performance.now() - start) / 520);
          men[i].put(from + (to - from) * u, 0.75 + i * 0.62, 2.4 * 4 * u * (1 - u) * 0.5);
          if (u < 1) requestAnimationFrame(hop);
          else scene.sound.step(Math.min(8, k + 2), 9, scene.pan(plane.spot(to, 0).x));
        })();
        scene.seat(i, say(times[i]), i === order[0] ? 'lead' : '');
      }));
      scene.after(900 + n * 420, () => {
        if (times[order[0]]) {
          const { x, y } = plane.spot(at(times[order[0]]), 1, 0.8);
          scene.fx.pop(x, y);
          scene.sound.gain(500, 0);
        }
        scene.after(1500, () => scene.finish(ranking(players.map(({ i }) => (miss(i) === null ? null : -Math.round(miss(i) * 100))))));
      });
    }

    return {
      start() {
        since = Date.now() + 500;
        live = true;
        scene.sound.mood = 3;
        scene.changed();
        scene.after(SEEN + 500, () => {
          if (!live) return; // все нажали раньше, и на часах уже ответ
          face.classList.add('dark');
          digits.textContent = '?';
        });
        scene.after((goal * 1.6 + 3) * 1000, open);
      },
      act(i, { do: what, time }) {
        if (what !== 'stop' || !live || times[i]) return;
        times[i] = Math.max(0.1, (time - since) / 1000);
        scene.seat(i, '✓', 'done');
        scene.sound.mark(true, 2);
        scene.changed();
        if (players.every((one) => !one.on || times[one.i])) scene.after(600, open);
      },
      frame() {
        if (live && !face.classList.contains('dark')) digits.textContent = (Math.max(0, Date.now() - since) / 1000).toFixed(1).replace('.', format(1.5)[1]);
      },
      state: () => ({ goal, live, done: times.map(Boolean), times: live ? [] : times }),
    };
  },

  pad(key) {
    let pressed = false;
    const press = createPress(key.root, {
      label: t('Стоп!'),
      down() {
        if (pressed) return;
        pressed = true;
        key.act({ do: 'stop' });
        key.buzz(40);
        press.label('✓');
      },
    });
    return {
      show(mini) {
        if (!mini) return;
        const mine = mini.times[key.i];
        if (mini.live && !pressed) key.say(plural('Ровно {n} секунда|Ровно {n} секунды|Ровно {n} секунд', mini.goal), t('Нажми один раз'));
        else if (mini.live) key.rest(t('Есть!'), t('Ждём остальных'));
        else key.rest(mine ? `${say(mine)} / ${mini.goal}` : t('Время вышло'), t('Смотри на телевизор'));
      },
    };
  },
};
