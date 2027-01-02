// Мини-игра «Аукцион»: цена падает сама, и забирает тот, кто нажал первым. Последний лот — с тайными ставками.

import { COIN } from '../../art.js';
import { createPress, createWheel } from '../keys.js';
import { fit, ranking } from '../plan.js';
import { format, plural, t } from '../../lang.js';

const PURSE = 100; // монет на весь аукцион
const FALL = 80; // мс на одну монету: со ста до нуля — восемь секунд
const LOOK = 1900; // мс: посмотреть, что продают
const FREE = 1200; // мс: столько лот ещё ждёт, когда цена дошла до нуля
const LATE = 260; // мс: вдруг чьё-то нажатие раньше, а дошло позже
const STEP = 5, THINK = 11; // последний лот: шаг ставки и секунд на неё
const HALF = 10, WHOLE = 100; // очков за половинку и за обе
const LOOT = 40; // очков уносит вор
const CATS = [-40, -20, 20, 50, 90, 150]; // что бывает в мешке

// Что может лежать в коробке: одно из трёх, поровну.
const BOXES = [[10, 20, 30], [0, 20, 60], [0, 40, 50], [10, 30, 80]], LAST = [[0, 50, 100], [0, 30, 120], [20, 50, 90]];
const PAINTS = [['red', 'citron'], ['blue', 'snow'], ['green', 'yellow'], ['teal', 'citron'], ['orange', 'snow']];

const pick = (list) => list[Math.floor(Math.random() * list.length)];

/** Лоты вечера: каждый раз другие. Вор не приходит, пока красть нечего, а половинки не стоят рядом. */
function catalogue(n, shuffle) {
  const boxes = shuffle(BOXES).map((sums) => ({ kind: 'box', sums })), halves = shuffle([0, 1]).map((side) => ({ kind: 'half', side }));
  const odd = shuffle([{ kind: 'cat' }, { kind: 'thief' }]);
  const rest = fit(n, [].concat(halves, odd[0]), [].concat(halves, odd), [].concat(halves, odd, boxes.slice(1, 3)));
  const paints = shuffle(PAINTS), wrong = (list) => list.some(({ kind }, k) => (kind === 'thief' && k < 2) || (kind === 'half' && k && list[k - 1].kind === 'half'));
  let list;
  do list = [boxes[0]].concat(shuffle(rest));
  while (wrong(list));
  return list.concat({ kind: 'secret', sums: pick(LAST) }).map((lot, k) => Object.assign(lot, { paint: paints[k % paints.length] }));
}

const gift = ([body, bow]) => `<svg viewBox="0 0 200 210" aria-hidden="true">
  <g class="base"><path d="M22 92h156v100q0 10-10 10H32q-10 0-10-10z" fill="var(--${body})"/><path d="M22 176h156v16q0 10-10 10H32q-10 0-10-10z" fill="var(--${body}-side)"/><path d="M84 92h32v110H84z" fill="var(--${bow})"/><path d="M84 176h32v26H84z" fill="var(--${bow}-side)"/><path d="M22 92h156v12H22z" fill="var(--shade)" opacity="0.22"/></g>
  <g class="lid"><path d="M96 54C70 8 36 14 40 34c3 14 30 20 56 20zM104 54c26-46 60-40 56-20-3 14-30 20-56 20z" fill="none" stroke="var(--${bow})" stroke-width="13" stroke-linejoin="round"/><rect x="10" y="54" width="180" height="42" rx="10" fill="var(--${body})"/><path d="M10 82h180v4q0 10-10 10H20q-10 0-10-10z" fill="var(--${body}-side)"/><path d="M82 54h36v42H82z" fill="var(--${bow})"/><path d="M82 82h36v14H82z" fill="var(--${bow}-side)"/></g></svg>`;

/** Сердце из двух половинок. owners — цвета тех, чьи они; у той, которую ещё не продавали, только контур. */
const HALVES = [
  'M98 186C38 138 14 102 14 66 14 36 38 18 62 18c16 0 28 8 36 22l-12 26 24 30-24 30 16 26z',
  'M102 186c60-48 84-84 84-120 0-30-24-48-48-48-16 0-28 8-36 22L90 66l24 30-24 30 16 26z',
];
const heart = (side, owners) => `<svg viewBox="0 0 200 210" aria-hidden="true">${HALVES.map((path, k) => {
  const hue = k === side ? 'pink' : owners[k];
  return hue ? `<path d="${path}" transform="translate(0 9)" fill="var(--${hue}-side)"/><path d="${path}" fill="var(--${hue})"/>` : `<path d="${path}" fill="none" stroke="var(--ink)" stroke-width="4" stroke-dasharray="10 9" stroke-linejoin="round" opacity="0.7"/>`;
}).join('')}</svg>`;

