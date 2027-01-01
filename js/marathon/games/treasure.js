// Мини-игра «Клад»: плитки сначала показывают, потом закрывают. Двое взяли одну — не достанется никому.

import { ranking, shuffle } from '../plan.js';
import { t } from '../../lang.js';

const LOOK = 4600; // мс: запомнить, где что лежит
const THINK = 8; // секунд на выбор
const ROUNDS = 6;

const COIN = '<svg viewBox="0 0 100 100"><circle cx="50" cy="55" r="42" fill="var(--yellow-side)"/><circle cx="50" cy="48" r="42" fill="var(--yellow)"/><circle cx="50" cy="48" r="31" fill="none" stroke="var(--yellow-side)" stroke-width="5"/></svg>';
const TRAP = '<svg viewBox="0 0 100 100"><path d="M8 66q42-52 84 0z" fill="var(--pip)"/><path d="M8 68l10-26 9 16 9-28 14 24 14-24 9 28 9-16 10 26z" fill="var(--die-side)"/><rect x="4" y="66" width="92" height="17" rx="8" fill="var(--pip)"/></svg>';
const CHEST = '<svg viewBox="0 0 100 100"><path d="M12 40a26 26 0 0 1 26-26h24a26 26 0 0 1 26 26v8H12z" fill="var(--orange)"/><rect x="12" y="46" width="76" height="40" rx="6" fill="var(--orange-side)"/><rect x="42" y="38" width="16" height="22" rx="4" fill="var(--yellow)"/></svg>';

// Что лежит под плитками: число — монеты, 'x2' — всё удваивается, 'trap' — половина пропадает.
const LOOT = [50, 30, 20, 10, 'x2', 'trap', 40, 20, 10, 'trap', 30, 50, 'x2', 20, 'trap', 40, 10, 30, 'x2', 'trap', 20, 50, 30, 'trap'];

const picture = (thing) => (thing === 'trap' ? `<i class="pic">${TRAP}</i>` : thing === 'x2' ? '<b class="twice">×2</b>' : `<i class="pic">${COIN}</i><b>${thing}</b>`);

