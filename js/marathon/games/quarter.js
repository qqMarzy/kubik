// Мини-игра «Квартал»: быстрая монополия. Все бросают и ходят разом: свободный дом — покупай, чужой — плати.

import { createHandful } from '../../dice/handful.js';
import { fairValue } from '../../dice/throw.js';
import { ranking } from '../plan.js';
import { block } from '../plane.js';
import { face } from '../../art.js';
import { format, plural, t } from '../../lang.js';

const W = 7, D = 4; // улица идёт по краю
const ROUNDS = 8;
const PURSE = 200; // монет в начале
const LAP = 60; // за каждый круг
const THROW = 6, BUY = 6; // секунд на бросок и на покупку
const FLOORS = 3;

/** Клетки по кругу: от левого нижнего угла вправо, вверх, влево и вниз. */
const STREET = (() => {
  const list = [];
  for (let x = 0; x < W; x++) list.push([x, D - 1]);
  for (let z = D - 2; z >= 0; z--) list.push([W - 1, z]);
  for (let x = W - 2; x >= 0; x--) list.push([x, 0]);
  for (let z = 1; z < D - 1; z++) list.push([0, z]);
  return list;
})();
const LONG = STREET.length;
const GIFTS = [4, 9, 14]; // клетки с сюрпризом
/** Сколько стоит дом: чем дальше от старта, тем дороже. */
const price = (c) => (c === 0 || GIFTS.includes(c) ? 0 : 40 + Math.round((c * 90) / LONG / 10) * 10);
const rent = (c, floors) => Math.round((price(c) * [0, 0.5, 0.9, 1.4][floors]) / 5) * 5;
const extra = (c) => Math.round((price(c) * 0.6) / 5) * 5; // сколько стоит ещё один этаж

