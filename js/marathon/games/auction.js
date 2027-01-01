// Мини-игра «Аукцион»: приз на экране, все тайно ставят монеты. Больше всех — забирает, но внутри может быть пусто.

import { createWheel } from '../keys.js';
import { ranking, shuffle } from '../plan.js';
import { format, plural, t } from '../../lang.js';

const LOTS = 6;
const PURSE = 100; // монет на весь аукцион
const STEP = 5;
const THINK = 10; // секунд на ставку

// Что может лежать в коробке: одно из трёх, поровну. Дороже — в конце.
const BOXES = [[10, 20, 30], [0, 20, 60], [0, 40, 50], [10, 30, 80], [0, 50, 100], [0, 30, 120]];
const PAINTS = [['red', 'citron'], ['blue', 'snow'], ['green', 'yellow'], ['pink', 'snow'], ['teal', 'citron'], ['orange', 'snow']];

const gift = ([body, bow]) => `<svg viewBox="0 0 200 210" aria-hidden="true">
  <g class="base"><path d="M22 92h156v100q0 10-10 10H32q-10 0-10-10z" fill="var(--${body})"/><path d="M22 176h156v16q0 10-10 10H32q-10 0-10-10z" fill="var(--${body}-side)"/><path d="M84 92h32v110H84z" fill="var(--${bow})"/><path d="M84 176h32v26H84z" fill="var(--${bow}-side)"/><path d="M22 92h156v12H22z" fill="var(--shade)" opacity="0.22"/></g>
  <g class="lid"><path d="M96 54C70 8 36 14 40 34c3 14 30 20 56 20zM104 54c26-46 60-40 56-20-3 14-30 20-56 20z" fill="none" stroke="var(--${bow})" stroke-width="13" stroke-linejoin="round"/><rect x="10" y="54" width="180" height="42" rx="10" fill="var(--${body})"/><path d="M10 82h180v4q0 10-10 10H20q-10 0-10-10z" fill="var(--${body}-side)"/><path d="M82 54h36v42H82z" fill="var(--${bow})"/><path d="M82 82h36v14H82z" fill="var(--${bow}-side)"/></g></svg>`;

const COIN = '<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="22" r="16" fill="var(--yellow-side)"/><circle cx="20" cy="19" r="16" fill="var(--yellow)"/><circle cx="20" cy="19" r="10" fill="none" stroke="var(--yellow-side)" stroke-width="2.6"/></svg>';

