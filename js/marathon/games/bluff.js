// Мини-игра «Блеф»: ведущий бросает кубик под стаканом и называет число, честно или нет. Остальные решают, верить ли.

import { createHandful } from '../../dice/handful.js';
import { fairValue } from '../../dice/throw.js';
import { createChoice } from '../keys.js';
import { fit, ranking } from '../plan.js';
import { block } from '../plane.js';
import { face } from '../../art.js';
import { format, t } from '../../lang.js';

const TELL = 10; // секунд ведущему: посмотреть под стакан и назвать число
const THINK = 6; // секунд остальным
const YES = 1, NO = 2; // верю и не верю
const W = 16, D = 8;
const LEAD = [6.5, 3.4], CUP = [9.1, 3.6], ASIDE = [10.2, 1.3]; // ведущий, стакан и куда стакан отставят

/** Ведущий думает, что сказать. */
const DOTS = '<svg viewBox="0 0 60 50" aria-hidden="true"><g fill="var(--flash)"><circle cx="10" cy="25" r="6.5"/><circle cx="30" cy="25" r="6.5"/><circle cx="50" cy="25" r="6.5"/></g></svg>';

export const bluff = {
  id: 'bluff',
  count: false,
  title: () => t('Блеф'),
  rule: () => t('Ведущий бросает кубик под стаканом и называет число — честно или нет. Верить ему, решает каждый сам'),
  how: () => t('Угадаешь, правда это или блеф, — получишь столько очков, сколько он назвал. Ошибёшься — столько же получит он'),
  more: () => [
    t('Пример: назвали пятёрку, ты не веришь, а под стаканом двойка — тебе 5 очков.'),
    t('Ведущими бывают все по очереди, поровну.'),
  ],

  tv(scene) {
    const { players, n } = scene;
    const plane = scene.plane({ w: W, d: D, edge: 0.3, high: 1.6, rect: () => scene.field({ side: 9, top: 13, bottom: 14 }) });
    plane.draw(() => `${plane.slab(0.5)}${[[0.35, 4.7], [W - 4.7, W - 0.35]].map(([from, to]) => `<path d="${plane.shape(block(from, 0.4, to, D - 0.4, 0.35))}" fill="var(--plum)"/>`).join('')}`);
    const signs = [scene.add('<b class="side"></b>'), scene.add('<b class="side"></b>')];
    const verdict = scene.add('<b class="verdict"></b>'), bubble = scene.add('<div class="claim"><div></div></div>');
    const tray = plane.card(CUP[0] - 0.8, CUP[1] - 0.8, CUP[0] + 0.8, CUP[1] + 0.8, '', 120);
    const at = (el, x, z, up = 0) => {
      const spot = plane.spot(x, z, up);
      el.style.transform = `translate(${spot.x.toFixed(1)}px, ${spot.y.toFixed(1)}px) translate(-50%, -50%)`;
    };
    function name() {
      signs[0].textContent = t('Верю');
      signs[1].textContent = t('Не верю');
      at(signs[0], 2.52, 1);
      at(signs[1], W - 2.52, 1);
      at(bubble, 7.9, 0.6, 0.9);
    }
    name();
    const home = (i) => [W / 2 + (i - (n - 1) / 2) * Math.min(1, 5.9 / n), D - 0.9];
    const wait = (i, side) => [(side === YES ? 2.52 : W - 2.52) + ((i % 4) - 1.5) * 0.92, 3 + Math.floor(i / 4) * 2];
    const men = players.map((one, i) => {
      const man = plane.figure([{ color: one.hue, size: 0.9 }], one.name);
      man.at = home(i);
      man.put(...man.at);
      return man;
    });
    const cup = plane.figure([{ shape: 'cup', color: 'snow', size: 1.9 }]);
    cup.put(...CUP);

    const score = players.map(() => 0);
    let queue = []; // кто ведёт дальше
    let stage = 'wait'; // 'tell' — ведущий называет число, 'guess' — верят или нет, 'open' — стакан открыт
    let round = 0;
    let lead = -1;
    let value = 0; // что под стаканом
    let claim = 0; // что сказал ведущий
    let picks = [];
    let gains = [];

    function move(i, to, then = () => {}) {
      const [x0, z0] = men[i].at, start = performance.now();
      men[i].at = to;
      if (x0 === to[0] && z0 === to[1]) {
        men[i].put(...to);
        then();
        return;
      }
      (function step() {
        const u = Math.min(1, (performance.now() - start) / 420);
        men[i].put(x0 + (to[0] - x0) * u, z0 + (to[1] - z0) * u, 4 * u * (1 - u));
        if (u < 1) requestAnimationFrame(step);
        else then();
      })();
    }

    /** Стакан: k — насколько он отставлен в сторону. */
    const lift = (k, shake = 0) => cup.put(CUP[0] + (ASIDE[0] - CUP[0]) * k + shake * 0.14, CUP[1] + (ASIDE[1] - CUP[1]) * k, 3.4 * k * (1 - k), { turn: shake * 0.14 });
    function slide(from, to, time) {
      const start = performance.now();
      return new Promise((done) => (function step() {
        const u = Math.min(1, (performance.now() - start) / time);
        lift(from + (to - from) * u);
        if (u < 1) requestAnimationFrame(step);
        else done();
      })());
    }
    function shake(time) {
      const start = performance.now();
      (function step() {
        const u = Math.min(1, (performance.now() - start) / time);
        lift(0, Math.sin(u * 30) * (1 - u));
        if (u < 1 && cup.el.isConnected) requestAnimationFrame(step);
      })();
      [0, 170, 340, 510].forEach((ms) => scene.after(ms, () => scene.sound.rattle(0.8)));
    }

    /** Что в облачке над ведущим: число или пока три точки. */
    function speak(html) {
      bubble.className = `claim hue-${players[lead].hue}`;
      bubble.firstElementChild.innerHTML = html;
      scene.pop(bubble.firstElementChild, 260);
    }

    async function deal() {
      while (queue.length && !players[queue[0]].on) queue.shift(); // его очередь, а его нет на связи
      if (!queue.length) {
        scene.finish(ranking(score, score.some(Boolean)));
        return;
      }
      round++;
      lead = queue.shift();
      value = fairValue();
      claim = 0;
      picks = players.map(() => 0);
      gains = players.map(() => 0);
      stage = 'shake';
      tray.firstElementChild.textContent = '';
      players.forEach(({ i }) => {
        scene.seat(i, format(score[i]), '');
        move(i, i === lead ? LEAD : home(i));
      });
      verdict.className = 'verdict';
      verdict.textContent = t('Ведёт {name}', { name: players[lead].name });
      speak(DOTS);
      if (round > 1) await slide(1, 0, 320);
      shake(900);
      scene.changed();
      await scene.wait(950);
      scene.sound.thud(0.8);
      stage = 'tell';
      scene.timer(TELL, () => say(value)); // промолчал — скажем за него правду
      scene.changed();
    }

    function say(number) {
      if (stage !== 'tell') return;
      claim = number;
      stage = 'guess';
      speak(face(claim));
      verdict.textContent = t('Верите?');
      scene.pop(verdict, 260);
      scene.sound.alarm();
      scene.timer(THINK, open);
      scene.changed();
    }

    async function open() {
      if (stage !== 'guess') return;
      stage = 'open';
      scene.calmFuse();
      scene.changed();
      const fair = claim === value, rest = players.filter(({ i }) => i !== lead);
      rest.forEach(({ i }, k) => {
        scene.seat(i, undefined, '');
        if (picks[i]) scene.after(k * 70, () => move(i, wait(k, picks[i]), () => scene.sound.step(3, 9)));
        else men[i].put(...men[i].at, 0, { fade: 0.4 });
      });
      await scene.wait(700 + rest.length * 70);
      shake(700);
      await scene.wait(750);
      // Кубик кладём на стол только сейчас: страницу основного телевизора видят и остальные экраны, см. party/mirror.js.
      tray.firstElementChild.innerHTML = `<i class="unveiled">${face(value)}</i>`;
      scene.sound.whoosh(0.1);
      await slide(0, 1, 360);
      verdict.textContent = fair ? t('Правда!') : t('Блеф!');
      verdict.className = `verdict ${fair ? 'fair' : 'lie'}`;
      scene.pop(verdict, 300);
      const right = rest.filter(({ i }) => picks[i] === (fair ? YES : NO)), wrong = rest.filter(({ i }) => picks[i] === (fair ? NO : YES));
      if (right.length) scene.sound.gain(300, 0);
      else scene.sound.bust();
      const reward = (i, sum) => {
        gains[i] = sum;
        score[i] += sum;
        const spot = plane.spot(...men[i].at, 1);
        scene.float(spot, `+${format(sum)}`, true);
        scene.fx.pop(spot.x, spot.y, { count: 10, power: 0.35 });
        scene.seat(i, format(score[i]), 'done');
      };
      right.forEach(({ i }) => reward(i, claim));
      wrong.forEach(({ i }) => {
        men[i].put(...men[i].at, 0, { turn: 1.25, fade: 0.6 });
        scene.seat(i, undefined, 'out');
      });
      if (wrong.length) reward(lead, claim * wrong.length);
      scene.changed();
      await scene.wait(2500);
      deal();
    }

    return {
      start() {
        const list = scene.shuffle(players.map(({ i }) => i));
        for (let k = fit(n, 3, 2, 1); k; k--) queue = queue.concat(list);
        deal();
      },
      act(i, { do: what, id }) {
        if (what === 'tell' && stage === 'tell' && i === lead && id >= 1 && id <= 6) {
          scene.calmFuse();
          say(id);
        } else if (what === 'pick' && stage === 'guess' && i !== lead && [YES, NO].includes(id)) {
          picks[i] = id;
          scene.seat(i, undefined, 'done');
          scene.sound.mark(true, 1);
          scene.changed();
          if (players.every((one) => !one.on || one.i === lead || picks[one.i]) && scene.left > 0.8) scene.timer(0.8, open);
        }
      },
      /** Ведущий пропал — ждать его незачем. */
      people: () => scene.after(1200, () => stage === 'tell' && !players[lead].on && say(value)),
      layout: name,
      relabel: name,
      state: () => ({ round, stage, lead, claim, score, gains: stage === 'open' ? gains : [] }),
      own: (i) => ({ pick: picks[i] || 0, value: i === lead && stage !== 'wait' ? value : 0 }),
    };
  },

  pad(key) {
    const { view, calm } = key;
    const hand = createHandful(view, 1, { calm });
    let mode = ''; // что под пальцем: 'tell' — ведущий, 'guess' — верить ли
    let round = 0;
    let value = 0;
    let choice = null;
    let tray = null;

    function layout() {
      if (mode === 'guess') Array.from(key.root.querySelectorAll('b')).forEach((el) => key.squeeze(el)); // длинное слово мельчает
      const box = tray && tray.getBoundingClientRect();
      if (!box || !box.width) return null;
      const unit = Math.min(box.width / 3.6, box.height / 1.9, 92);
      view.aim({ x: box.left + box.width / 2, y: box.top + box.height / 2, unit, far: 14 });
      hand.put(0, { x: 0, z: 0, value, angle: 0 });
      return { x0: -1, x1: 1, z0: -0.45, z1: 0.45 };
    }

    /** Ведущему: его кубик и шесть чисел. */
    function teller() {
      mode = 'tell';
      key.root.innerHTML = '<div class="tray"></div>';
      [tray] = key.root.children;
      choice = createChoice(key.root, [1, 2, 3, 4, 5, 6].map((id) => ({ id, html: `<i class="face">${face(id)}</i>`, name: String(id) })), {
        kind: 'faces',
        on(id) {
          choice.show(id, () => true);
          key.act({ do: 'tell', id });
        },
      });
      hand.show(true);
      const room = layout();
      if (room) hand.toss([0], [value], room).then(() => mode === 'tell' && layout());
    }

    /** Остальным: верю или не верю. */
    function guesser() {
      mode = 'guess';
      hide();
      key.root.textContent = '';
      choice = createChoice(key.root, [{ id: YES, html: `<b>${t('Верю')}</b>` }, { id: NO, html: `<b>${t('Не верю')}</b>` }], {
        kind: 'two',
        on(id) {
          choice.show(id);
          key.act({ do: 'pick', id });
        },
      });
      layout();
    }

    function hide() {
      tray = null;
      hand.show(false);
      view.draw({ dice: [] });
    }

    return {
      layout,
      show(mini, own) {
        if (!mini || mini.lead < 0) return;
        const mine = mini.lead === key.i, name = key.names[mini.lead], total = t('Твой счёт: {n}', { n: format(mini.score[key.i]) });
        if (mini.round !== round) {
          round = mini.round;
          mode = '';
          key.root.textContent = '';
          hide();
        }
        if (mine && mini.stage === 'tell') {
          if (mode !== 'tell') {
            ({ value } = own);
            key.wake();
            teller();
            key.buzz([40, 50, 40]);
            key.sound.next();
          }
          key.say(t('Что скажешь?'), t('Кубик видишь только ты. Правду говорить не обязательно'));
        } else if (!mine && mini.stage === 'guess') {
          if (mode !== 'guess') {
            key.wake();
            guesser();
            key.buzz(40);
          }
          choice.show(own.pick);
          key.say(t('{name} говорит: {n}', { name, n: mini.claim }), t('Веришь?'));
        } else if (mini.stage === 'open' && mini.gains.length && mini.gains.some(Boolean)) {
          const gain = mini.gains[key.i];
          key.rest(gain ? `+${gain}` : mine ? t('Тебя раскусили') : own.pick ? t('Мимо!') : t('Поздно!'), total);
        } else if (mini.stage === 'open') key.rest(t('Смотри на телевизор'), total);
        else if (mine) key.rest(mini.stage === 'guess' ? t('Ждём ответов') : t('Ведёшь ты!'), total);
        else key.rest(t('Ведёт {name}', { name }), total);
      },
      stop: hide,
    };
  },
};