export const treasure = {
  id: 'treasure',
  title: () => t('Клад'),
  rule: () => t('Запомни, где что лежит, и выбирай. ×2 удваивает твои монеты, капкан отнимает половину. Двое взяли одно и то же — не получит никто'),
  how: () => t('Все тайно выбирают по одной плитке. Старайся ни с кем не совпасть'),
  more: () => [t('Раундов шесть. Открытую плитку больше не взять.')],

  tv(scene) {
    const { players, n } = scene;
    const cols = n > 5 ? 8 : n > 3 ? 6 : 5, rows = 3, total = cols * rows;
    const loot = shuffle(LOOT.slice(0, total));
    const W = cols * 1.16 + 0.16, D = rows * 1.16 + 1.5;
    const plane = scene.plane({ w: W, d: D, edge: 0.25, high: 0.5, rect: () => scene.field({ side: 10, top: 5, bottom: 14 }) });
    plane.draw(() => plane.slab(0.4));
    const corner = (k) => [0.16 + (k % cols) * 1.16, 0.16 + Math.floor(k / cols) * 1.16];
    const cells = loot.map((thing, k) => {
      const [x, z] = corner(k);
      return plane.card(x, z, x + 1, z + 1, `<u>${CHEST}</u><s class="${typeof thing === 'number' ? '' : thing}">${picture(thing)}</s>`, 110);
    });
    const home = (i) => [W / 2 + (i - (n - 1) / 2) * Math.min(1.1, (W - 1) / n), D - 0.55];
    const men = players.map((one, i) => {
      const man = plane.figure([{ color: one.hue, size: 0.62 }], one.name);
      man.at = home(i);
      man.put(...man.at);
      return man;
    });
    const money = players.map(() => 0), gone = loot.map(() => false);
    let picks = [];
    let round = 0;
    let stage = 'look';

    const jump = (i, to) => new Promise((done) => {
      const [x0, z0] = men[i].at, start = performance.now();
      men[i].at = to;
      (function step() {
        const u = Math.min(1, (performance.now() - start) / 460);
        men[i].put(x0 + (to[0] - x0) * u, z0 + (to[1] - z0) * u, 5 * u * (1 - u));
        if (u < 1) requestAnimationFrame(step);
        else done();
      })();
    });

    function ask() {
      round++;
      picks = players.map(() => -1);
      stage = 'pick';
      players.forEach(({ i }) => scene.seat(i, money[i], ''));
      scene.timer(THINK, open);
      scene.changed();
    }

    async function open() {
      if (stage !== 'pick') return;
      stage = 'open';
      scene.changed();
      players.forEach(({ i }) => scene.seat(i, money[i], ''));
      const busy = Array.from(new Set(picks.filter((k) => k >= 0)));
      // Все прыгают на свои плитки разом, а открываются они по одной.
      picks.forEach((k, i) => {
        if (k < 0) return;
        const mates = players.filter((one) => picks[one.i] === k).map((one) => one.i), [x, z] = corner(k), side = mates.indexOf(i) - (mates.length - 1) / 2;
        jump(i, [x + 0.5 + side * 0.5, z + 0.62]).then(() => scene.sound.step(i, 9));
      });
      await scene.wait(900);
      for (const k of shuffle(busy)) {
        const mates = players.filter(({ i }) => picks[i] === k).map(({ i }) => i), thing = loot[k], [x, z] = corner(k);
        const { x: sx, y: sy } = plane.spot(x + 0.5, z + 0.5, 0.4);
        gone[k] = true;
        if (mates.length > 1) {
          cells[k].className = 'laid lost';
          scene.sound.wrong(scene.pan(sx));
          mates.forEach((i) => {
            men[i].put(...men[i].at, 0, { turn: i % 2 ? 0.5 : -0.5 });
            scene.seat(i, money[i], 'out');
          });
        } else {
          const [i] = mates, was = money[i];
          cells[k].className = 'laid open';
          if (thing === 'trap') {
            money[i] = Math.floor(was / 2);
            scene.sound.fall(scene.pan(sx));
          } else {
            money[i] = thing === 'x2' ? was * 2 : was + thing;
            scene.fx.pop(sx, sy, { count: 16, power: 0.45 });
            scene.sound.coin(scene.pan(sx), thing === 50 ? 1 : 0);
          }
          scene.seat(i, money[i], money[i] > was ? 'done' : 'out');
          scene.float(plane.spot(x + 0.5, z + 0.5, 1), money[i] < was ? `−${was - money[i]}` : `+${money[i] - was}`, money[i] > was);
        }
        await scene.wait(720);
      }
      scene.changed();
      await scene.wait(500);
      busy.forEach((k) => (cells[k].className = 'laid gone'));
      players.forEach(({ i }) => jump(i, home(i)));
      await scene.wait(650);
      if (round < ROUNDS && gone.filter((v) => !v).length > n / 2) ask();
      else scene.finish(ranking(money, money.some(Boolean)));
    }

    return {
      start() {
        cells.forEach((el) => (el.className = 'laid open'));
        scene.sound.next();
        players.forEach(({ i }) => scene.seat(i, 0));
        scene.changed();
        scene.after(LOOK, () => {
          cells.forEach((el, k) => scene.after(k * 22, () => (el.className = 'laid')));
          scene.sound.whoosh(0.12);
          scene.after(900, ask);
        });
      },
      act(i, { do: what, id }) {
        if (what !== 'pick' || stage !== 'pick' || !(id >= 0 && id < total) || gone[id]) return;
        picks[i] = id;
        scene.seat(i, '✓', 'done');
        scene.sound.mark(true, 1);
        scene.changed();
        if (players.every((one) => !one.on || picks[one.i] >= 0) && scene.left > 1.4) scene.timer(1.4, open);
      },
      layout: () => men.forEach((man) => man.put(...man.at)),
      state: () => ({ cols, rows, round, stage, gone: gone.map(Number), money }),
      own: (i) => ({ pick: picks[i] === undefined ? -1 : picks[i] }),
    };
  },

  pad(key) {
    let keys = null;
    let mine = -1;
    return {
      show(mini, own) {
        if (!mini) return;
        if (!keys) {
          key.root.innerHTML = `<div class="grid">${mini.gone.map((v, k) => `<button class="key" data-id="${k}" aria-label="${k + 1}"><i>${CHEST}</i></button>`).join('')}</div>`;
          key.root.firstElementChild.style.gridTemplateColumns = `repeat(${mini.cols}, 1fr)`;
          keys = Array.from(key.root.querySelectorAll('.key'));
          keys.forEach((button, k) => button.addEventListener('pointerdown', () => {
            if (button.disabled) return;
            mine = k;
            key.act({ do: 'pick', id: k });
            paint(mini.stage);
          }));
        }
        if (own.pick >= 0 || mini.stage !== 'pick') mine = own.pick;
        const paint = () => keys.forEach((button, k) => {
          button.disabled = Boolean(mini.gone[k]) || mini.stage !== 'pick';
          button.classList.toggle('used', Boolean(mini.gone[k]));
          button.setAttribute('aria-pressed', String(k === mine));
        });
        paint();
        if (mini.stage === 'look') key.say(t('Запоминай!'), t('Смотри на телевизор'));
        else if (mini.stage === 'pick') key.say(own.pick >= 0 ? t('Можно передумать') : t('Выбирай плитку'), t('Раунд {n} из {all}', { n: mini.round, all: ROUNDS }));
        else key.say(t('Смотри на телевизор'), t('Монет: {n}', { n: mini.money[key.i] }));
      },
    };
  },
};
