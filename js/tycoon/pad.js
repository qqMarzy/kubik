// «Магнат» на телефоне-джойстике. В свой ход здесь кубики, покупки и долги, на торгах — большая кнопка со ставкой,
// а всё остальное время — город списком: строить, закладывать и меняться можно, пока ходят другие.

import { createHandful } from '../dice/handful.js';
import { fillKey, fillNote } from '../farkle/words.js';
import { fx } from '../fx.js';
import { format, t, translate } from '../lang.js';
import { HUES } from '../marathon/hues.js';
import { center, pop, squeeze } from '../motion.js';
import { createFist } from '../party/fist.js';
import { shake } from '../party/shake.js';
import { sound } from '../sound/sound.js';
import { CELLS } from './city.js';
import { LOCK, createDesk, dealCard } from './desk.js';
import { FEE, raiseOf, rankOf, ranks, reserve, worth } from './game.js';
import { newsOf } from './news.js';
import { sign } from './signs.js';
import { coins, feeOf, priceOf, ticket } from './ticket.js';
import { PLACE_NAMES } from './words.js';

const PATIENCE = 2500; // столько ждём, что телевизор ответит на нажатие, потом показываем, как у него
const SALUTE = 160; // мс между залпами победителя
const GRACE = 400; // мс после смены экрана кнопки молчат: палец мог целиться ещё в прошлые
const PAIR = [0, 1];
const AHEAD = 12; // клеток впереди: дальше два кубика не занесут

const random = (a, b) => a + Math.random() * (b - a);

/**
 * root — место на экране; act(нажатие) — отправить телевизору; cheers — ряд кнопок с реакциями;
 * headline(текст) — строка наверху экрана.
 */
