// Город списком: все районы на одном экране телефона. Здесь строят дома, закладывают места и составляют обмен.
// Одинаковый на джойстике и на общем телефоне.

import { CELLS, SETS, setOf } from './city.js';
import { barrier, canPawn, canRaze, fair, ransom, whole } from './game.js';
import { sign } from './signs.js';
import { HOTEL, HOUSE, coins, feeOf, homes, ticket } from './ticket.js';
import { DISTRICT_NAMES, PLACE_NAMES } from './words.js';
import { format, t } from '../lang.js';
import { HUES } from '../marathon/hues.js';
import { squeeze } from '../motion.js';
import { sound } from '../sound/sound.js';

const NAMES = DISTRICT_NAMES.concat([() => t('Транспорт'), () => t('Станции')]);
const STEP = 10, JUMP = 100; // на сколько меняют доплату

/** Почему здесь нельзя строить: подсказка под карточкой места. */
const WHY = {
  set: () => t('Чтобы строить, собери весь район'),
  pawn: () => t('Сначала выкупи всё, что заложено в районе'),
  even: () => t('Сначала дома у соседей: в районе строят поровну'),
  top: () => t('Выше некуда: это отель'),
  cash: () => t('Не хватает монет'),
};

export const LOCK = '<svg class="lock" viewBox="0 0 20 20" aria-hidden="true"><path d="M5.5 9V6.5a4.5 4.5 0 0 1 9 0V9" fill="none" stroke="currentColor" stroke-width="2.6"/><rect x="3" y="8.5" width="14" height="10" rx="2.2" fill="currentColor"/></svg>';

/** Места картинками в ряд: для предложения обмена. */
const pictures = (cells) => cells.map((cell) => `<i class="emblem">${sign(CELLS[cell].id)}</i>`).join('');

/** Предложение обмена глазами игрока me: что он отдаст и что получит. */
export function dealCard(deal, me) {
  const mine = deal.from === me, give = mine ? deal.give : deal.take, take = mine ? deal.take : deal.give, plus = mine ? -deal.sum : deal.sum;
  const side = (title, cells, sum) => `<div><h3>${title}</h3><p class="goods">${pictures(cells)}${sum > 0 ? `<em>${coins(sum)}</em>` : ''}${cells.length || sum > 0 ? '' : '—'}</p><small>${cells.map((cell) => PLACE_NAMES[CELLS[cell].id]()).join(', ')}</small></div>`;
  return `<div class="swap">${side(t('Отдаёшь'), give, -plus)}${side(t('Получаешь'), take, plus)}</div>`;
}

