// Мини-игра «Сброс»: у всех одинаковые карты, только перемешаны. Кидать их в общие стопки можно
// всем сразу: подошёл цвет или число — карта ушла. Но стопка берёт по одной карте за раз: кто
// первым сообразил, того и карта. Кто первым остался без карт, тот и победил.

import { ranking, shuffle } from '../plan.js';
import { plural, t } from '../../lang.js';

const COLORS = ['red', 'blue', 'green', 'yellow'];
const NUMBERS = 7;
const TOTAL = 12; // карт у каждого, и одна из них — звезда: она подходит ко всему
const HAND = 5; // карт видно в телефоне
const LIMIT = 75; // секунд
const TAKT = 1150; // мс: раз в столько стопка берёт карту
const IDLE = 2600; // мс никто не кидал: значит, всем не подходит, кладём новую карту сами
const LATE = 1100; // мс: столько назад стопка ещё была другой — это не ошибка, а просто опоздание
const BLOCK = 1000; // мс нельзя кидать после ошибки
const WIDE = 2, TALL = 2.8; // карта в клетках стола
const HEAP = 5; // столько верхних карт видно в стопке

// Карта — число: десятки — цвет, единицы — что на ней написано. 0 — пусто.
const STAR = 99;
const pack = () => shuffle(COLORS.reduce((all, name, c) => all.concat(Array.from({ length: NUMBERS }, (_, k) => c * 10 + k + 1)), [])).slice(0, TOTAL - 1).concat(STAR);
export const fits = (card, top) => card === STAR || top === STAR || Math.floor(card / 10) === Math.floor(top / 10) || card % 10 === top % 10;

// У каждого цвета своя фигура: карты различит и тот, кто путает цвета.
const MARKS = [
  [(fill) => `<circle cx="50" cy="66" r="37" fill="${fill}"/>`, 87, 60],
  [(fill) => `<path d="M43 26 13 58q-7 8 0 16l30 32q7 7 14 0l30-32q7-8 0-16L57 26q-7-7-14 0z" fill="${fill}"/>`, 86, 56],
  [(fill) => `<rect x="16" y="32" width="68" height="68" rx="13" fill="${fill}"/>`, 87, 60],
  [(fill) => `<path d="M42 27 9 87q-7 15 9 16h64q16-1 9-16L58 27q-8-12-16 0z" fill="${fill}"/>`, 95, 52],
];
const ray = (i, r) => `${(50 + r * Math.sin((i * Math.PI) / 5)).toFixed(1)} ${(67 - r * Math.cos((i * Math.PI) / 5)).toFixed(1)}`;

/** Картинка карты. */
function art(card) {
  const plain = (face, inside) => `<svg viewBox="0 0 100 140" aria-hidden="true"><rect width="100" height="140" rx="15" fill="var(--${face}-side)"/><rect x="1" y="1" width="98" height="131.5" rx="14.2" fill="var(--${face})"/>${inside}</svg>`;
  if (card === STAR) {
    // Звезда из четырёх цветов: каждый луч и половинки между ними — свой.
    const wedge = (i) => `<path d="M50 67L${ray(i * 2 - 1, 17)}L${ray(i * 2, 40)}L${ray(i * 2 + 1, 17)}z" fill="var(--${['red', 'yellow', 'green', 'blue', 'pink'][i]})"/>`;
    return plain('die', [0, 1, 2, 3, 4].map(wedge).join(''));
  }
  const [mark, y, size] = MARKS[Math.floor(card / 10)], name = COLORS[Math.floor(card / 10)];
  return plain(name, `${mark(`var(--${name}-side)`)}<text x="50" y="${y}" text-anchor="middle" font-size="${size}" font-weight="700" fill="var(--flash)">${card % 10}</text>`);
}