const THIEF = `<svg viewBox="0 0 200 210" aria-hidden="true"><path d="M84 78c34 0 44 56 52 100 3 15-6 24-22 24H54c-16 0-25-9-22-24 8-44 18-100 52-100z" fill="var(--pip)"/><circle cx="84" cy="56" r="42" fill="var(--pip)"/>
  <path d="M40 44q44-15 88 0v20q-21 14-44 2-23 12-44-2z" fill="var(--board-side)"/><ellipse cx="65" cy="56" rx="11" ry="8.5" fill="var(--flash)"/><ellipse cx="103" cy="56" rx="11" ry="8.5" fill="var(--flash)"/><circle cx="68" cy="56" r="4.6" fill="var(--pip)"/><circle cx="106" cy="56" r="4.6" fill="var(--pip)"/>
  <path d="M140 108c30-4 52 24 52 54 0 28-20 40-44 40s-46-12-44-42c1-24 14-44 36-52z" fill="var(--orange-side)"/><path d="M138 102c32-2 54 26 54 54 0 26-20 38-44 38s-46-12-44-40c1-24 14-46 34-52z" fill="var(--orange)"/><path d="M128 96l10-16 18 2 10-10 4 20-20 14z" fill="var(--orange-side)"/><circle cx="148" cy="150" r="22" fill="var(--yellow-side)"/><circle cx="148" cy="147" r="22" fill="var(--yellow)"/><circle cx="148" cy="147" r="13" fill="none" stroke="var(--yellow-side)" stroke-width="3.6"/></svg>`;
const CAT = `<svg viewBox="0 0 200 210" aria-hidden="true"><path d="M58 78 50 22l34 24h32l34-24-8 56z" fill="var(--pip)"/><path d="M58 40l18 14-14 12zM142 40l-18 14 14 12z" fill="var(--pink)"/><ellipse cx="82" cy="70" rx="11" ry="12" fill="var(--citron)"/><ellipse cx="118" cy="70" rx="11" ry="12" fill="var(--citron)"/><path d="M82 60v20M118 60v20" stroke="var(--pip)" stroke-width="5" stroke-linecap="round"/>
  <path d="M46 92c-26 30-32 62-26 88 4 16 20 22 80 22s76-6 80-22c6-26 0-58-26-88z" fill="var(--yellow-side)"/><path d="M46 88c-26 30-32 62-26 86 4 16 20 20 80 20s76-4 80-20c6-24 0-56-26-86z" fill="var(--yellow)"/><path d="M40 78h120q8 0 8 8v8q0 8-8 8H40q-8 0-8-8v-8q0-8 8-8z" fill="var(--yellow-side)"/><path d="M66 128q34 14 68 0" fill="none" stroke="var(--yellow-side)" stroke-width="6" stroke-linecap="round"/></svg>`;

const NAMES = { box: () => t('Коробка'), half: () => t('Половинка'), thief: () => t('Вор'), cat: () => t('Кот в мешке'), secret: () => t('Последний лот: тайные ставки') };
const sumOf = (sum) => (sum ? format(sum) : t('пусто'));
const points = (sum) => (sum < 0 ? `−${format(-sum)}` : format(sum)); // с котом можно уйти и в минус
/** Что обещает лот — одной строкой. */
function promise({ kind, sums }) {
  if (kind === 'half') return t('Одна — {n} очков, обе вместе — {all}', { n: HALF, all: WHOLE });
  if (kind === 'thief') return t('Уносит {n} очков у того, кто впереди', { n: LOOT });
  if (kind === 'cat') return t('От {from} до {to} очков', { from: points(CATS[0]), to: format(CATS[CATS.length - 1]) });
  return t('Внутри: {list}', { list: sums.map(sumOf).join(' · ') });
}
const priceAt = (began, top, time) => Math.min(top, Math.max(0, top - Math.floor((time - began) / FALL)));

