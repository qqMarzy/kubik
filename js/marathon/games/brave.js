// Перебивка «Кто смелее»: ставка растёт, пока горит фитиль. Забрать надо раньше взрыва.

import { createPress } from '../keys.js';
import { ranking } from '../plan.js';
import { format, t } from '../../lang.js';

const ROUNDS = 3;
const LATE = 450; // мс: нажатие могло задержаться в пути, поэтому итог подводим не сразу

/** Сколько на кону через столько секунд. */
const stake = (seconds) => Math.round((10 + 15 * seconds + 3.6 * seconds * seconds) / 5) * 5;

const BOMB = `<svg viewBox="0 0 120 130" aria-hidden="true">
  <path d="M74 30c4-14 16-20 26-14" fill="none" stroke="var(--ink)" stroke-width="5" stroke-linecap="round"/>
  <circle cx="54" cy="78" r="46" fill="var(--board-side)"/><circle cx="54" cy="74" r="46" fill="var(--pip)"/>
  <rect x="54" y="22" width="30" height="20" rx="5" transform="rotate(26 69 32)" fill="var(--board-side)"/>
  <path d="M24 62q5-19 22-23" fill="none" stroke="var(--flash)" stroke-width="7" stroke-linecap="round" opacity="0.5"/>
  <g class="ember"><circle cx="101" cy="15" r="9" fill="var(--citron)"/><circle cx="101" cy="15" r="4.5" fill="var(--flash)"/></g></svg>`;

export const brave = {
  id: 'brave',
  short: true,
  title: () => t('Кто смелее'),
  rule: () => t('Очки растут, пока горит фитиль. Забери их раньше, чем бахнет, — или останешься ни с чем'),
  how: () => t('Нажми, чтобы забрать очки. Но чем дольше ждёшь, тем их больше'),
  more: () => [t('Раундов три, очки складываются.')],

  tv(scene) {
    const { players } = scene;
    const box = scene.add(`<div class="bet"><b>0</b><div class="bomb">${BOMB}</div><p></p></div>`);
    const [sum, bomb, note] = box.children;
    const total = players.map(() => 0);
    let taken = [];
    let round = 0;
    let since = 0;
    let boom = 0; // когда бахнет: по часам телевизора
    let live = false;
    let shown = 0;

    function light() {
      round++;
      taken = players.map(() => 0);
      players.forEach(({ i }) => scene.seat(i, format(total[i]), ''));
      note.textContent = t('Раунд {n} из {all}', { n: round, all: ROUNDS });
      sum.textContent = '0';
      box.className = 'bet';
      scene.pop(bomb, 300);
      since = Date.now() + 700;
      boom = since + 1500 + Math.min(-Math.log(1 - Math.random()) * 4300, 10500);
      live = true;
      shown = 0;
      scene.changed();
    }

    function bang() {
      live = false;
      box.className = 'bet gone';
      sum.textContent = t('Бах!');
      const { x, y } = scene.center(bomb.getBoundingClientRect());
      scene.fx.pop(x, y, { count: 60, power: 1.1, life: 1.6 });
      scene.sound.eat();
      scene.quake(scene.root);
      scene.after(LATE, () => {
        players.forEach(({ i }) => {
          total[i] += taken[i];
          scene.seat(i, taken[i] ? `+${format(taken[i])}` : '0', taken[i] ? 'done' : 'out');
        });
        scene.changed();
        scene.after(1700, () => (round < ROUNDS ? light() : scene.finish(ranking(total, total.some(Boolean)))));
      });
    }

    return {
      start: light,
      act(i, { do: what, time }) {
        if (what !== 'take' || taken[i] || !round) return;
        const at = Math.min(time, Date.now() + 60);
        if (at >= boom || at < since || Date.now() > boom + LATE) return;
        taken[i] = Math.max(5, stake((at - since) / 1000));
        scene.seat(i, format(taken[i]), 'done');
        scene.sound.coin();
        scene.changed();
        // Все уже забрали: ждать долго незачем.
        if (live && players.every((one) => !one.on || taken[one.i])) boom = Math.min(boom, Date.now() + 1300);
      },
      frame() {
        if (!live) return;
        const now = Date.now(), at = Math.max(0, (now - since) / 1000);
        if (now >= boom) {
          bang();
          return;
        }
        const value = stake(at);
        if (now > since && value !== shown) {
          if (Math.floor(value / 20) !== Math.floor(shown / 20)) scene.sound.rise(Math.min(1, value / 420), 0.09);
          shown = value;
          sum.textContent = format(value);
        }
        const shake = Math.min(1, at / 9) * (scene.calm ? 0 : 1);
        bomb.style.transform = `translate(${(Math.sin(now / 21) * shake * 0.7 * scene.u).toFixed(1)}px, 0) scale(${(1 + shake * 0.16 + 0.03 * Math.sin(now / 90)).toFixed(3)})`;
      },
      state: () => ({ round, live, since, taken, total }),
    };
  },

  pad(key) {
    let mine = 0;
    let shown = null;
    let beat = 0;
    const press = createPress(key.root, {
      down() {
        if (!shown || !shown.live || mine === shown.round || key.now() < shown.since) return;
        mine = shown.round;
        key.act({ do: 'take' });
        key.buzz(40);
        press.label('✓');
      },
    });
    (function tick() {
      beat = requestAnimationFrame(tick);
      if (shown && shown.live && mine !== shown.round) press.label(format(stake(Math.max(0, (key.now() - shown.since) / 1000))));
    })();
    return {
      show(mini) {
        if (!mini) return;
        const got = mini.taken[key.i];
        if (shown && shown.live && !mini.live) key.buzz([120, 40, 200]);
        shown = mini;
        if (mini.live) {
          key.wake();
          if (mine !== mini.round) key.say(t('Забирай!'), t('Раунд {n} из {all}', { n: mini.round, all: ROUNDS }));
          else key.say(got ? `+${format(got)}` : t('Забираешь…'), t('Ждём, когда бахнет'));
        } else {
          press.label(got ? `+${format(got)}` : '0');
          key.rest(got ? `+${format(got)}` : t('Бах!'), t('Всего: {n}', { n: format(mini.total[key.i]) }));
        }
      },
      stop: () => cancelAnimationFrame(beat),
    };
  },
};