export const dump = {
  id: 'dump',
  title: () => t('Сброс'),
  rule: () => t('Кидай карты в стопки без очереди: подойдёт тот же цвет или то же число, а звезда — всегда. Кто первым останется без карт?'),
  how: () => t('Смотри на стопки на телевизоре и нажимай на карту того же цвета или с тем же числом. Ошибёшься — карты замрут'),
  more: () => [
    t('Карт у каждого {n}, в руке видно пять. Никому не подходит — на стопки лягут новые.', { n: TOTAL }),
    t('Стопка берёт по одной карте за раз. Чья-то карта успела раньше — твоя вернётся в руку, это не ошибка.'),
  ],

  tv(scene) {
    const { players } = scene;
    const heaps = players.length > 4 ? 3 : 2;
    const W = heaps * 3.1, D = 3.5;
    const plane = scene.plane({ w: W, d: D, edge: 0, high: 0.3, rect: () => scene.field({ side: 16, top: 8, bottom: 25 }) });
    const spots = Array.from({ length: heaps }, (_, k) => ({ x: (W * (k + 0.5)) / heaps, z: D / 2 }));
    const table = plane.card(0, 0, W, D).firstElementChild;
    const px = (v) => Math.round(v * 100); // на плитке стола сто пикселей в клетке
    const beds = spots.map(({ x, z }) => {
      const place = scene.add('<i class="place"><i></i></i>', table);
      place.style.transform = `translate(${px(x - WIDE / 2)}px, ${px(z - TALL / 2)}px)`;
      return place;
    });
    // past — что лежало сверху раньше: [карта, до какого времени]; ready — когда стопка возьмёт следующую; next — какая уже ждёт.
    const piles = spots.map(() => ({ top: 0, since: 0, ready: 0, next: 0, past: [], cards: [] }));
    const bars = scene.aloft(() => `<span class="heap">${'<i></i>'.repeat(TOTAL)}</span>`).map((el) => el.firstElementChild);
    const same = pack(), hands = players.map(() => []), decks = players.map(() => shuffle(same)), plays = players.map(() => 0);
    const left = (i) => decks[i].length + hands[i].filter(Boolean).length;
    const own = (i) => ({ n: plays[i], hand: hands[i], left: left(i), said: said[i] });
    const said = players.map(() => []); // чем кончились последние броски: [номер, 'good' | 'late' | 'wrong']
    const blocked = players.map(() => 0), done = players.map(() => 0);
    let live = false;
    let last = 0; // когда в стопки в последний раз что-то легло
    players.forEach(({ i }) => (hands[i] = decks[i].splice(0, HAND)));

    const show = (i) => {
      const many = left(i);
      scene.seat(i, many ? many : '✓', done[i] ? 'done' : many <= 3 ? 'lead' : '');
      Array.from(bars[i].children).forEach((bar, k) => (bar.className = k < many ? '' : 'off'));
    };

    /** Карта летит из точки экрана from к стопке k. Стопка занята — карта подождёт над ней. */
    function lay(card, k, from) {
      const pile = piles[k], { x, z } = spots[k], wait = Math.max(0, pile.ready - Date.now());
      const el = scene.add(`<i class="flat">${art(card)}</i>`, table);
      const turn = scene.random(-8, 8), at = (dx, dz, a, s) => `translate(${dx.toFixed(0)}px, ${dz.toFixed(0)}px) rotate(${a.toFixed(1)}deg) scale(${s})`;
      const tx = px(x - WIDE / 2 + scene.random(-0.07, 0.07)), tz = px(z - TALL / 2 + scene.random(-0.06, 0.06));
      const spot = scene.view.spotAt(from.x, from.y), fx = px(spot.x + W / 2 - WIDE / 2), fz = px(spot.z + D / 2 - TALL / 2);
      const spin = turn + (fx < tx ? -1 : 1) * scene.random(70, 160), long = scene.calm ? 1 : Math.max(270, wait + 90);
      const hang = at(tx, tz - 46, turn, 1.14), share = Math.min(0.62, 200 / long);
      el.style.transform = at(tx, tz, turn, 1);
      el.animate([
        { transform: at(fx, fz, spin, 0.3) },
        wait > 200 ? { transform: hang, offset: share } : { transform: at(fx + (tx - fx) * 0.8, fz + (tz - fz) * 0.8, turn + (spin - turn) * 0.16, 0.86), offset: share },
        wait > 200 ? { transform: hang, offset: 1 - 90 / long } : { transform: at(tx, tz, turn, 1), offset: 0.98 },
        { transform: at(tx, tz, turn, 1) },
      ], { duration: long, easing: 'ease-out' });
      pile.cards.push(el);
      if (wait <= 200) land(card, k);
      else {
        pile.next = card;
        scene.after(wait, () => land(card, k));
      }
    }

    /** Карта легла: теперь она сверху, и стопка ненадолго занята. */
    function land(card, k) {
      const pile = piles[k], now = Date.now();
      if (pile.top) pile.past.push([pile.top, now]);
      pile.past = pile.past.filter(([, until]) => now - until < 3000);
      pile.top = card;
      pile.next = 0;
      pile.since = last = now;
      pile.ready = now + TAKT;
      while (pile.cards.length > HEAP) pile.cards.shift().remove();
      beds[k].firstElementChild.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], TAKT);
      scene.sound.card(scene.pan(plane.spot(spots[k].x, spots[k].z).x), card === STAR);
    }

    /** Новая карта сверху от самого стола: в начале или когда никому не подходит. */
    function deal(k) {
      let card;
      do card = scene.int(0, COLORS.length - 1) * 10 + scene.int(1, NUMBERS);
      while (piles.some(({ top, next }) => (top && fits(card, top)) || (next && fits(card, next))));
      lay(card, k, { x: innerWidth / 2, y: -20 * scene.u });
    }

    const oldest = (list) => list.sort((a, b) => piles[a].since - piles[b].since)[0];

    function watch() {
      if (!live) return;
      if (Date.now() - last > IDLE && !piles.some(({ next }) => next)) deal(oldest(piles.map((one, k) => k)));
      scene.after(250, watch);
    }

    function stop() {
      if (!live) return;
      live = false;
      scene.changed();
      // Кто избавился от всех карт, тот выше остальных, а раньше — ещё выше.
      const score = players.map(({ i }) => (done[i] ? 1e15 - done[i] : -left(i)));
      const places = ranking(score, score.some((mine) => mine > -TOTAL));
      places.forEach((place, i) => scene.seat(i, undefined, place === 1 ? 'lead' : ''));
      scene.after(1700, () => scene.finish(places));
    }

    return {
      start() {
        live = true;
        players.forEach(({ i }) => show(i));
        piles.forEach((one, k) => scene.after(140 * k, () => deal(k)));
        scene.timer(LIMIT, stop);
        scene.changed();
        scene.after(1500, watch);
      },
      act(i, { do: what, slot, card, id, time }) {
        if (what !== 'drop' || !live || done[i] || !card || hands[i][slot] !== card || Date.now() < blocked[i]) return;
        const reply = (how) => {
          plays[i]++;
          said[i] = said[i].concat([[id, how]]).slice(-4);
          scene.tell(i, own(i)); // это быстрее, но доходит не всегда
          scene.changed();
        };
        const k = oldest(piles.map((one, at) => at).filter((at) => piles[at].top && !piles[at].next && fits(card, piles[at].top)));
        if (k === undefined) {
          // Пока карта летела, стопку могли перебить, а та, что ждёт над стопкой, ещё не легла: за это не наказываем.
          const since = Math.min(Date.now(), Number(time) || 0) - LATE;
          const late = piles.some(({ top, next, past }) => (next && (fits(card, top) || fits(card, next))) || past.some(([one, until]) => until > since && fits(card, one)));
          reply(late ? 'late' : 'wrong');
          if (late) return;
          blocked[i] = Date.now() + BLOCK - 200;
          scene.seat(i, undefined, 'out');
          scene.after(BLOCK, () => live && show(i));
          return;
        }
        hands[i][slot] = decks[i].shift() || 0;
        lay(card, k, scene.center(bars[i].getBoundingClientRect()));
        reply('good');
        if (!left(i)) {
          done[i] = Number(time) || Date.now();
          const { x, y } = scene.center(bars[i].getBoundingClientRect());
          scene.fx.pop(x, y, { count: 44 });
          scene.sound.gain(700, 0);
          // Чуть подождём: вдруг кто-то успел раньше, а весть ещё в пути.
          scene.after(450, stop);
        } else if (left(i) <= 3) scene.sound.rise(1 - left(i) / 4, 0.1);
        show(i);
      },
      state: () => ({ live }),
      own,
    };
  },

  pad(key) {
    key.root.innerHTML = `<div class="hand">${'<button class="slot"></button>'.repeat(HAND)}</div>`;
    const [box] = key.root.children, slots = Array.from(box.children);
    const thrown = slots.map(() => 0); // номер броска: карту из этого места кинули, а телевизор ещё не ответил
    const base = Math.round(key.now()) % 1e8; // страницу могли открыть заново: номера не должны повториться
    let throws = 0;
    let hand = [];
    let left = TOTAL;
    let live = true; // ещё никто не сбросил всё
    let seen = -1; // сколько наших бросков телевизор уже разобрал
    let frozen = 0;
    let words = 0; // до какого времени висит важная надпись

    const hint = () => t('Подойдёт тот же цвет или то же число');
    function say() {
      const many = left ? plural('Осталась {n} карта|Осталось {n} карты|Осталось {n} карт', left) : t('Карт больше нет!');
      if (!live) key.rest(t('Смотри на телевизор'), many);
      else if (Date.now() >= Math.max(frozen, words)) key.say(many, left ? hint() : '');
    }

    function put(slot, card) {
      if (hand[slot] === card) return;
      hand[slot] = card;
      slots[slot].innerHTML = card ? art(card) : '';
      slots[slot].disabled = !card;
      if (card && !key.calm) slots[slot].animate([{ transform: 'scale(0.5)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: 150, easing: 'ease-out' });
    }

    /** Карта вернулась в руку или на её место пришла новая. */
    function back(slot) {
      thrown[slot] = 0;
      slots[slot].classList.remove('gone');
    }

    function drop(slot) {
      const card = hand[slot];
      if (!live || !card || thrown[slot] || Date.now() < frozen) return;
      const id = (thrown[slot] = base + ++throws);
      slots[slot].classList.add('gone');
      key.act({ do: 'drop', slot, card, id });
      setTimeout(() => thrown[slot] === id && back(slot), 3000); // ответ потерялся
    }

    /** Что стало с картой, которую кинули из места slot. */
    function answer(slot, how) {
      back(slot);
      if (how === 'good') {
        key.sound.mark(true, Math.min(7, 1 + Math.floor((TOTAL - left) / 5)));
        key.buzz(left ? 20 : [40, 60, 40, 60, 160]);
        return;
      }
      if (!key.calm) slots[slot].animate([0, -9, 9, -6, 0].map((x) => ({ transform: `translateX(${x}px)` })), 260);
      if (how === 'late') {
        words = Date.now() + 900;
        key.buzz(30);
        key.say(t('Кто-то успел раньше'), hint());
        setTimeout(say, 920);
        return;
      }
      frozen = Date.now() + BLOCK;
      box.classList.add('frozen');
      key.buzz([60, 40, 60]);
      key.sound.wrong();
      key.say(t('Не подходит!'), t('Подожди немного'));
      setTimeout(() => {
        box.classList.remove('frozen');
        say();
      }, BLOCK);
    }

    slots.forEach((button, slot) => {
      button.addEventListener('pointerdown', (event) => !event.button && drop(slot));
      button.addEventListener('click', (event) => event.detail === 0 && drop(slot));
    });

    /** Наши карты, как их видит телевизор. Одно и то же приходит дважды: по прямому проводу и вместе со всем столом. */
    function take(own) {
      if (!own || !own.hand || own.n < seen) return;
      seen = own.n;
      left = own.left;
      own.said.forEach(([id, how]) => {
        const slot = thrown.indexOf(id);
        if (slot >= 0) answer(slot, how);
      });
      own.hand.forEach((card, slot) => !thrown[slot] && put(slot, card));
      say();
    }

    return {
      show(mini, own) {
        live = Boolean(mini && mini.live);
        take(own);
      },
      tell: take,
    };
  },
};
