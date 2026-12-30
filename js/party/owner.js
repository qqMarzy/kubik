// Владелец комнаты на телефоне: лист игрока, раздел «Комната» в настройках, карточка после исключения и весть о том, кто
// теперь управляет комнатой. Сам телефон здесь ничего не решает: просит сервер и показывает, что тот ответил.

import { strict } from './link.js';
import { t } from '../lang.js';

const STRIP = 4000; // мс: столько видна новость, на которую отвечать не нужно…
const CARD = 10000; // …а столько — карточка после исключения

/**
 * notes — место под карточки наверху экрана;
 * ask(html, кнопки) — лист снизу; вернёт его элемент; close() — закрыть лист;
 * room() — { guest, me, state }: связь, кто мы и что сказал телевизор; null — мы не в комнате;
 * redraw() — у владельца что-то поменялось, обновить настройки.
 */
export function createOwner({ notes, ask, close, room, redraw }) {
  const strip = document.createElement('p');
  strip.className = 'alarm';
  strip.setAttribute('role', 'status');
  strip.hidden = true;
  notes.append(strip);
  const cards = {}; // вид карточки → { el, timer }
  const names = {}; // кого мы просили исключить: номер → имя
  let hiding = 0;
  let banned = []; // { id, name }: список ведёт телевизор
  let greeted = ''; // о чьём возвращении уже сказали

  const leads = () => Boolean(room()) && room().guest.owner.id === room().me.id;
  const nameOf = (id) => (((room().state || {}).people || []).find((one) => one.id === id) || {}).name;

  // ---------- Полоска и карточки ----------

  function tell(text) {
    strip.textContent = text;
    strip.hidden = false;
    clearTimeout(hiding);
    hiding = setTimeout(() => (strip.hidden = true), STRIP);
  }

  function hide(kind) {
    if (!cards[kind]) return;
    clearTimeout(cards[kind].timer);
    cards[kind].el.remove();
    delete cards[kind];
  }

  /** Карточка поверх экрана. buttons — [надпись, что сделать, главная ли]; time — через сколько уйдёт сама. */
  function show(kind, title, text, buttons, time) {
    hide(kind);
    const el = document.createElement('section');
    el.className = 'notice';
    el.innerHTML = '<h2></h2><p></p><div></div>';
    el.children[0].textContent = title;
    el.children[1].textContent = text;
    buttons.forEach(([label, run, main]) => {
      const button = document.createElement('button');
      button.className = `key${main ? ' citron' : ''}`;
      button.innerHTML = `<b>${label}</b>`;
      button.addEventListener('click', () => {
        hide(kind);
        run();
      });
      el.children[2].append(button);
    });
    notes.append(el);
    cards[kind] = { el, timer: time ? setTimeout(() => hide(kind), time) : 0 };
  }

  // ---------- Листы ----------

  /** Заголовок и под ним кнопки [крупно, мелко, что сделать]. Среди них бывают имена, поэтому всё вставляем текстом. */
  function openList(title, rows, last, wide = false) {
    const sheet = ask(`<h2></h2><div class="roster${wide ? ' wide' : ''}"></div>`, [[last, null, true]]), [head, list] = sheet.children;
    head.textContent = title;
    rows.forEach(([name, note, run]) => {
      const key = document.createElement('button');
      key.className = 'key';
      key.innerHTML = '<b></b><span></span>';
      key.children[0].textContent = name;
      key.children[1].textContent = note;
      key.addEventListener('click', () => {
        close();
        run();
      });
      list.append(key);
    });
  }

  /** Что владелец может сделать с игроком. */
  function openPlayer(id) {
    const { guest } = room(), name = nameOf(id);
    if (!name) return;
    const order = (what) => () => {
      names[id] = name;
      guest.order(what, { id });
    };
    openList(name, [
      [t('Сделать владельцем'), t('твои права перейдут этому игроку'), order('give')],
      [t('Исключить'), t('сможет войти снова по этому же коду'), order('kick')],
      [t('Забанить'), t('не войдёт с этого браузера в эту комнату'), order('ban')],
    ], t('Отмена'), true);
  }

  const others = () => room().state.people.filter(({ id }) => id !== room().me.id);
  const openPlayers = () => openList(t('Игроки'), others().map(({ id, name, on }) => [name, on ? t('на связи') : t('не в сети'), () => openPlayer(id)]), t('Готово'));
  const openBanned = () => openList(t('Забанены'), banned.map(({ id, name }) => [name || t('Игрок'), t('снять бан'), () => room().guest.order('unban', { id })]), t('Готово'));

  /** Раздел «Комната» в настройках, см. settings.js. */
  function items() {
    if (!strict || !leads() || !room().state) return [];
    const { guest, state } = room(), { hidden, shut } = guest.door || {};
    return [
      { key: 'hide', name: t('Код на экране'), state: hidden ? t('скрыт') : t('виден'), on: !hidden, run: () => guest.order('hide', { on: !hidden }) },
      { key: 'shut', name: t('Вход'), state: shut ? t('закрыт') : t('открыт'), on: !shut, run: () => guest.order('shut', { on: !shut }) },
      { key: 'code', name: t('Другой код'), state: t('прежний не пустит'), run: () => guest.order('code') },
      { key: 'folk', name: t('Игроки'), state: t('{n} за столом', { n: state.people.length }), run: openPlayers, leaves: true, off: !others().length },
      { key: 'banned', name: t('Забанены'), state: banned.length ? String(banned.length) : t('никого'), run: openBanned, leaves: true, off: !banned.length },
    ];
  }

  // ---------- Что ответил сервер ----------

  const REFUSED = {
    away: () => t('Не вышло: игрока нет на связи'),
    vote: () => t('Не вышло: идёт голосование'),
    many: () => t('Не вышло: список забаненных полон'),
    slow: () => t('Не вышло: слишком часто. Подожди немного'),
  };

  return {
    openPlayer,
    items,

    /** Команда выполнена или почему нет. */
    onReply({ t: what, id }, why) {
      if (why) {
        if (REFUSED[why]) tell(REFUSED[why]());
        return;
      }
      if (what !== 'kick') return;
      const { guest, state } = room(), { shut } = guest.door || {}, playing = state && state.stage === 'game';
      show('kicked', t('Исключили: {name}', { name: names[id] }), playing ? t('Код прежний. Вернуться можно будет после партии') : t('Код прежний, по нему можно войти снова'), [
        [t('Другой код'), () => guest.order('code')],
        ...(shut ? [] : [[t('Закрыть вход'), () => guest.order('shut', { on: true })]]),
      ], CARD);
    },

    /** Владелец сменился: об этом узнают все. Самого первого не объявляем, он и так видит кнопку «Начать». */
    onOwner({ id, why }) {
      if (!leads()) {
        hide('kicked');
        banned = [];
      }
      if (why === 'given' || why === 'left' || why === 'lost' || why === 'vote') {
        const name = nameOf(id);
        if (leads()) tell(t('Теперь комнатой управляешь ты'));
        else if (name) tell(t('Теперь комнатой управляет {name}', { name }));
      }
      redraw();
    },

    /** Телевизор: кого владелец забанил и кто вернулся после исключения. */
    onNews({ banned: list, back }) {
      banned = list;
      if (back && back.id !== greeted) {
        greeted = back.id;
        tell(t('{name} снова здесь', { name: back.name }));
      }
      redraw();
    },

    /** Мы больше не в комнате. */
    clear() {
      Object.keys(cards).forEach(hide);
      clearTimeout(hiding);
      strip.hidden = true;
      banned = [];
      greeted = '';
    },
  };
}