/** root — место на экране; send(что сделать) — build, raze, pawn, redeem или propose; onDeal(составляем ли обмен). */
export function createDesk({ root, send, onDeal = () => {} }) {
  root.classList.add('desk');
  root.innerHTML = '<div class="town"></div><div class="slip away"></div>';
  const [town, slip] = root.children;

  let game = null;
  let me = 0;
  let picked = -1; // место, чья карточка открыта
  let deal = null; // составляем обмен: { to, give, take, sum }
  let drawn = '';

  const others = () => game.players.map((one, i) => i).filter((i) => i !== me && !game.players[i].out);
  /** Есть ли в районе дома: пока стоят, его места не меняют и не закладывают. */
  const settled = (cell) => setOf(cell).some((one) => game.level[one]);

  // ---------- Районы ----------

  function spot(cell) {
    const owner = game.own[cell], owned = owner >= 0, { kind, id, price } = CELLS[cell], chosen = deal && (deal.give.includes(cell) || deal.take.includes(cell));
    const idle = deal && ((owner !== me && owner !== deal.to) || settled(cell));
    const text = !owned ? format(price) : game.pawned[cell] ? LOCK : `${kind === 'works' ? '×' : '−'}${format(feeOf(game, cell))}`;
    return `<button class="stall${owned ? ` hue-${HUES[owner]}` : ''}${game.pawned[cell] ? ' pawned' : ''}" data-cell="${cell}" aria-label="${PLACE_NAMES[id]()}" aria-pressed="${deal ? Boolean(chosen) : picked === cell}"${idle ? ' disabled' : ''}>
      <i class="emblem">${sign(id)}</i><b>${text}</b>${game.level[cell] ? `<em>${homes(game.level[cell])}</em>` : ''}</button>`;
  }

  function drawTown() {
    town.innerHTML = SETS.map((set, d) => {
      const all = whole(game, set[0]), owner = game.own[set[0]];
      return `<section class="ward of-${set.length}${all ? ` united hue-${HUES[owner]}` : ''}"><h4>${NAMES[d]()}</h4><div>${set.map(spot).join('')}</div></section>`;
    }).join('');
  }

  // ---------- Карточка места и обмен ----------

  /** Кнопка действия: big — что сделать, small — мелко под ним, off — сейчас нельзя. */
  const key = (what, big, small, off = false, color = '') => `<button class="key ${color}" data-do="${what}"${off ? ' disabled' : ''}><b>${big}</b><span>${small}</span></button>`;

  function drawPlace() {
    const cell = picked, owner = game.own[cell], { price, floor } = CELLS[cell], man = game.players[me];
    let keys = '', note = '';
    if (owner === me) {
      const wall = barrier(game, me, cell), level = game.level[cell];
      if (CELLS[cell].kind === 'shop') {
        keys += key('build', level === 4 ? `${HOTEL} ${t('Отель')}` : `${HOUSE} ${t('Построить')}`, `−${format(floor)}`, Boolean(wall), 'citron');
        if (level) keys += key('raze', t('Продать дом'), `+${format(floor / 2)}`, !canRaze(game, me, cell));
        note = wall ? WHY[wall]() : !level && settled(cell) ? t('Сначала продай дома в районе') : '';
      }
      if (game.pawned[cell]) keys += key('redeem', t('Выкупить'), `−${format(ransom(cell))}`, man.cash < ransom(cell), 'white');
      else if (!level) keys += key('pawn', t('Заложить'), `+${format(price / 2)}`, !canPawn(game, me, cell));
    } else if (owner >= 0 && !man.out) {
      keys = key('deal', t('Обмен'), '', settled(cell), 'citron');
      note = settled(cell) ? t('Меняться нельзя: в районе стоят дома') : '';
    }
    slip.innerHTML = `<button class="shut" data-do="shut" aria-label="${t('Закрыть')}"></button>${ticket(game, cell)}${owner >= 0 ? `<p class="owner hue-${HUES[owner]}"><b></b></p>` : `<p class="owner">${coins(price)}</p>`}${note ? `<p class="remark">${note}</p>` : ''}${keys ? `<div class="keys">${keys}</div>` : ''}`;
    if (owner >= 0) slip.querySelector('.owner b').textContent = owner === me ? t('Твоё') : game.players[owner].name;
    squeeze(slip.querySelector('.about b'));
  }

  function drawDeal() {
    const { to, give, take, sum } = deal, plus = sum > 0 ? t('Доплачу') : sum < 0 ? t('Возьму доплату') : t('Без доплаты');
    const ready = fair(game, Object.assign({ from: me }, deal));
    slip.innerHTML = `
      <div class="mates">${others().map((i) => `<button class="key hue hue-${HUES[i]}" data-mate="${i}" aria-pressed="${i === to}"><b class="name"></b></button>`).join('')}</div>
      ${dealCard(Object.assign({ from: me }, deal), me)}
      <div class="bonus"><button class="key" data-sum="${-JUMP}"><b>−${JUMP}</b></button><button class="key" data-sum="${-STEP}"><b>−${STEP}</b></button><p><b>${sum ? format(Math.abs(sum)) : '0'}</b><span>${plus}</span></p><button class="key" data-sum="${STEP}"><b>+${STEP}</b></button><button class="key" data-sum="${JUMP}"><b>+${JUMP}</b></button></div>
      <p class="remark">${give.length || take.length ? '' : t('Выбери места для обмена')}</p>
      <div class="keys">${key('shut', t('Отмена'), '')}${key('propose', t('Предложить'), '', !ready, 'white')}</div>`;
    others().forEach((i, k) => {
      const name = slip.querySelectorAll('.mates .name')[k];
      name.textContent = game.players[i].name;
      squeeze(name);
    });
  }

  function draw(force) {
    const next = JSON.stringify([game.own, game.level, game.pawned, game.players.map(({ cash, out, name }) => [cash, out, name]), me, picked, deal, game.lap, t('Обмен')]);
    if (next === drawn && !force) return;
    drawn = next;
    // Место сменило хозяина, пока составляли обмен.
    if (deal) {
      if (!others().includes(deal.to)) deal = null;
      else {
        deal.give = deal.give.filter((cell) => game.own[cell] === me);
        deal.take = deal.take.filter((cell) => game.own[cell] === deal.to);
      }
    }
    onDeal(Boolean(deal));
    drawTown();
    const open = deal || picked >= 0;
    slip.classList.toggle('away', !open);
    root.classList.toggle('split', open);
    slip.classList.toggle('trade', Boolean(deal));
    if (deal) drawDeal();
    else if (picked >= 0) drawPlace();
    // Карточка заняла часть экрана: выбранное место должно остаться на виду.
    const chosen = town.querySelector('[aria-pressed="true"]');
    if (chosen && open) {
      const { top, bottom } = chosen.getBoundingClientRect(), box = town.getBoundingClientRect();
      if (top < box.top || bottom > box.bottom) town.scrollTop += (top + bottom) / 2 - (box.top + box.bottom) / 2;
    }
  }

  // ---------- Нажатия ----------

  function toggle(cell) {
    const owner = game.own[cell], list = owner === me ? 'give' : 'take';
    if (owner !== me && owner !== deal.to) return;
    deal[list] = deal[list].includes(cell) ? deal[list].filter((one) => one !== cell) : deal[list].concat([cell]);
  }

  root.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button || !game) return;
    const { cell, mate, sum } = button.dataset, what = button.dataset.do;
    if (cell !== undefined) {
      sound.key();
      if (deal) toggle(Number(cell));
      else picked = picked === Number(cell) ? -1 : Number(cell);
    } else if (mate !== undefined) deal = { to: Number(mate), give: deal.give, take: [], sum: deal.sum };
    else if (sum !== undefined) {
      const top = game.players[me].cash, low = game.players[deal.to].cash;
      deal.sum = Math.max(-low, Math.min(top, deal.sum + Number(sum)));
    } else if (what === 'shut') {
      deal = null;
      picked = -1;
    } else if (what === 'deal') {
      deal = { to: game.own[picked], give: [], take: [picked], sum: 0 };
      picked = -1;
    } else if (what === 'propose') {
      send(Object.assign({ do: 'propose' }, deal));
      deal = null;
    } else if (what) send({ do: what, cell: picked });
    draw(true);
  });

  return {
    /** Показать город игроку i. */
    render(state, i) {
      if (i !== me) {
        picked = -1;
        deal = null;
      }
      game = state;
      me = i;
      draw();
    },

    /** Открыть карточку места. */
    pick(cell) {
      if (deal) return;
      picked = cell;
      draw(true);
    },

    /** Начать обмен с пустого листа. */
    trade() {
      if (!others().length) return;
      picked = -1;
      deal = { to: others()[0], give: [], take: [], sum: 0 };
      draw(true);
    },
    get trading() {
      return Boolean(deal);
    },
    get open() {
      return Boolean(deal) || picked >= 0;
    },

    /** Закрыть карточку и обмен. */
    close() {
      picked = -1;
      deal = null;
      if (game) draw(true);
    },
    relabel: () => game && draw(true),
  };
}
