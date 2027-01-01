// Перебивка «Дуэль»: кто первым нажмёт, когда зазвонит колокол. До звонка — нельзя.

import { createPress } from '../keys.js';
import { ranking } from '../plan.js';
import { format, t } from '../../lang.js';

const ROUNDS = 3;
const QUIET = [2600, 8000]; // мс тишины перед звонком
const WAIT = 2300; // столько ждём самых медленных

const BELL = `<svg viewBox="0 0 120 120" aria-hidden="true"><path d="M60 6v14" stroke="var(--ink)" stroke-width="7" stroke-linecap="round"/>
  <circle cx="60" cy="98" r="11" fill="var(--citron-side)"/><path d="M60 16c24 0 32 18 33 40 1 18 4 26 13 34H14c9-8 12-16 13-34 1-22 9-40 33-40z" fill="var(--citron)"/>
  <path d="M10 86h100v9a5 5 0 0 1-5 5H15a5 5 0 0 1-5-5z" fill="var(--citron-side)"/><path d="M42 34c-6 8-7 18-7 30" fill="none" stroke="var(--flash)" stroke-width="6" stroke-linecap="round" opacity="0.5"/></svg>`;
const CROW = `<svg viewBox="0 0 120 70" aria-hidden="true"><path class="wing" d="M52 34C40 10 24 4 6 8c16 6 22 18 28 30z" fill="var(--board-side)"/><path d="M30 40c14-14 44-16 62-6l20 2-18 8c-8 14-36 18-52 6L14 56z" fill="var(--pip)"/><circle cx="91" cy="38" r="2.6" fill="var(--flash)"/></svg>`;
const WEED = `<svg viewBox="0 0 80 80" aria-hidden="true"><g fill="none" stroke="var(--orange-side)" stroke-width="4" stroke-linecap="round"><path d="M14 30C28 8 56 8 66 28s-6 44-30 40S6 44 22 26s46-8 44 18-36 28-44 8 14-38 32-26 2 34-12 30-14-24 0-24"/><path d="M8 44c16 6 40-26 58-12M24 66c4-20 30-20 36-44" stroke="var(--orange)" stroke-width="3"/></g></svg>`;
const CACTUS = `<svg viewBox="0 0 70 110" aria-hidden="true"><path d="M27 108V22a9 9 0 0 1 18 0v86z" fill="var(--olive)"/><path d="M29 74H17a11 11 0 0 1-11-11V48a6 6 0 0 1 12 0v13h11zM43 62h10a11 11 0 0 0 11-11V38a6 6 0 0 0-12 0v11h-9z" fill="var(--olive)"/><path d="M36 22v80" stroke="var(--olive-side)" stroke-width="3" stroke-dasharray="5 7"/></svg>`;

