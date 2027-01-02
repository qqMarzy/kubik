// Мини-игра «Квартал»: быстрая монополия. Все ходят разом, а кубиков два: на какой пойти, решаешь сам.

import { createHandful } from '../../dice/handful.js';
import { fairValue } from '../../dice/throw.js';
import { fit, ranking } from '../plan.js';
import { block } from '../plane.js';
import { face } from '../../art.js';
import { format, plural, t } from '../../lang.js';

const ROUNDS = 8, RUSH = 2; // бросков, и сколько последних — в час пик
const PURSE = 200; // монет в начале
const LAP = 60; // за каждый круг
const THINK = 12; // секунд: бросить и выбрать
const FLOORS = 3;

/** Улица для n игроков: клетки по кругу — от левого нижнего угла вправо, вверх, влево и вниз. */
function town(n) {
  const [w, d] = fit(n, [5, 3], [5, 4], [7, 4]), gifts = fit(n, [3, 8], [3, 10], [4, 9, 14]), street = [];
  for (let x = 0; x < w; x++) street.push([x, d - 1]);
  for (let z = d - 2; z >= 0; z--) street.push([w - 1, z]);
  for (let x = w - 2; x >= 0; x--) street.push([x, 0]);
  for (let z = 1; z < d - 1; z++) street.push([0, z]);
  const long = street.length, round = (sum) => Math.round(sum / 5) * 5;
  /** Сколько стоит дом: чем дальше от старта, тем дороже. */
  const price = (c) => (c === 0 || gifts.includes(c) ? 0 : 40 + Math.round((c * 90) / long / 10) * 10);
  const extra = (c) => round(price(c) * 0.6); // сколько стоит ещё один этаж
  const worth = (c, floors) => price(c) + extra(c) * (floors - 1); // сколько в дом уже вложено
  const rent = (c, floors, rush) => round(price(c) * [0, 0.5, 0.9, 1.4][floors]) * (rush ? 2 : 1);
  /** Что ждёт игрока i на клетке c: kind и цена; buy — за сколько можно перекупить чужой дом. */
  const offer = (c, i, { owner, floors, rush }) => {
    if (!price(c)) return { kind: c ? 'gift' : 'start', sum: 0 };
    if (owner[c] < 0) return { kind: 'free', sum: price(c) };
    if (owner[c] === i) return { kind: 'mine', sum: floors[c] < FLOORS ? extra(c) : 0 };
    return { kind: 'rent', sum: rent(c, floors[c], rush), buy: 2 * worth(c, floors[c]) };
  };
  return { w, d, street, long, gifts, price, extra, worth, rent, offer };
}