export const quarter = {
  id: 'quarter',
  title: () => t('Квартал'),
  rule: () => t('Все бросают и ходят разом. Свободный дом можно купить, а за чужой придётся платить. Через {n} бросков побеждает самый богатый', { n: ROUNDS }),
  how: () => t('Бросай кубик, покупай дома и надстраивай свои. Двое на одном доме — купит тот, кто нажмёт раньше'),
  more: () => [
    t('За полный круг — плюс {n} монет, на клетке «?» — сюрприз.', { n: LAP }),
    t('Чем выше дом, тем дороже в нём остановиться. В конце дома тоже считаются деньгами.'),
  ],

  tv(scene) {
    const { players, n } = scene;
    const plane = scene.plane({ w: W, d: D, edge: 0.18, high: 0.9, rect: () => scene.field({ side: 10, top: 5, bottom: 14 }) });
    const owner = STREET.map(() => -1), floors = STREET.map(() => 0);
    const money = players.map(() => PURSE), at = players.map(() => 0);
    let round = 0;
    let stage = 'wait';
    let rolled = players.map(() => 0);
    let deals = players.map(() => null); // { cell, sum, build } — что предлагаем, ответ — в done
    let live = false;

    const labels = STREET.map(([x, z]) => {
      const el = plane.card(x + 0.06, z + 0.06, x + 0.94, z + 0.94, '', 100);
      el.className = 'laid plot';
      return el.firstElementChild;
    });
    const roofs = scene.add('<svg class="plane roofs" aria-hidden="true"></svg>');

    /** Домик: стена, крыша и окна. Этажей от одного до трёх. */
    function house(c) {
      if (owner[c] < 0) return '';
      const [x, z] = STREET[c], { hue } = players[owner[c]], high = 0.2 + 0.22 * floors[c];
      const x0 = x + 0.2, x1 = x + 0.8, z0 = z + 0.1, z1 = z + 0.5, mid = (z0 + z1) / 2, top = high + 0.24;
      const path = (points) => `M${points.map((p) => {
        const s = plane.spot(p[0], p[1], p[2]);
        return `${s.x.toFixed(1)} ${s.y.toFixed(1)}`;
      }).join('L')}Z`;
      const windows = Array.from({ length: floors[c] }, (_, f) => [0.29, 0.56].map((k) => {
        const low = 0.09 + f * 0.22;
        return path([[x + k, z1, low], [x + k + 0.15, z1, low], [x + k + 0.15, z1, low + 0.13], [x + k, z1, low + 0.13]]);
      }).join('')).join('');
      return `<path d="${path([[x0, z1, 0], [x1, z1, 0], [x1, z1, high], [x0, z1, high]])}" fill="var(--die)"/>
        <path d="${windows}" fill="var(--pip)"/>
        <path d="${path([[x0 - 0.06, z0 - 0.05, high], [x1 + 0.06, z0 - 0.05, high], [x1 + 0.06, mid, top], [x0 - 0.06, mid, top]])}" fill="var(--board-side)"/>
        <path d="${path([[x0 - 0.06, z1 + 0.06, high - 0.02], [x1 + 0.06, z1 + 0.06, high - 0.02], [x1 + 0.06, mid, top], [x0 - 0.06, mid, top]])}" fill="var(--${hue}-side)"/>`;
    }

    function paint() {
      plane.draw(() => `${plane.slab(0.5)}${STREET.map(([x, z], c) => plane.tile(block(x + 0.05, z + 0.05, x + 0.95, z + 0.95, 0.12), owner[c] >= 0 ? players[owner[c]].hue : c === 0 ? 'olive' : 'plum', 0.05)).join('')}`);
      // Дальние домики раньше ближних.
      roofs.innerHTML = STREET.map(([, z], c) => [z, c]).sort((a, b) => a[0] - b[0]).map(([, c]) => house(c)).join('');
      labels.forEach((el, c) => {
        const text = c === 0 ? `<b>+${LAP}</b>` : GIFTS.includes(c) ? '<b class="wonder">?</b>' : `<span>${owner[c] < 0 ? price(c) : `−${rent(c, floors[c])}`}</span>`;
        if (el.innerHTML !== text) el.innerHTML = text;
        el.className = owner[c] >= 0 ? 'mine' : '';
        el.style.color = owner[c] >= 0 ? `var(--${players[owner[c]].hue === 'yellow' ? 'on-yellow' : players[owner[c]].hue === 'orange' ? 'on-orange' : players[owner[c]].hue === 'snow' ? 'pip' : 'flash'})` : '';
      });
    }

    const dice = scene.aloft(() => '<span class="cast"></span>').map((el) => el.firstElementChild);
    const men = players.map((one) => {
      const man = plane.figure([{ color: one.hue, size: 0.42 }]);
      return man;
    });
    /** Где стоит фишка i на клетке c: на одной клетке им тесно, поэтому в два ряда. */
    const stand = (i, c) => {
      const [x, z] = STREET[c], half = Math.ceil(n / 2), row = Math.floor(i / half), col = i % half, many = row ? n - half : half;
      return [x + 0.5 + (many > 1 ? (col - (many - 1) / 2) * Math.min(0.32, 0.8 / (many - 0.2)) : 0), z + (n > 2 ? 0.6 + row * 0.26 : 0.76)];
    };
    const place = () => men.forEach((man, i) => man.put(...stand(i, at[i])));
    paint();
    place();

    const box = scene.add('<div class="square"><p></p></div>');
    const [note] = box.children;
    function center() {
      const { x, y } = plane.spot(W / 2, D / 2);
      box.style.transform = `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px)`;
    }
    center();

    const show = (i, mood = '') => scene.seat(i, format(money[i]), mood);

    const float = (i, text, good) => scene.float(plane.spot(...stand(i, at[i]), 0.6), text, good);

    function ask() {
      round++;
      stage = 'throw';
      rolled = players.map(() => 0);
      deals = players.map(() => null);
      dice.forEach((el) => (el.className = 'cast'));
      note.textContent = t('Бросок {n} из {all}', { n: round, all: ROUNDS });
      players.forEach(({ i }) => show(i));
      scene.timer(THROW, () => {
        players.forEach(({ i }) => !rolled[i] && roll(i, fairValue()));
        walk();
      });
      scene.changed();
    }

    function roll(i, value) {
      rolled[i] = value;
      dice[i].innerHTML = face(value);
      dice[i].className = 'cast shown';
      scene.sound.land(scene.pan(scene.center(dice[i].getBoundingClientRect()).x));
    }

    const hop = (i, from, to) => new Promise((done) => {
      const [x0, z0] = stand(i, from), [x1, z1] = stand(i, to), start = performance.now();
      (function step() {
        const u = Math.min(1, (performance.now() - start) / 230);
        men[i].put(x0 + (x1 - x0) * u, z0 + (z1 - z0) * u, 1.3 * u * (1 - u));
        if (u < 1) requestAnimationFrame(step);
        else done();
      })();
    });

    async function walk() {
      if (stage !== 'throw') return;
      stage = 'walk';
      scene.calmFuse();
      scene.changed();
      await scene.wait(450);
      await Promise.all(players.map(async ({ i }) => {
        for (let k = 0; k < rolled[i]; k++) {
          const to = (at[i] + 1) % LONG;
          await hop(i, at[i], to);
          at[i] = to;
          scene.sound.step(k, rolled[i], scene.pan(plane.spot(...stand(i, to)).x));
          if (to === 0) {
            money[i] += LAP;
            float(i, `+${LAP}`, true);
            show(i);
          }
        }
      }));
      await scene.wait(250);
      await settle();
    }

    /** Кто куда попал: плата, сюрпризы и предложения. */
    async function settle() {
      let paid = false;
      for (const { i } of players) {
        const c = at[i];
        if (GIFTS.includes(c)) {
          const sum = scene.pick([80, 60, 40, 30, 20, -20, -40]);
          money[i] = Math.max(0, money[i] + sum);
          float(i, sum > 0 ? `+${sum}` : `−${-sum}`, sum > 0);
          show(i, sum > 0 ? 'done' : 'out');
          if (sum > 0) scene.sound.coin(0, 2);
          else scene.sound.wrong();
          paid = true;
          await scene.wait(420);
        } else if (owner[c] >= 0 && owner[c] !== i) {
          const sum = Math.min(money[i], rent(c, floors[c])), to = owner[c];
          money[i] -= sum;
          money[to] += sum;
          float(i, `−${sum}`, false);
          show(i, 'out');
          show(to, 'done');
          scene.sound.coin(0, 0);
          paid = true;
          await scene.wait(520);
          show(to);
        }
      }
      if (paid) await scene.wait(450);
      players.forEach(({ i }) => {
        const c = at[i];
        show(i);
        if (!price(c) || !players[i].on) return;
        if (owner[c] < 0 && money[i] >= price(c)) deals[i] = { cell: c, sum: price(c), build: false, done: false };
        else if (owner[c] === i && floors[c] < FLOORS && money[i] >= extra(c)) deals[i] = { cell: c, sum: extra(c), build: true, done: false };
      });
      if (!deals.some(Boolean)) {
        scene.after(300, next);
        return;
      }
      stage = 'deal';
      note.textContent = t('Покупаем?');
      scene.timer(BUY, next);
      scene.changed();
    }

    function next() {
      if (stage === 'over') return;
      scene.calmFuse();
      if (round < ROUNDS) {
        ask();
        return;
      }
      // Конец: дома превращаются в деньги.
      stage = 'over';
      scene.changed();
      const worth = players.map(({ i }) => money[i] + owner.reduce((sum, one, c) => sum + (one === i ? price(c) + extra(c) * (floors[c] - 1) : 0), 0));
      note.textContent = t('Считаем дома');
      scene.after(900, () => {
        const top = Math.max(...worth);
        players.forEach(({ i }) => scene.seat(i, format(worth[i]), worth[i] === top ? 'lead' : ''));
        scene.sound.gain(700, 0);
        scene.after(1900, () => scene.finish(ranking(worth)));
      });
    }

    return {
      start() {
        live = true;
        ask();
      },
      act(i, what) {
        if (!live) return;
        if (what.do === 'throw' && stage === 'throw' && !rolled[i]) {
          roll(i, scene.clamp(Math.round(what.value) || 1, 1, 6));
          scene.changed();
          if (players.every((one) => rolled[one.i] || !one.on)) {
            players.forEach((one) => !rolled[one.i] && roll(one.i, fairValue()));
            scene.after(500, walk);
          }
        } else if (what.do === 'deal' && stage === 'deal' && deals[i] && !deals[i].done) {
          const deal = deals[i], c = deal.cell;
          deal.done = true;
          if (what.yes && money[i] >= deal.sum && (deal.build ? owner[c] === i : owner[c] < 0)) {
            money[i] -= deal.sum;
            owner[c] = i;
            floors[c]++;
            paint();
            float(i, `−${deal.sum}`, false);
            show(i, 'done');
            const { x, y } = plane.spot(STREET[c][0] + 0.5, STREET[c][1] + 0.35, 0.3);
            scene.fx.pop(x, y, { count: 16, power: 0.45, life: 1 });
            scene.sound.gain(300, 0);
            // Дом купили из-под носа.
            deals.forEach((one, k) => {
              if (one && !one.done && !one.build && one.cell === c) {
                one.done = true;
                scene.tell(k, { late: 1 });
              }
            });
          }
          scene.changed();
          if (deals.every((one) => !one || one.done)) scene.after(650, () => stage === 'deal' && next());
        }
      },
      layout() {
        paint();
        place();
        center();
      },
      state: () => ({ round, stage, rolled, money, deals: deals.map((one) => (one && !one.done ? [one.sum, one.build ? 1 : 0] : null)), homes: players.map(({ i }) => owner.filter((one) => one === i).length) }),
    };
  },

  pad(key) {
    const { view, calm } = key;
    key.root.innerHTML = '<div class="tray"></div><div class="answers"><button class="key white bidkey"></button><button class="key bidkey"></button></div>';
    const [tray, answers] = key.root.children, [yes, no] = answers.children;
    const hand = createHandful(view, 1, { calm });
    let mini = null;
    let round = 0;
    let value = 6;
    let thrown = false;
    let room = null;
    let late = false;

    function layout() {
      const box = tray.getBoundingClientRect();
      if (!box.width) return;
      const unit = Math.min(box.width / 3, box.height / 2.8, 130);
      view.aim({ x: box.left + box.width / 2, y: box.top + box.height / 2, unit, far: 13 });
      room = { x0: -box.width / unit / 2 + 0.1, x1: box.width / unit / 2 - 0.1, z0: -box.height / unit / 2 + 0.2, z1: box.height / unit / 2 - 0.2 };
      hand.put(0, { x: 0, z: 0, value });
    }

    async function toss() {
      if (thrown || !mini || mini.stage !== 'throw' || mini.rolled[key.i]) return;
      thrown = true;
      paint();
      value = fairValue();
      await hand.toss([0], [value], room);
      key.act({ do: 'throw', value });
      if (key.root.isConnected) hand.fly(0, { x: 0, z: 0, value, angle: 0 }, { time: 0.2, height: 0.05 });
    }

    function paint() {
      const deal = mini.stage === 'deal' ? mini.deals[key.i] : null;
      yes.hidden = !(deal || (mini.stage === 'throw' && !thrown && !mini.rolled[key.i]));
      no.hidden = !deal;
      if (deal) {
        yes.innerHTML = `<b>${deal[1] ? t('Надстроить') : t('Купить')}</b><span></span>`;
        yes.lastElementChild.textContent = plural('{n} монета|{n} монеты|{n} монет', deal[0]);
        no.innerHTML = `<b>${t('Не надо')}</b>`;
      } else yes.innerHTML = `<b>${t('Бросить')}</b>`;
    }

    yes.addEventListener('click', () => {
      if (mini.stage === 'throw') toss();
      else {
        yes.hidden = no.hidden = true;
        key.act({ do: 'deal', yes: true });
      }
    });
    no.addEventListener('click', () => {
      yes.hidden = no.hidden = true;
      key.act({ do: 'deal', yes: false });
    });
    tray.addEventListener('pointerdown', toss);
    hand.show(true);
    layout();

    return {
      layout,
      show(next) {
        if (!next || !next.round) return;
        mini = next;
        if (mini.round !== round) {
          round = mini.round;
          thrown = late = false;
          key.buzz(30);
        }
        paint();
        const deal = mini.stage === 'deal' ? mini.deals[key.i] : null, purse = t('Монет: {n}', { n: format(mini.money[key.i]) });
        if (deal) key.say(deal[1] ? t('Это твой дом') : t('Дом свободен!'), purse);
        else if (mini.stage === 'throw' && !mini.rolled[key.i] && !thrown) key.say(t('Бросай!'), purse);
        else key.say(late ? t('Дом уже купили') : t('Смотри на телевизор'), purse);
      },
      tell(what) {
        if (!what.late) return;
        late = true;
        key.buzz([60, 40, 60]);
      },
      stop() {
        hand.show(false);
        view.draw({ dice: [] });
      },
    };
  },
};