export const auction = {
  id: 'auction',
  title: () => t('Аукцион'),
  rule: () => t('Цена падает сама, и забирает тот, кто нажмёт первым. У каждого {n} монет на всё, а побеждает тот, у кого больше очков', { n: PURSE }),
  how: () => t('Жди, пока подешевеет, но не слишком долго: лот один, а желающих много'),
  more: () => [
    t('Лоты каждый раз другие: коробки, половинки, вор и кот в мешке. Что обещает лот, написано на телевизоре.'),
    t('Последний лот — с тайными ставками: забирает самая большая, и платит только победитель.'),
    t('Сами монеты в конце ничего не стоят: их нужно тратить.'),
  ],

  tv(scene) {
    const { players } = scene;
    const box = scene.add('<div class="lot"><p></p><h2></h2><div class="stand"><div class="gift"></div><div class="slump"><i><u></u></i><b></b></div></div><ol></ol><strong></strong></div>');
    const [note, title, stand, chances, found] = box.children, [prize, tag] = stand.children, [bar, digits] = tag.children, level = bar.firstElementChild;
    const bids = scene.aloft(() => `<span class="bid"><i>${COIN}</i><b></b></span>`).map((el) => el.firstElementChild);
    const lots = catalogue(players.length, scene.shuffle);
    const purse = players.map(() => PURSE), score = players.map(() => 0);
    const halves = [-1, -1]; // чья каждая половинка
    let lot = 0;
    let stage = 'wait'; // 'look' — показываем лот, 'fall' — цена падает, 'bid' — тайные ставки, 'open' — куплено
    let began = 0;
    let top = PURSE; // с какой цены начали
    let calls = []; // кто нажал «Беру»: { i, time }
    let winner = -1;
    let paid = 0;
    let offers = [];
    let drafts = []; // набрали на колесе, а «Поставить» не нажали: выйдет время — поставим за них
    const now = () => lots[Math.max(0, lot - 1)];

    function next() {
      if (lot >= lots.length || !purse.some((left, i) => left >= STEP && players[i].on)) {
        scene.after(300, () => scene.finish(ranking(score, score.some(Boolean))));
        return;
      }
      lot++;
      const { kind, sums, side, paint } = now();
      winner = -1;
      calls = [];
      offers = players.map(() => null);
      drafts = players.map(() => null);
      box.className = 'lot';
      found.textContent = '';
      note.textContent = t('Лот {n} из {all}', { n: lot, all: lots.length });
      title.textContent = NAMES[kind]();
      prize.innerHTML = kind === 'half' ? heart(side, halves.map((i) => (i < 0 ? '' : players[i].hue))) : kind === 'thief' ? THIEF : kind === 'cat' ? CAT : gift(paint);
      chances.innerHTML = (sums ? sums.map(sumOf) : [promise(now())]).map((text) => `<li>${text}</li>`).join('');
      bids.forEach((el, i) => {
        el.className = 'bid shown rest';
        el.lastElementChild.textContent = format(purse[i]);
      });
      players.forEach(({ i }) => scene.seat(i, points(score[i]), ''));
      scene.pop(prize, 320);
      scene.sound.next();
      if (kind === 'secret') {
        stage = 'bid';
        tag.style.opacity = 0;
        scene.timer(THINK, reveal);
      } else {
        stage = 'look';
        top = Math.min(PURSE, Math.max(...purse.filter((left, i) => players[i].on)) + 10); // дороже, чем есть у самого богатого, начинать незачем
        tag.style.opacity = 1;
        show(top);
        began = Date.now() + LOOK;
        scene.after(LOOK, () => {
          stage = 'fall';
          scene.changed();
        });
      }
      scene.changed();
    }

    function show(price) {
      digits.textContent = format(price);
      level.style.transform = `scaleY(${(price / PURSE).toFixed(3)})`;
    }

    // ---------- Цена падает ----------

    function sell() {
      if (stage !== 'fall') return;
      const first = Math.min(...calls.map(({ time }) => time)), { i } = scene.pick(calls.filter(({ time }) => time === first));
      take(i, priceAt(began, top, first));
    }

    async function pass() {
      stage = 'open';
      found.textContent = t('Никто не взял');
      scene.sound.wrong();
      scene.changed();
      await scene.wait(1500);
      next();
    }

    /** Лот достался игроку i. */
    async function take(i, price) {
      stage = 'open';
      winner = i;
      paid = price;
      purse[i] -= price;
      show(price);
      tag.className = `slump hue-${players[i].hue} sold`;
      bids[i].lastElementChild.textContent = format(purse[i]);
      bids[i].className = 'bid shown top';
      scene.seat(i, undefined, 'lead');
      scene.sound.thud(1);
      scene.changed();
      await scene.wait(900);
      tag.className = 'slump';
      const sum = open(i);
      scene.changed();
      const { x, y } = scene.center(prize.getBoundingClientRect());
      if (sum > 0) {
        scene.fx.pop(x, y, { count: 14 + Math.round(sum / 3) });
        scene.sound.gain(sum * 8, 0.1);
      } else scene.sound.bust();
      score[i] += sum;
      scene.seat(i, points(score[i]), sum > 0 ? 'lead' : 'out');
      scene.changed();
      await scene.wait(1900);
      next();
    }

    /** Что внутри. Вернёт, сколько очков это принесло. */
    function open(i) {
      const { kind, sums, side } = now();
      box.classList.add('open');
      if (kind === 'half') {
        const whole = halves[1 - side] === i;
        halves[side] = i;
        found.textContent = whole ? t('Целое! +{n}', { n: format(WHOLE - HALF) }) : `+${format(HALF)}`;
        prize.innerHTML = heart(-1, halves.map((who) => (who < 0 ? '' : players[who].hue)));
        scene.pop(prize, 320);
        return whole ? WHOLE - HALF : HALF;
      }
      if (kind === 'thief') {
        const rich = scene.shuffle(players).filter((one) => one.i !== i).sort((a, b) => score[b.i] - score[a.i])[0], loot = rich ? Math.max(0, Math.min(LOOT, score[rich.i])) : 0;
        if (loot) {
          score[rich.i] -= loot;
          const seat = scene.seat(rich.i, points(score[rich.i]), 'out');
          if (seat) scene.float(scene.center(seat.getBoundingClientRect()), `−${format(loot)}`, false);
          scene.tell(rich.i, { robbed: loot });
        }
        found.textContent = loot ? `+${format(loot)}` : t('Красть нечего');
        return loot;
      }
      const list = kind === 'cat' ? CATS : sums, sum = pick(list);
      if (kind === 'cat') scene.pop(prize, 320);
      else chances.children[list.indexOf(sum)].className = 'true';
      found.textContent = sum > 0 ? `+${format(sum)}` : sum ? points(sum) : t('Пусто!');
      return sum;
    }

    // ---------- Тайные ставки ----------

    async function reveal() {
      if (stage !== 'bid') return;
      stage = 'open';
      offers = offers.map((offer, i) => offer || drafts[i]);
      scene.calmFuse();
      scene.changed();
      players.forEach(({ i }) => scene.seat(i, points(score[i]), ''));
      // Ставки открываются по одной: от самой маленькой к самой большой.
      const list = players.filter(({ i }) => offers[i]).sort((a, b) => offers[a.i].sum - offers[b.i].sum || offers[b.i].time - offers[a.i].time);
      const best = list[list.length - 1];
      bids.forEach((el) => (el.className = 'bid'));
      await scene.wait(450);
      for (const [k, { i }] of list.entries()) {
        const el = bids[i];
        el.lastElementChild.textContent = format(offers[i].sum);
        el.classList.add('shown');
        scene.sound.rise((k + 1) / list.length, 0.16);
        await scene.wait(best.i === i ? 260 : Math.min(420, 1500 / list.length));
      }
      if (best && offers[best.i].sum) take(best.i, offers[best.i].sum);
      else pass();
    }

    const fits = (i, sum) => stage === 'bid' && sum >= 0 && sum <= purse[i];
    const round = (sum) => Math.round(sum / STEP) * STEP;

    return {
      start: next,
      /** Что сейчас на колесе: [какой лот, сколько монет]. */
      keys(i, [when, sum]) {
        if (when !== lot || !fits(i, sum) || (drafts[i] && drafts[i].sum === round(sum))) return;
        drafts[i] = { sum: round(sum), time: Date.now() };
      },
      act(i, { do: what, sum, time }) {
        if (what === 'take' && stage === 'fall') {
          const when = scene.clamp(time, began, Date.now());
          if (purse[i] < priceAt(began, top, when) || calls.some((one) => one.i === i)) return;
          calls.push({ i, time: when });
          if (calls.length === 1) scene.after(LATE, sell);
        } else if (what === 'bid' && fits(i, sum)) {
          offers[i] = { sum: round(sum), time };
          scene.seat(i, '✓', 'done');
          scene.sound.mark(true, 1);
          scene.changed();
          if (players.every((one) => !one.on || offers[one.i] || purse[one.i] < STEP) && scene.left > 1.2) scene.timer(1.2, reveal);
        }
      },
      frame() {
        if (stage !== 'fall' || calls.length) return;
        const price = priceAt(began, top, Date.now());
        if (digits.textContent !== format(price)) {
          show(price);
          if (price % 10 === 0) scene.sound.tick(0.4);
        }
        if (Date.now() > began + top * FALL + FREE) pass();
      },
      state: () => ({ lot, stage, began, top, kind: lot ? now().kind : '', sums: lot && now().sums ? now().sums : [], halves, purse, score, winner, paid }),
      own: (i) => ({ sum: offers[i] ? offers[i].sum : -1 }),
    };
  },

  pad(key) {
    let lot = 0;
    let mini = null;
    let pressed = false;
    let press = null;
    let wheel = null;
    let bid = null;
    let sent = -1;
    let beat = 0;

    /** Кнопка с падающей ценой. */
    function button() {
      wheel = bid = null;
      key.root.textContent = '';
      press = createPress(key.root, {
        down() {
          if (pressed || mini.stage !== 'fall' || priceAt(mini.began, mini.top, key.now()) > mini.purse[key.i]) return;
          pressed = true;
          key.act({ do: 'take' });
          key.buzz(40);
        },
      });
    }

    (function tick() {
      beat = requestAnimationFrame(tick);
      if (!press || !mini || pressed || mini.stage === 'open') return;
      const price = priceAt(mini.began, mini.top, mini.stage === 'fall' ? key.now() : 0);
      press.label(price > mini.purse[key.i] || mini.stage !== 'fall' ? format(price) : t('Беру за {n}', { n: format(price) }));
      press.el.classList.toggle('dear', price > mini.purse[key.i] || mini.stage !== 'fall');
    })();

    /** Последний лот: сколько монет поставить, крутят колесом. */
    function build(purse) {
      press = null;
      key.root.innerHTML = `<div class="purse"><i>${COIN}</i><b></b></div>`;
      wheel = createWheel(key.root, {
        from: 0, to: Math.floor(purse / STEP), value: 0, show: (v) => format(v * STEP),
        on(v) {
          key.keys([lot, v * STEP]);
          label();
        },
      });
      const row = document.createElement('div');
      row.innerHTML = '<button class="key white bidkey"><b></b></button>';
      [bid] = row.children;
      key.root.append(bid);
      bid.addEventListener('click', () => {
        sent = wheel.value * STEP;
        key.act({ do: 'bid', sum: sent });
        label();
      });
      key.root.querySelector('.purse b').textContent = coins(purse);
      label();
    }
    const coins = (sum) => plural('{n} монета|{n} монеты|{n} монет', sum);

    function label() {
      const sum = wheel.value * STEP;
      bid.firstElementChild.textContent = sent === sum ? t('Ставка принята') : t('Поставить {n}', { n: format(sum) });
      bid.disabled = sent === sum;
    }

    return {
      show(next, own) {
        if (!next || !next.lot) return;
        mini = next;
        const mine = mini.purse[key.i], total = t('Твой счёт: {n}', { n: points(mini.score[key.i]) });
        if (mini.lot !== lot) {
          ({ lot } = mini);
          pressed = false;
          sent = own.sum;
          key.wake();
          if (mini.kind === 'secret') build(mine);
          else button();
          key.buzz(30);
        }
        if (mini.stage === 'open') {
          const won = mini.winner === key.i;
          key.rest(won ? t('Твоё за {n}!', { n: format(mini.paid) }) : mini.winner < 0 ? t('Никто не взял') : t('Забирает {name}', { name: key.names[mini.winner] }), total);
        } else if (mini.kind === 'secret' && mine < STEP) key.rest(t('Монеты кончились'), total);
        else key.say(mini.kind === 'secret' ? t('Сколько поставишь?') : NAMES[mini.kind](), mini.kind === 'secret' ? promise(mini) : `${promise(mini)}. ${t('У тебя {list}', { list: coins(mine) })}`);
      },
      tell: ({ robbed }) => robbed && key.buzz([60, 40, 160]),
      stop: () => cancelAnimationFrame(beat),
    };
  },
};