export const duel = {
  id: 'duel',
  short: true,
  title: () => t('Дуэль'),
  rule: () => t('Жми, как только зазвонит колокол. Нажмёшь раньше — этот раунд без тебя'),
  how: () => t('Смотри на телевизор и жди звонка. Не дай себя обмануть!'),
  more: () => [
    t('Ворона, перекати-поле и пустое дёрганье колокола — не звонок.'),
    t('Раундов три, очки складываются.'),
  ],

  tv(scene) {
    const { players, n } = scene;
    const W = 16, D = 6;
    const plane = scene.plane({ w: W, d: D, edge: 0.3, high: 1.4, rect: () => scene.field({ side: 10, top: 25, bottom: 15 }) });
    plane.draw(() => plane.slab(0.6));
    const bell = scene.add(`<div class="gong"><div>${BELL}</div><b></b></div>`);
    const plants = [scene.add(`<i class="cactus">${CACTUS}</i>`), scene.add(`<i class="cactus">${CACTUS}</i>`)];
    const plant = () => [[1.2, 1], [W - 1.4, 1.9]].forEach(([x, z], k) => {
      const spot = plane.spot(x, z);
      plants[k].style.transform = `translate(${spot.x.toFixed(1)}px, ${spot.y.toFixed(1)}px)${k ? ' scale(-0.8, 0.8)' : ''}`;
    });
    plant();
    const dressed = ({ hue }) => [{ color: hue, size: 0.95 }, { shape: 'hat', color: 'orange', size: 0.8, y: 1.3 }];
    const spots = players.map((one, i) => {
      const k = n > 1 ? i / (n - 1) - 0.5 : 0;
      return [W / 2 + k * Math.min(W - 4.5, n * 1.9), 3.6 + 1.1 * (1 - 4 * k * k)];
    });
    const men = players.map((one, i) => {
      const man = plane.figure(dressed(one), one.name);
      man.put(...spots[i]);
      return man;
    });
    const score = players.map(() => 0);
    let round = 0;
    let rang = 0; // когда зазвонил
    let times = [];
    let live = false;
    let cancel = [];

    function lay() {
      round++;
      rang = 0;
      times = players.map(() => 0);
      live = true;
      bell.className = 'gong';
      bell.children[1].textContent = '';
      players.forEach((one, i) => {
        men[i].become(dressed(one));
        men[i].put(...spots[i]);
        scene.seat(i, '', '');
      });
      scene.sound.mood = 3;
      const quiet = scene.random(...QUIET);
      const tricks = scene.shuffle([crow, weed, twitch, twitch]);
      cancel = [scene.after(quiet, ring)];
      for (let at = scene.random(700, 1900); at < quiet - 350; at += scene.random(1300, 2600)) cancel.push(scene.after(at, tricks.pop() || twitch));
      scene.changed();
    }

    // Чем телевизор дразнит.
    function crow() {
      const el = scene.add(`<i class="crow">${CROW}</i>`), left = Math.random() < 0.5;
      const { u } = scene, y = scene.random(4, 18) * u;
      scene.sound.whoosh(0.1);
      el.animate([{ transform: `translate(${left ? -20 * u : innerWidth}px, ${y}px) scaleX(${left ? 1 : -1})` }, { transform: `translate(${left ? innerWidth : -20 * u}px, ${y + 6 * u}px) scaleX(${left ? 1 : -1})` }], { duration: 1700 }).onfinish = () => el.remove();
    }
    function weed() {
      const el = scene.add(`<i class="weed"><i>${WEED}</i></i>`), from = plane.spot(-1.5, 5.4), to = plane.spot(W + 1.5, 5.4);
      scene.sound.whoosh(0.07);
      el.animate([{ transform: `translate(${from.x}px, ${from.y}px)` }, { transform: `translate(${to.x}px, ${to.y}px)` }], { duration: 2300 }).onfinish = () => el.remove();
    }
    /** Колокол качнулся, но не зазвонил. */
    function twitch() {
      bell.children[0].animate([{ transform: 'rotate(0)' }, { transform: 'rotate(9deg)' }, { transform: 'rotate(-5deg)' }, { transform: 'rotate(0)' }], 420);
      scene.sound.tick(0.5, 1);
    }

    function ring() {
      rang = Date.now();
      bell.className = 'gong on';
      bell.children[1].textContent = t('Жми!');
      scene.sound.alarm();
      scene.after(WAIT, settle);
    }

    function lose(i) {
      times[i] = -1;
      men[i].become([{ color: players[i].hue, size: 0.95 }]);
      const hat = plane.figure([{ shape: 'hat', color: 'orange', size: 0.8 }]), [x, z] = spots[i], start = performance.now();
      (function fly() {
        const u = (performance.now() - start) / 700;
        if (u >= 1) {
          plane.drop(hat);
          return;
        }
        hat.put(x + u * 0.9, z + u * 0.4, 1.3 + 5 * u * (1 - u) - 1.2 * u, { turn: u * 5, fade: 1 - u * u });
        requestAnimationFrame(fly);
      })();
      scene.seat(i, t('Рано!'), 'out');
      scene.sound.wrong();
      scene.changed();
      if (players.every((one) => !one.on || times[one.i] < 0)) {
        cancel.forEach((stop) => stop());
        settle();
      }
    }

    function settle() {
      if (!live) return;
      live = false;
      const right = players.map(({ i }) => i).filter((i) => times[i] > 0).sort((a, b) => times[a] - times[b]);
      right.forEach((i, k) => {
        score[i] += n - k;
        scene.seat(i, t('{n} мс', { n: format(times[i]) }), k ? '' : 'lead');
      });
      players.forEach(({ i }) => !times[i] && scene.seat(i, '–', 'out'));
      if (right.length) {
        const { x, y } = plane.spot(...spots[right[0]], 1.2);
        scene.fx.pop(x, y);
        scene.sound.gain(300, 0);
      }
      bell.className = 'gong';
      bell.children[1].textContent = '';
      scene.changed();
      scene.after(2000, () => (round < ROUNDS ? lay() : scene.finish(ranking(score, score.some(Boolean)))));
    }

    return {
      start: lay,
      act(i, { do: what, time }) {
        if (what !== 'fire' || !live || times[i]) return;
        if (!rang || time < rang) lose(i);
        else {
          times[i] = Math.max(1, Math.round(time - rang));
          const start = performance.now();
          (function hop() {
            const u = Math.min(1, (performance.now() - start) / 260);
            men[i].put(...spots[i], 2 * u * (1 - u));
            if (u < 1) requestAnimationFrame(hop);
          })();
          if (players.every((one) => !one.on || times[one.i])) scene.after(350, settle);
        }
      },
      layout() {
        plant();
        men.forEach((man, i) => man.put(...spots[i]));
      },
      state: () => ({ round, live, times, score }),
    };
  },

  pad(key) {
    let fired = 0;
    let round = 0;
    const press = createPress(key.root, {
      label: t('Жду…'),
      down() {
        if (fired === round) return;
        fired = round;
        key.act({ do: 'fire' });
        key.buzz(30);
      },
    });
    return {
      show(mini) {
        if (!mini) return;
        const mine = mini.times[key.i];
        if (mini.round !== round) {
          round = mini.round;
          key.wake();
          press.label(t('Жду…'));
          key.say(t('Раунд {n} из {all}', { n: round, all: ROUNDS }), t('Зазвонит — жми!'));
        }
        if (mine < 0) key.rest(t('Рано!'), t('В этом раунде уже всё'));
        else if (!mini.live) key.rest(mine ? t('{n} мс', { n: format(mine) }) : t('Поздно!'), t('Твой счёт: {n}', { n: mini.score[key.i] }));
      },
    };
  },
};