export function createTycoonPad({ view, calm, root, act, cheers, headline }) {
  root.innerHTML = `
    <div class="words"><h2></h2><p></p></div>
    <div class="whereabouts"><i class="emblem"></i><p><span></span><b></b></p><ol></ol></div>
    <div class="yard"></div>
    <div class="deed"></div>
    <div class="fling"><button class="call" data-t-label aria-label="Бросить кубики"></button></div>
    <div class="pouch"><div class="magnate tile me"><b class="name"></b><span class="cash"></span><i class="things"></i></div><button class="key recent"><b></b></button></div>
    <footer class="panel">
      <p class="tally"></p>
      <div class="actions">
        <button class="key white"><b></b><span></span></button>
        <button class="key citron"><b></b><span></span></button>
        <button class="key"><b></b><span></span></button>
      </div>
    </footer>`;
  translate(root);
  const [words, here, yard, deed, fling, pouch, panel] = root.children;
  const [title, note] = words.children, [call] = fling.children, [tally, actions] = panel.children;
  const [firstKey, moreKey, extraKey] = actions.children;
  const [mark, spot, ahead] = here.children, [mine, recent] = pouch.children;
  const hand = createHandful(view, 2, { calm });
  const desk = createDesk({
    root: yard,
    send: (what) => act(what),
    onDeal(on) {
      root.classList.toggle('dealing', on);
      topline();
    },
  });

  let now = null; // последнее от телевизора: { play, me, host, people }
  let scene = ''; // 'wait', 'hand', 'air', 'offer', 'lot', 'debt', 'deal' или 'over'
  let town = false; // в свой ход вместо кубиков открыт город
  let recall = false; // открыто «Что было»
  let sent = null; // нажатие, на которое ещё нет ответа: { step, time }
  let since = 0; // когда сменился экран
  let replied = []; // предложения, на которые уже ответили: телевизор мог ещё не узнать
  let landing = false; // кубики ещё летят в руку
  let flight = 0;
  let aim = null;
  let purse = -1; // сколько монет было на своей плитке
  let drawn = '';
  let volley = 0;
  let shots = 0;

  const me = () => now.play.ids.indexOf(now.me.id);
  const leads = () => now.host === now.me.id;

  /** Строка наверху: какой круг. Обмен закрывает весь экран, поэтому о своём ходе напомнит она. */
  function topline() {
    if (!now) return;
    const { lap, laps } = now.play.game;
    if (scene === 'hand' && desk.trading) headline(t('Твой ход!'));
    else headline(laps ? t('Круг {n} из {all}', { n: Math.min(lap, laps), all: laps }) : t('Круг {n}', { n: lap }));
  }

  function say(big, small = '') {
    if (title.textContent !== big) {
      title.textContent = big;
      squeeze(title);
    }
    note.textContent = small;
  }

  /** Отправить нажатие, которое годится только для этого положения на столе. */
  function answer(what) {
    if (sent) return;
    sent = { step: now.play.step, time: Date.now() };
    act(Object.assign({ at: now.play.step }, what));
    show();
  }

  // ---------- Что показать ----------

  /** Предложение, на которое ждут ответа от нас. */
  const offered = () => now.play.game.deals.find(({ id, to }) => to === me() && !replied.includes(id));

  function sceneOf({ phase, busy, fly, game }) {
    const i = me(), turn = game.turn === i;
    if (phase === 'over') return busy ? 'wait' : 'over';
    if (game.players[i].out) return 'wait';
    if (phase === 'lot') return 'lot';
    if (phase === 'debt' && game.debt && game.debt.from === i && !busy) return 'debt';
    if (phase === 'offer' && turn && !busy) return 'offer';
    if (offered()) return 'deal';
    if (phase === 'ready' && turn && !busy) return 'hand';
    return turn && fly ? 'air' : 'wait';
  }

  function render(next) {
    now = next;
    const { play } = now, i = me();
    if (i < 0) return;
    const { game } = play;
    showMine(game, i);
    desk.render(game, i);
    // Телевизор ещё не ответил на наше нажатие: здесь уже новее, чем у него.
    if (sent && play.step === sent.step && Date.now() - sent.time < PATIENCE) return;
    sent = null;
    const following = sceneOf(play);
    if (following !== scene) enter(following);
    show();
    topline();
  }

  /** Где стоит своя фигурка и что впереди: до чего можно дойти за один бросок. Пока она идёт, о новом месте молчим. */
  function showHere({ game, busy }, i) {
    const { own, level, pawned, pool, lap, players } = game, { at } = players[i], key = JSON.stringify([at, own, level, pawned, pool, lap, t('Ты здесь')]);
    if (here.dataset.key === key || (busy && here.dataset.key)) return;
    here.dataset.key = key;
    mark.innerHTML = sign(CELLS[at].id);
    spot.children[0].textContent = t('Ты здесь');
    spot.children[1].textContent = PLACE_NAMES[CELLS[at].id]();
    squeeze(spot.children[1]);
    ahead.innerHTML = Array.from({ length: AHEAD }, (_, k) => {
      const cell = (at + k + 1) % CELLS.length, { id, price } = CELLS[cell], owner = own[cell], owned = owner >= 0;
      const text = owner === i ? t('Твоё') : pawned[cell] ? LOCK : priceOf(cell, { owned, pool, rent: owned ? feeOf(game, cell) : 0 });
      return `<li class="stall${owned ? ` hue-${HUES[owner]}` : price ? '' : ' odd'}" aria-label="${k + 1}: ${PLACE_NAMES[id]()}"><small>${k + 1}</small><i class="emblem">${sign(id)}</i><b>${text}</b></li>`;
    }).join('');
  }

  /** «Что было»: пять последних событий, сверху самое новое. */
  function showPast({ past, game }) {
    const list = past.slice().reverse().map((one) => Object.assign(newsOf(one, (k) => (game.players[k] || {}).name), { hue: HUES[one.i] }));
    fill(`past${JSON.stringify(past)}`, () => (list.length ? `<ol class="events">${list.map(({ picture, hue }) => `<li class="hue-${hue}"><i class="emblem">${picture}</i><p><b></b><span></span></p></li>`).join('')}</ol>` : `<p class="remark">${t('Пока ничего не случилось')}</p>`), 'past');
    deed.querySelectorAll('.events p').forEach((row, k) => {
      row.children[0].textContent = list[k].title;
      row.children[1].textContent = list[k].text;
    });
  }

  /** Своя плитка: имя, монеты, ключи от лифта. Монет стало больше или меньше — телефон вздрогнет. */
  function showMine({ players }, i) {
    const { name, cash, keys, stuck, out } = players[i], [label, sum, things] = mine.children;
    mine.className = `magnate tile me hue-${HUES[i]}`;
    if (label.textContent !== name) label.textContent = name;
    const text = out ? t('банкрот') : coins(cash);
    if (sum.dataset.html !== text) {
      sum.innerHTML = sum.dataset.html = text;
      squeeze(label); // рядом ещё «Что было», и длинному имени может не хватить места
    }
    const has = `${sign('key').repeat(Math.min(keys, 2))}${stuck ? sign('lift') : ''}`;
    if (things.dataset.html !== has) things.innerHTML = things.dataset.html = has;
    if (purse >= 0 && purse !== cash && !out) {
      const more = cash - purse, el = document.createElement('b');
      el.className = `drift ${more > 0 ? 'good' : 'bad'}`;
      el.textContent = more > 0 ? `+${format(more)}` : `−${format(-more)}`;
      mine.append(el);
      setTimeout(() => el.remove(), 1300);
      pop(sum, 260);
      if (more > 0) sound.coin();
      if (navigator.vibrate && Math.abs(more) >= 50) navigator.vibrate(more > 0 ? 30 : [60, 50, 90]);
    }
    purse = cash;
  }

  function enter(next) {
    const before = scene, my = ++flight;
    scene = next;
    since = performance.now();
    if (next === 'debt' || next === 'over') desk.close();
    if (next === 'over') replied = []; // в новой партии номера пойдут сначала
    town = next === 'hand' && desk.trading; // ход пришёл, пока составляли обмен: пусть закончит
    recall = false;
    drawn = '';
    landing = false;
    fist.open();
    root.classList.remove('won');
    root.dataset.scene = next;
    if (next === 'hand') {
      landing = true;
      if (!town) root.dataset.view = 'dice'; // чтобы камера знала, где место для кубиков
      layout();
      hand.show(true);
      if (navigator.vibrate) navigator.vibrate(60);
      sound.next();
      pop(title);
      PAIR.forEach((k) => hand.put(k, { x: random(-1, 1), z: beyond(), value: 1 + Math.floor(random(0, 6)), angle: random(-60, 60) }));
      Promise.all(PAIR.map((k) => hand.fly(k, Object.assign({ angle: random(-9, 9) }, spots()[k]), { time: 0.5, height: 1.6, twirl: 1, delay: k * 0.07 }))).then(() => {
        if (my !== flight) return;
        landing = false;
        show();
      });
      return;
    }
    if (!(before === 'hand' && next === 'air')) {
      hand.show(false);
      view.draw({ dice: [] });
    }
    if (['offer', 'debt', 'deal'].includes(next)) {
      if (navigator.vibrate) navigator.vibrate(next === 'debt' ? [90, 60, 90] : 40);
      sound.card();
      pop(title);
    } else if (next === 'lot') {
      sound.alarm();
      if (navigator.vibrate) navigator.vibrate([40, 50, 40]);
    } else if (next === 'over') celebrate();
  }

  /** Весь экран заново: надписи, кнопки и то, что посередине. */
  function show() {
    if (!now || !scene) return;
    const { play } = now, { game } = play, i = me(), man = game.players[i], { players } = game, ready = !sent && !landing;
    const city = !recall && (scene === 'wait' || scene === 'debt' || ((scene === 'hand' || scene === 'offer' || scene === 'lot') && town));
    const placed = !man.out && ['wait', 'hand', 'air'].includes(scene);
    here.hidden = !placed;
    recent.hidden = scene !== 'wait' && scene !== 'hand';
    if (root.classList.contains('aside') !== (city && placed)) {
      root.classList.toggle('aside', city && placed);
      [title, spot.children[1]].forEach(squeeze);
    }
    root.dataset.view = city ? 'city' : recall || ['offer', 'lot', 'deal', 'over'].includes(scene) ? 'deed' : 'dice';
    [firstKey, moreKey, extraKey].forEach((key) => fillKey(key, ''));
    fillNote(tally, []);
    call.hidden = !ready || scene !== 'hand' || town || recall;
    if (scene === 'hand') document.body.classList.toggle('covered', town || recall);
    else document.body.classList.remove('covered');
    const chat = scene === 'wait' || (scene === 'over' && !root.classList.contains('won'));
    if (chat && cheers.parentNode !== panel) panel.insertBefore(cheers, actions);
    cheers.hidden = !chat;

    if (scene === 'hand') {
      if (man.stuck) {
        if (!fist.held) say(t('Лифт застрял!'), t('Двери откроет дубль, ключ или мастер'));
        fillKey(extraKey, man.keys ? t('Свой ключ') : t('Мастер'), man.keys ? '' : `−${FEE}`, ready && (man.keys > 0 || man.cash >= FEE));
      } else if (!fist.held) say(t('Твой ход!'), town || recall ? '' : shake.on ? t('Встряхни телефон или смахни кубики') : t('Смахни кубики вверх'));
      fillKey(firstKey, t('Бросить'), '', ready);
      fillKey(moreKey, town ? t('К кубикам') : t('Дела'));
    } else if (scene === 'offer') {
      const cell = man.at, { price } = CELLS[cell], poor = man.cash < price;
      say(t('Свободно! Берёшь?'), poor ? t('Не хватает {n}: заложи что-нибудь', { n: format(price - man.cash) }) : '');
      fill(`offer${cell}`, () => ticket(game, cell));
      fillKey(firstKey, t('Купить'), `−${format(price)}`, ready && !poor);
      fillKey(moreKey, t('На торги'), '', ready);
      fillKey(extraKey, town ? t('Назад') : t('Дела'));
    } else if (scene === 'lot' && game.lot) showLot(game, i);
    else if (scene === 'debt') {
      const { sum } = game.debt, lack = sum - man.cash, able = man.cash + reserve(game, i) >= sum;
      say(lack > 0 ? t('Не хватает {n}', { n: format(lack) }) : t('Хватает!'), able ? t('Продай дома, заложи места или договорись об обмене') : t('Продавать больше нечего'));
      if (lack <= 0) fillKey(firstKey, t('Заплатить'), `−${format(sum)}`, ready);
      else if (able) fillKey(firstKey, t('Собрать'), `−${format(sum)}`, ready);
      if (lack > 0) fillKey(able ? moreKey : firstKey, t('Сдаться'), '', ready);
    } else if (scene === 'deal') {
      const deal = offered();
      if (!deal) return;
      say(t('Предлагает {name}', { name: players[deal.from].name }), deal.sum < 0 && man.cash < -deal.sum ? t('Не хватает монет') : '');
      fill(`deal${deal.id}`, () => dealCard(deal, i));
      fillKey(moreKey, t('Нет'), '', ready);
      fillKey(firstKey, t('Согласиться'), '', ready && (deal.sum >= 0 || man.cash >= -deal.sum));
    } else if (scene === 'over') showOver(game, i);
    else showWait(play, i);
    if (scene === 'air') say(t('Смотри на телевизор'));
    showHere(play, i);
    recent.children[0].textContent = recall ? t('Закрыть') : t('Что было');
    recent.setAttribute('aria-pressed', recall);
    if (recall) showPast(play);
    layout();
  }

  /** Середина экрана: рисуем заново, только если там другое. */
  function fill(key, html, look = scene) {
    if (drawn === key + t('Дела')) return;
    drawn = key + t('Дела');
    deed.innerHTML = html();
    deed.className = `deed is-${look}`;
    deed.querySelectorAll('.about b').forEach(squeeze);
  }

  function showWait({ busy, hold, game, phase }, i) {
    const { turn, players, deals, debt } = game, man = players[i], sentDeal = deals.find(({ from }) => from === i);
    const who = phase === 'debt' && debt ? debt.from : turn, { name } = players[who]; // ждём того, чей ход, а с долгом — должника
    const lost = now.people.every(({ id, on }) => id !== now.play.ids[who] || !on);
    if (man.out) say(t('Банкрот'), t('Досматривай на телевизоре и кидай помидоры'));
    else if (who === i) say(t('Твой ход!'), t('Смотри на телевизор'));
    else say(who === turn ? t('Ходит {name}', { name }) : name, lost ? t('Не в сети, ждём') : hold ? t('Трясёт кубики…') : phase === 'ready' && !busy ? t('Берёт кубики') : phase === 'offer' ? t('Думает, покупать ли') : phase === 'debt' ? t('Ищет, чем заплатить') : t('Смотри на телевизор'));
    if (sentDeal) fillNote(tally, [t('Ждём ответа: {name}', { name: players[sentDeal.to].name })]);
    if (lost && leads() && !busy && ['ready', 'offer', 'debt'].includes(phase)) fillKey(firstKey, t('Передать ход дальше'));
  }

  function showLot(game, i) {
    const { cell, price, who } = game.lot, next = raiseOf(price), man = game.players[i], lead = who === i;
    say(PLACE_NAMES[CELLS[cell].id](), t('Цена в банке: {n}', { n: format(CELLS[cell].price) }));
    fill(`lot${cell}`, () => `${ticket(game, cell)}<p class="bidder"><b></b></p><button class="key hue hue-${HUES[i]} gavel"><b></b><span></span></button>`);
    const line = deed.children[1], key = deed.children[2];
    line.className = `bidder${who >= 0 ? ` hue-${HUES[who]}` : ''}`;
    line.children[0].textContent = who >= 0 ? `${lead ? t('Впереди ты') : game.players[who].name}: ${format(price)}` : t('Кто больше?');
    key.dataset.sum = next;
    key.children[0].textContent = lead ? t('Твоя ставка!') : man.cash < next ? t('Не хватает монет') : format(next);
    key.children[1].textContent = lead || man.cash < next ? '' : who >= 0 ? t('Нажми, чтобы перебить') : t('Первая ставка');
    key.disabled = lead || man.cash < next;
    fillKey(moreKey, town ? t('К торгам') : t('Дела'));
  }

  function showOver(game, i) {
    const place = rankOf(game, i), best = ranks(game)[0], man = game.players[i];
    const row = (value, text) => `<div><b>${value}</b><span>${text}</span></div>`;
    say(place === 1 ? t('Победа!') : t('{n}-е место', { n: place }), place === 1 ? t('Касайся экрана: на телевизоре салют') : t('Первое место: {name}', { name: game.players[best].name }));
    fill(`over${game.lap}`, () => `<p class="wealth">${man.out ? t('банкрот') : coins(worth(game, i))}</p><div class="recall">${row(format(man.got), t('собрано платы'))}${row(format(man.best), t('самая большая плата'))}${row(format(man.built), t('построено домов'))}</div>`);
    if (leads()) {
      fillKey(firstKey, t('Ещё раз'));
      fillKey(moreKey, t('Сменить игроков'));
    } else {
      const leader = now.people.find((one) => one.id === now.host);
      if (leader) fillNote(tally, [t('Дальше решает {name}', { name: leader.name })]);
    }
  }

  function celebrate() {
    const won = rankOf(now.play.game, me()) === 1;
    root.classList.toggle('won', won);
    pop(title, 420);
    if (!won) return;
    fx.rain(3.5, 40);
    if (navigator.vibrate) navigator.vibrate([60, 60, 60, 60, 200]);
  }

  // ---------- Кубики ----------

  function layout() {
    const rect = fling.getBoundingClientRect();
    if (!rect.height || !rect.width) return;
    const unit = Math.min(rect.height / 2.7, rect.width / 4.2, 92), { x, y } = center(rect);
    if (aim && Math.abs(aim.x - x) + Math.abs(aim.y - y) + Math.abs(aim.unit - unit) < 1) return;
    aim = { x, y, unit, far: 11 };
    view.aim(aim);
    root.style.setProperty('--die-width', `${unit}px`);
    if (scene === 'hand' && !landing) PAIR.forEach((k) => hand.put(k, Object.assign({ q: hand.turn(k) }, spots()[k])));
  }

  /** Где кубики лежат, пока их не взяли. */
  const spots = () => [{ x: -0.68, z: 0.1, size: 1 }, { x: 0.68, z: -0.1, size: 1 }];
  /** За верхним краем экрана — там, где телевизор. */
  const beyond = () => view.spotAt(aim ? aim.x : 0, -140).z;

  function roll() {
    if (sent || landing || scene !== 'hand' || town || recall) return;
    fist.open();
    flight++;
    scene = 'air';
    root.dataset.scene = 'air';
    answer({ do: 'roll' });
    sound.whoosh(0.12);
    PAIR.forEach((k) => hand.fly(k, { x: random(-0.6, 0.6), z: beyond() - 2, size: 1.2 }, { time: 0.36, height: 1.4, twirl: 1, delay: k * 0.04 }));
  }

  const fist = createFist({
    view, hand, call, act, say,
    low: () => mine.getBoundingClientRect().top - 4,
    words: { fly: () => t('Отпустишь — полетят'), stay: () => t('Отпустишь — останутся'), stop: () => t('Остановишься — полетят') },
    may: () => !sent && !landing && scene === 'hand' && !town && !recall,
    take: () => ({ dice: PAIR, spots: spots() }),
    roll,
    back() {
      PAIR.forEach((k) => hand.fly(k, spots()[k], { time: 0.3, height: 0.3 }));
      show();
    },
  });

  // ---------- Кнопки ----------

  /** Открыть город вместо кубиков, карточки или торгов — и обратно. */
  function swap() {
    recall = false;
    town = !town;
    if (!town) desk.close();
    drawn = '';
    show();
  }

  /** Открыть «Что было» и закрыть. */
  function look() {
    recall = !recall;
    drawn = '';
    show();
  }

  const early = () => performance.now() - since < GRACE;

  /** Ответить на предложение. Партия от этого дальше не идёт, поэтому телевизора не ждём. */
  function reply(what) {
    const { id } = offered();
    replied.push(id);
    act({ do: what, deal: id });
    render(now);
  }

  recent.addEventListener('click', () => !early() && look());
  firstKey.addEventListener('click', () => {
    const { play } = now;
    if (early()) return;
    if (scene === 'hand') {
      if (recall) look();
      if (town) swap();
      roll();
    } else if (scene === 'offer') answer({ do: 'buy' });
    else if (scene === 'debt') {
      const { debt, players } = play.game, able = players[me()].cash + reserve(play.game, me()) >= debt.sum;
      answer(able ? { do: 'settle', auto: 1 } : { do: 'quit' });
    } else if (scene === 'deal') reply('accept');
    else if (scene === 'over') act({ do: 'again' });
    else if (scene === 'wait') answer({ do: 'pass' });
  });
  moreKey.addEventListener('click', () => {
    if (early()) return;
    if (scene === 'hand' || scene === 'lot') swap();
    else if (scene === 'offer') answer({ do: 'decline' });
    else if (scene === 'debt') {
      // Обратного пути нет, поэтому переспрашиваем.
      if (moreKey.dataset.sure) answer({ do: 'quit' });
      else {
        moreKey.dataset.sure = 1;
        moreKey.children[0].textContent = t('Точно сдаться?');
        setTimeout(() => delete moreKey.dataset.sure, 3000);
      }
    } else if (scene === 'deal') reply('refuse');
    else if (scene === 'over') act({ do: 'lobby' });
  });
  extraKey.addEventListener('click', () => {
    if (early()) return;
    if (scene === 'offer') swap();
    else if (scene === 'hand') answer({ do: 'unlock', key: now.play.game.players[me()].keys > 0 ? 1 : 0 });
  });
  deed.addEventListener('pointerdown', (event) => {
    const key = event.target.closest('.gavel');
    if (key && !key.disabled && !early()) {
      act({ do: 'bid', sum: Number(key.dataset.sum) });
      if (navigator.vibrate) navigator.vibrate(15);
      sound.key();
      return;
    }
    if (scene !== 'over' || !root.classList.contains('won') || Date.now() - volley < SALUTE) return;
    const { clientX: x, clientY: y } = event;
    volley = Date.now();
    fx.pop(x, y, { count: 18, power: 0.5, life: 1.2 });
    sound.mark(true, 1 + (shots++ % 8));
    act({ do: 'fire', x: x / innerWidth, y: y / innerHeight, light: 1 });
  });

  return {
    render,
    start() {
      shake.listen(fist.motion);
    },
    relabel() {
      translate(root);
      drawn = '';
      if (!now) return;
      desk.relabel();
      render(now);
    },
    layout() {
      aim = null;
      if (now) show();
      else layout();
    },
    stop() {
      shake.listen(null);
      flight++;
      fist.open();
      desk.close();
      hand.show(false);
      document.body.classList.remove('covered');
      now = sent = null;
      replied = [];
      scene = drawn = '';
      recall = false;
      delete here.dataset.key;
      purse = -1;
      fx.clear();
    },
  };
}