export const auction = {
  id: 'auction',
  title: () => t('Аукцион'),
  rule: () => t('У каждого {n} монет на все {all} коробок. Кто поставит больше, тот и забирает коробку. Побеждает не богатый, а тот, у кого больше очков', { n: PURSE, all: LOTS }),
  how: () => t('Поставь монеты тайно. Платит только победитель, а поставили поровну — заберёт тот, кто раньше'),
  more: () => [
    t('В коробке одно из трёх чисел, которые на ней написаны. Бывает и ноль.'),
    t('Сами монеты в конце ничего не стоят: их нужно тратить.'),
  ],

  tv(scene) {
    const { players } = scene;
    const box = scene.add(`<div class="lot"><p></p><div class="gift"></div><ol></ol><strong></strong></div>`);
    const [note, prize, chances, found] = box.children;
    const bids = scene.aloft(() => `<span class="bid"><i>${COIN}</i><b></b></span>`).map((el) => el.firstElementChild);
    const purse = players.map(() => PURSE), score = players.map(() => 0);
    const paints = shuffle(PAINTS);
    let lot = 0;
    let stage = 'wait';
    let offers = [];
    let drafts = []; // набрали на колесе, а «Поставить» не нажали: выйдет время — поставим за них

    function ask() {
      lot++;
      stage = 'bid';
      offers = players.map(() => null);
      drafts = players.map(() => null);
      box.className = 'lot';
      found.textContent = '';
      note.textContent = t('Коробка {n} из {all}', { n: lot, all: LOTS });
      prize.innerHTML = gift(paints[lot - 1]);
      chances.innerHTML = BOXES[lot - 1].map((sum) => `<li>${sum ? format(sum) : t('пусто')}</li>`).join('');
      // Пока думают, над плитками видно, у кого сколько осталось.
      bids.forEach((el, i) => {
        el.className = 'bid shown rest';
        el.lastElementChild.textContent = format(purse[i]);
      });
      players.forEach(({ i }) => scene.seat(i, format(score[i]), ''));
      scene.pop(prize, 320);
      scene.sound.next();
      scene.timer(THINK, open);
      scene.changed();
    }

    async function open() {
      if (stage !== 'bid') return;
      stage = 'open';
      offers = offers.map((offer, i) => offer || drafts[i]);
      scene.calmFuse();
      scene.changed();
      players.forEach(({ i }) => scene.seat(i, format(score[i]), ''));
      // Ставки открываются по одной: от самой маленькой к самой большой.
      const list = players.filter(({ i }) => offers[i]).sort((a, b) => offers[a.i].sum - offers[b.i].sum || offers[b.i].time - offers[a.i].time);
      const top = list[list.length - 1];
      bids.forEach((el) => (el.className = 'bid'));
      await scene.wait(450);
      for (const [k, { i }] of list.entries()) {
        const el = bids[i];
        el.lastElementChild.textContent = format(offers[i].sum);
        el.classList.add('shown');
        scene.sound.rise((k + 1) / list.length, 0.16);
        await scene.wait(top.i === i ? 260 : Math.min(420, 1500 / list.length));
      }
      if (!top || !offers[top.i].sum) {
        found.textContent = t('Никто не взял');
        scene.sound.wrong();
        await scene.wait(1400);
        after();
        return;
      }
      const { i } = top, sum = scene.pick(BOXES[lot - 1]), place = chances.children[BOXES[lot - 1].indexOf(sum)];
      purse[i] -= offers[i].sum;
      bids[i].classList.add('top');
      scene.seat(i, undefined, 'lead');
      scene.sound.thud(1);
      await scene.wait(900);
      box.classList.add('open');
      found.textContent = sum ? `+${format(sum)}` : t('Пусто!');
      place.className = 'true';
      const { x, y } = scene.center(prize.getBoundingClientRect());
      if (sum) {
        scene.fx.pop(x, y, { count: 14 + Math.round(sum / 3) });
        scene.sound.gain(sum * 8, 0.1);
      } else scene.sound.bust();
      score[i] += sum;
      scene.seat(i, format(score[i]), sum ? 'lead' : 'out');
      scene.changed();
      await scene.wait(1900);
      after();
    }

    function after() {
      if (lot < LOTS && purse.some((left) => left >= STEP)) ask();
      else scene.after(400, () => scene.finish(ranking(score, score.some(Boolean))));
    }

    const fits = (i, sum) => stage === 'bid' && sum >= 0 && sum <= purse[i];
    const round = (sum) => Math.round(sum / STEP) * STEP;

    return {
      start: ask,
      /** Что сейчас на колесе: [какая коробка, сколько монет]. */
      keys(i, [when, sum]) {
        if (when !== lot || !fits(i, sum) || (drafts[i] && drafts[i].sum === round(sum))) return;
        drafts[i] = { sum: round(sum), time: Date.now() };
      },
      act(i, { do: what, sum, time }) {
        if (what !== 'bid' || !fits(i, sum)) return;
        offers[i] = { sum: round(sum), time: Number(time) || 0 };
        scene.seat(i, '✓', 'done');
        scene.sound.mark(true, 1);
        scene.changed();
        if (players.every((one) => !one.on || offers[one.i] || purse[one.i] < STEP) && scene.left > 1.2) scene.timer(1.2, open);
      },
      state: () => ({ lot, stage, purse, score, box: BOXES[Math.max(0, lot - 1)] }),
      own: (i) => ({ sum: offers[i] ? offers[i].sum : -1 }),
    };
  },

  pad(key) {
    let lot = 0;
    let wheel = null;
    let bid = null;
    let sent = -1;

    function build(purse) {
      key.root.innerHTML = `<div class="purse"><i>${COIN}</i><b></b></div>`;
      wheel = createWheel(key.root, {
        from: 0, to: purse / STEP, value: 0, show: (v) => format(v * STEP),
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
      key.root.querySelector('.purse b').textContent = plural('{n} монета|{n} монеты|{n} монет', purse);
      label();
    }

    function label() {
      const sum = wheel.value * STEP;
      bid.firstElementChild.textContent = sent === sum ? t('Ставка принята') : t('Поставить {n}', { n: format(sum) });
      bid.disabled = sent === sum;
    }

    return {
      show(mini, own) {
        if (!mini || !mini.lot) return;
        if (mini.lot !== lot && mini.stage === 'bid') {
          lot = mini.lot;
          sent = own.sum;
          key.wake();
          build(mini.purse[key.i]);
          key.buzz(30);
        }
        const inside = mini.box.map((sum) => (sum ? format(sum) : t('пусто'))).join(' · ');
        if (mini.stage === 'bid') {
          if (mini.purse[key.i] < STEP) key.rest(t('Монеты кончились'), t('Твой счёт: {n}', { n: format(mini.score[key.i]) }));
          else key.say(t('Сколько поставишь?'), t('Внутри: {list}', { list: inside }));
        } else if (wheel) key.rest(t('Смотри на телевизор'), t('Твой счёт: {n}', { n: format(mini.score[key.i]) }));
      },
    };
  },
};
