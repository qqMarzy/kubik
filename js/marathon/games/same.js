// Перебивка «Все одинаковые»: шесть кубиков в телефоне, бросаешь, пока не станут одинаковыми.

import { createHandful } from '../../dice/handful.js';
import { fairValue } from '../../dice/throw.js';
import { ranking } from '../plan.js';
import { face } from '../../art.js';
import { t } from '../../lang.js';

const DICE = 6;
const LIMIT = 45; // секунд

/** Какое число собираем: которого больше всего, а при равенстве — прежнее. */
function favourite(values, before) {
  const count = (v) => values.filter((one) => one === v).length;
  return values.slice().sort((a, b) => count(b) - count(a) || (b === before) - (a === before) || b - a)[0];
}

export const same = {
  id: 'same',
  short: true,
  title: () => t('Все одинаковые'),
  rule: () => t('Бросай шесть кубиков, пока на всех не выпадет одно и то же. Подходящие остаются сами. Кто быстрее?'),
  how: () => t('Жми «Бросить» как можно быстрее'),
  more: () => [t('Собираешь то число, которого выпало больше всего. Кто-то закончил — остальным ещё {n} секунд, а остался один — игра кончилась.', { n: 14 })],

  tv(scene) {
    const { players } = scene;
    const box = scene.add(`<div class="rows of-${players.length}">${players.map(({ hue }) => `<div class="line hue-${hue}"><b></b><span></span></div>`).join('')}</div>`);
    const lines = Array.from(box.children);
    lines.forEach((line, i) => (line.children[0].textContent = players[i].name));
    const values = players.map(() => []), best = players.map(() => 0), done = players.map(() => 0);
    let began = 0;

    function show(i) {
      const line = lines[i], want = favourite(values[i], 0);
      line.children[1].innerHTML = Array.from({ length: DICE }, (_, k) => `<i class="${values[i][k] === want ? 'good' : ''}">${face(values[i][k] || 1)}</i>`).join('');
      line.classList.toggle('blank', !values[i].length);
    }
    players.forEach((one, i) => show(i));

    const end = () => scene.finish(ranking(players.map(({ i }) => (done[i] ? 1e7 - done[i] : best[i] || null))));

    return {
      start() {
        began = Date.now();
        scene.timer(LIMIT, end);
      },
      act(i, { do: what, values: next, time }) {
        if (what !== 'rolled' || done[i] || !Array.isArray(next) || next.length !== DICE) return;
        values[i] = next.map((v) => scene.clamp(Math.round(v) || 1, 1, 6));
        best[i] = values[i].filter((v) => v === favourite(values[i], 0)).length;
        show(i);
        scene.seat(i, t('{n} из {all}', { n: best[i], all: DICE }));
        scene.sound.step(best[i], 9, 0);
        if (best[i] < DICE) return;
        done[i] = Math.max(1, time - began);
        const place = 1 + done.filter((other) => other && other < done[i]).length, { x, y } = scene.center(lines[i].children[1].getBoundingClientRect());
        scene.fx.pop(x, y, { count: 34 });
        scene.seat(i, t('{n}-е место', { n: place }), place === 1 ? 'lead' : 'done');
        scene.sound.gain(place === 1 ? 700 : 300, 0);
        scene.changed();
        const left = players.filter((one) => one.on && !done[one.i]).length;
        if (left < 2) scene.after(900, end); // последнему доигрывать незачем
        else if (done.filter(Boolean).length === 1 && scene.left > 14) scene.timer(14, end); // остальным ещё немного времени
      },
      state: () => ({ done: done.map((time) => (time ? 1 + done.filter((other) => other && other < time).length : 0)) }),
    };
  },

  pad(key) {
    const { view, calm } = key;
    key.root.innerHTML = `<div class="tray"></div><button class="key white throw"><b>${t('Бросить')}</b></button>`;
    const [tray, button] = key.root.children;
    const hand = createHandful(view, DICE, { calm });
    let values = Array.from({ length: DICE }, fairValue);
    let want = 0;
    let busy = false;
    let fresh = true; // ещё ни одного броска
    let over = false;
    let room = null;

    const spots = () => Array.from({ length: DICE }, (_, k) => ({ x: ((k % 3) - 1) * 1.5, z: (Math.floor(k / 3) - 0.5) * 1.6 }));

    function layout() {
      const box = tray.getBoundingClientRect();
      if (!box.width) return;
      const unit = Math.min(box.width / 5, box.height / 4.2, 84);
      view.aim({ x: box.left + box.width / 2, y: box.top + box.height / 2, unit, far: 16 });
      room = { x0: -box.width / unit / 2 + 0.1, x1: box.width / unit / 2 - 0.1, z0: -box.height / unit / 2 + 0.2, z1: box.height / unit / 2 - 0.1 };
      if (busy) return;
      spots().forEach((spot, k) => hand.put(k, Object.assign({ value: values[k], angle: 0 }, spot)));
      mark();
    }

    const mark = () => values.forEach((value, k) => {
      hand.mark(k, !fresh && value === want);
      hand.dim(k, false);
    });

    async function roll() {
      if (busy || over) return;
      busy = true;
      const loose = values.map((value, k) => k).filter((k) => fresh || values[k] !== want);
      loose.forEach((k) => hand.mark(k, false));
      const next = loose.map(fairValue);
      loose.forEach((k, at) => (values[k] = next[at]));
      const before = want;
      await hand.toss(loose, next, room);
      if (over || !key.root.isConnected) return;
      fresh = false;
      want = favourite(values, before);
      key.act({ do: 'rolled', values });
      const good = values.filter((value) => value === want).length;
      if (good === DICE) {
        over = true;
        button.disabled = true;
        key.buzz([60, 40, 60, 40, 160]);
        key.sound.hot();
      }
      key.say(good === DICE ? t('Все шесть!') : t('{n} из {all}', { n: good, all: DICE }), good === DICE ? '' : t('Бросай остальные!'));
      // Кубики съезжаются на свои места, но ждать этого не нужно.
      mark();
      spots().forEach((spot, k) => hand.fly(k, Object.assign({ value: values[k], angle: 0 }, spot), { time: 0.16, height: 0.05 }));
      setTimeout(() => (busy = false), 170);
    }

    button.addEventListener('pointerdown', roll);
    button.addEventListener('click', (event) => event.detail === 0 && roll());
    tray.addEventListener('pointerdown', roll);
    hand.show(true);
    layout();
    return {
      layout,
      show(mini) {
        if (fresh && !busy) key.say(t('Бросай!'), t('Нужно шесть одинаковых'));
        if (mini && mini.done[key.i]) {
          over = true;
          key.say(t('{n}-е место', { n: mini.done[key.i] }), t('Все шесть!'));
        }
      },
      stop() {
        over = true;
        hand.show(false);
        view.draw({ dice: [] });
      },
    };
  },
};