export const quarter = {
  id: 'quarter',
  title: () => t('Квартал'),
  rule: () => t('Все ходят разом. Свободный дом покупай, за чужой плати или перекупай. Через {n} бросков побеждает самый богатый', { n: ROUNDS }),
  how: () => t('Бросай два кубика и выбирай, на какой пойти: куда попадёшь, видно сразу. Один дом на двоих — купит тот, кто решит раньше'),
  more: () => [
    t('За полный круг — плюс {n} монет, на клетке «?» — сюрприз.', { n: LAP }),
    t('Чужой дом можно перекупить за двойную цену: деньги получит хозяин.'),
    t('Чем выше дом, тем дороже в нём остановиться. Последние {n} броска — час пик, и плата вдвое больше. В конце дома тоже считаются деньгами.', { n: RUSH }),
  ],

  tv(scene) {
    const { players, n } = scene;
    const { w: W, d: D, street: STREET, long: LONG, gifts: GIFTS, price, extra, worth, rent, offer } = town(n);
    const plane = scene.plane({ w: W, d: D, edge: 0.18, high: 0.9, rect: () => scene.field({ side: 10, top: 5, bottom: 14 }) });
    const owner = STREET.map(() => -1), floors = STREET.map(() => 0);
    const money = players.map(() => PURSE), at = players.map(() => 0);
    let round = 0;
    let stage = 'wait'; // 'throw' — бросают и выбирают, 'walk' — идут
    let rolled = players.map(() => null); // пара кубиков каждого
    let picks = players.map(() => null); // { die, yes, time }: на какой кубик пошёл и покупает ли
    const rush = () => round > ROUNDS - RUSH;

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
        const text = c === 0 ? `<b>+${LAP}</b>` : GIFTS.includes(c) ? '<b class="wonder">?</b>' : `<span>${owner[c] < 0 ? price(c) : `−${rent(c, floors[c], rush())}`}</span>`;
        if (el.innerHTML !== text) el.innerHTML = text;
        el.className = owner[c] >= 0 ? 'mine' : '';
        el.style.color = owner[c] >= 0 ? `var(--${players[owner[c]].hue === 'yellow' ? 'on-yellow' : players[owner[c]].hue === 'orange' ? 'on-orange' : players[owner[c]].hue === 'snow' ? 'pip' : 'flash'})` : '';
      });
    }

    const dice = scene.aloft(() => '<span class="cast pair"></span>').map((el) => el.firstElementChild);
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
      rolled = players.map(() => null);
      picks = players.map(() => null);
      dice.forEach((el) => (el.className = 'cast pair'));
      note.textContent = rush() ? t('Час пик: плата вдвое!') : t('Бросок {n} из {all}', { n: round, all: ROUNDS });
      if (round === ROUNDS - RUSH + 1) {
        paint();
        scene.pop(note, 320);
        scene.sound.alarm();
      }
      players.forEach(({ i }) => show(i));
      // Кто не успел, за того бросим сами, и пойдёт он на первый кубик, ничего не покупая.
      scene.timer(THINK, () => {
        players.forEach(({ i }) => {
          if (!rolled[i]) roll(i, [fairValue(), fairValue()]);
          if (!picks[i]) choose(i, 0, false, Infinity);
        });
        walk();
      });
      scene.changed();
    }

    function roll(i, pair) {
      rolled[i] = pair;
      dice[i].innerHTML = pair.map((value) => `<i>${face(value)}</i>`).join('');
      dice[i].className = 'cast pair shown';
      scene.sound.land(scene.pan(scene.center(dice[i].getBoundingClientRect()).x));
    }

    function choose(i, die, yes, time) {
      picks[i] = { die, yes, time };
      dice[i].children[1 - die].className = 'spare';
      show(i, 'done');
    }

    const hop = (i, from, to) => new Promise((done) => {
      const [x0, z0] = stand(i, from), [x1, z1] = stand(i, to), start = performance.now();
      (function step() {
        const u = Math.min(1, (performance.now() - start) / 175);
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
      await scene.wait(250);
      await Promise.all(players.map(async ({ i }) => {
        const steps = rolled[i][picks[i].die];
        for (let k = 0; k < steps; k++) {
          const to = (at[i] + 1) % LONG;
          await hop(i, at[i], to);
          at[i] = to;
          scene.sound.step(k, steps, scene.pan(plane.spot(...stand(i, to)).x));
          if (to === 0) {
            money[i] += LAP;
            float(i, `+${LAP}`, true);
            show(i);
          }
        }
      }));
      await scene.wait(150);
      await settle();
      next();
    }

    /** Кто куда попал: сначала сюрпризы и плата, потом покупки — кто решил раньше, тот первый. */
    async function settle() {
      const lucky = players.filter(({ i }) => GIFTS.includes(at[i]));
      lucky.forEach(({ i }) => {
        const sum = scene.pick([80, 60, 40, 30, 20, -20, -40]);
        money[i] = Math.max(0, money[i] + sum);
        float(i, sum > 0 ? `+${sum}` : `−${-sum}`, sum > 0);
        show(i, sum > 0 ? 'done' : 'out');
        if (sum > 0) scene.sound.coin(0, 2);
        else scene.sound.wrong();
      });

      const was = owner.slice(), guests = players.filter(({ i }) => was[at[i]] >= 0 && was[at[i]] !== i);
      const pay = (i, to, sum) => {
        const paid = Math.min(money[i], sum);
        money[i] -= paid;
        money[to] += paid;
        float(i, `−${paid}`, false);
        show(i, 'out');
        show(to, 'done');
        scene.sound.coin(0, 0);
      };
      const tenants = guests.filter(({ i }) => !picks[i].yes || money[i] < 2 * worth(at[i], floors[at[i]]));
      tenants.forEach(({ i }) => pay(i, was[at[i]], rent(at[i], floors[at[i]], rush())));
      if (lucky.length + tenants.length) await scene.wait(850);

      const buyers = players.filter((one) => picks[one.i].yes && !tenants.includes(one)).sort((a, b) => picks[a.i].time - picks[b.i].time);
      for (const { i } of buyers) {
        const c = at[i], { kind, sum, buy } = offer(c, i, { owner, floors, rush: rush() }), cost = buy || sum;
        if (!cost || money[i] < cost || (was[c] < 0 && kind !== 'free')) { // дом купили из-под носа или уже не на что
          scene.tell(i, { late: 1 });
          continue;
        }
        if (kind === 'rent') pay(i, owner[c], cost);
        else {
          money[i] -= cost;
          float(i, `−${cost}`, false);
        }
        owner[c] = i;
        if (kind !== 'rent') floors[c]++;
        paint();
        show(i, 'done');
        const { x, y } = plane.spot(STREET[c][0] + 0.5, STREET[c][1] + 0.35, 0.3);
        scene.fx.pop(x, y, { count: 16, power: 0.45, life: 1 });
        scene.sound.gain(300, 0);
        await scene.wait(150);
      }
      await scene.wait(buyers.length ? 600 : 150);
    }

    function next() {
      if (round < ROUNDS) {
        ask();
        return;
      }
      // Конец: дома превращаются в деньги.
      stage = 'over';
      scene.changed();
      const rich = players.map(({ i }) => money[i] + owner.reduce((sum, one, c) => sum + (one === i ? worth(c, floors[c]) : 0), 0));
      note.textContent = t('Считаем дома');
      scene.after(900, () => {
        const top = Math.max(...rich);
        players.forEach(({ i }) => scene.seat(i, format(rich[i]), rich[i] === top ? 'lead' : ''));
        scene.sound.gain(700, 0);
        scene.after(1900, () => scene.finish(ranking(rich)));
      });
    }

    return {
      start: ask,
      act(i, { do: what, id, yes, values, time }) {
        if (stage !== 'throw') return;
        if (what === 'throw' && !rolled[i] && Array.isArray(values) && values.length === 2 && values.every((value) => value >= 1 && value <= 6)) {
          roll(i, values);
          scene.changed();
        } else if (what === 'go' && rolled[i] && !picks[i] && (id === 0 || id === 1)) {
          choose(i, id, Boolean(yes), time);
          scene.sound.mark(true, 1);
          scene.changed();
          if (players.every((one) => picks[one.i] || !one.on)) {
            players.filter((one) => !picks[one.i]).forEach((one) => {
              if (!rolled[one.i]) roll(one.i, [fairValue(), fairValue()]);
              choose(one.i, 0, false, Infinity);
            });
            scene.after(250, walk);
          }
        }
      },
      layout() {
        paint();
        place();
        center();
      },
      state: () => ({ round, stage, rolled, chosen: picks.map(Boolean), at, owner, floors, money, rush: rush() }),
    };
  },

  pad(key) {
    const { view, calm } = key;
    const { long, gifts, offer } = town(key.n);
    key.root.innerHTML = `<div class="tray"></div><div class="ways"></div><button class="key white bidkey"><b>${t('Бросить')}</b></button>`;
    const [tray, ways, start] = key.root.children;
    const hand = createHandful(view, 2, { calm });
    let mini = null;
    let round = 0;
    let values = [3, 5];
    let thrown = false;
    let chosen = false;
    let room = null;
    let late = false;
    const coins = (sum) => plural('{n} монета|{n} монеты|{n} монет', sum);

    /** Кубики стоят над своими кнопками: левый над левыми, правый над правыми. */
    const spots = () => values.map((value, k) => ({ x: (k ? 1 : -1) * (room ? room.x1 / 2 + 0.05 : 1), z: 0, value, angle: 0 }));
    function layout() {
      const box = tray.getBoundingClientRect();
      if (!box.width) return;
      const unit = Math.min(box.width / 4.4, box.height / 1.9, 96);
      view.aim({ x: box.left + box.width / 2, y: box.top + box.height / 2, unit, far: 14 });
      room = { x0: -box.width / unit / 2 + 0.1, x1: box.width / unit / 2 - 0.1, z0: -box.height / unit / 2 + 0.3, z1: box.height / unit / 2 - 0.3 };
      spots().forEach((spot, k) => hand.put(k, spot));
    }

    async function toss() {
      if (thrown || !mini || mini.stage !== 'throw' || mini.rolled[key.i]) return;
      thrown = true;
      start.hidden = true;
      values = [fairValue(), fairValue()];
      await hand.toss([0, 1], values, room);
      if (!key.root.isConnected) return;
      key.act({ do: 'throw', values });
      spots().forEach((spot, k) => hand.fly(k, spot, { time: 0.22, height: 0.1 }));
      offers();
      say();
    }

    /** Что будет, если пойти на кубик k: куда попадёшь и кнопки. */
    function way(k) {
      const c = (mini.at[key.i] + values[k]) % long, money = mini.money[key.i] + (mini.at[key.i] + values[k] >= long ? LAP : 0);
      const { kind, sum, buy } = offer(c, key.i, mini), hue = kind === 'rent' ? key.hues[mini.owner[c]] : kind === 'mine' ? key.hues[key.i] : '';
      const place = { start: t('Старт'), gift: t('Сюрприз'), free: t('Свободный дом'), mine: t('Твой дом'), rent: kind === 'rent' ? t('Дом: {name}', { name: key.names[mini.owner[c]] }) : '' }[kind];
      const go = (words, price, yes, white) => ({ words, price, yes, white });
      const keys = {
        start: [go(t('Пойти'), 0, false, true)],
        gift: [go(t('Пойти'), 0, false, true)],
        free: money >= sum ? [go(t('Купить'), sum, true, true), go(t('Не покупать'), 0, false)] : [go(t('Пойти'), 0, false, true)],
        mine: sum && money >= sum ? [go(t('Надстроить'), sum, true, true), go(t('Пойти'), 0, false)] : [go(t('Пойти'), 0, false, true)],
        rent: [go(t('Заплатить'), Math.min(money, sum), false, true)].concat(money >= buy ? go(t('Перекупить'), buy, true) : []),
      }[kind];
      const el = document.createElement('div');
      el.className = `route ${hue ? `hue-${hue}` : ''}`;
      el.innerHTML = `<p></p><em></em>${keys.map(({ white }) => `<button class="key ${white ? 'white' : ''}"><b></b><span></span></button>`).join('')}`;
      el.children[0].textContent = place;
      el.children[1].textContent = kind === 'free' && money < sum ? t('Стоит {n}', { n: format(sum) }) : c < mini.at[key.i] && kind !== 'start' ? `+${LAP}` : '';
      keys.forEach(({ words, price, yes }, n) => {
        const button = el.children[2 + n];
        button.children[0].textContent = words;
        button.children[1].textContent = price ? coins(price) : '';
        button.addEventListener('click', () => pick(k, yes, button));
      });
      return el;
    }

    function offers() {
      ways.textContent = '';
      ways.append(way(0), way(1));
    }

    function pick(die, yes, button) {
      if (chosen || mini.stage !== 'throw') return;
      chosen = true;
      key.act({ do: 'go', id: die, yes });
      key.buzz(20);
      ways.classList.add('wait');
      ways.children[1 - die].classList.add('spare');
      button.classList.add('chosen');
      say();
    }

    function say() {
      const purse = `${t('Монет: {n}', { n: format(mini.money[key.i]) })}${mini.rush ? ` · ${t('час пик')}` : ''}`;
      if (mini.stage !== 'throw' || chosen) key.say(late ? t('Дом уже купили') : t('Смотри на телевизор'), purse);
      else key.say(thrown ? t('Куда пойдёшь?') : t('Бросай!'), purse);
    }

    start.addEventListener('click', toss);
    tray.addEventListener('pointerdown', toss);
    hand.show(true);
    layout();

    return {
      layout,
      show(next) {
        if (!next || !next.round) return;
        mini = next;
        if (mini.round !== round) {
          ({ round } = mini);
          thrown = chosen = late = false;
          start.hidden = false;
          ways.className = 'ways';
          ways.textContent = '';
          key.buzz(30);
        }
        // Бросок дошёл, а страница с тех пор открылась заново: кнопки те же.
        if (mini.stage === 'throw' && mini.rolled[key.i] && !thrown) {
          thrown = true;
          start.hidden = true;
          values = mini.rolled[key.i];
          chosen = mini.chosen[key.i];
          layout();
          offers();
        }
        if (mini.stage === 'over') start.hidden = true;
        say();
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
