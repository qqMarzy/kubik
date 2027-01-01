// Владелец комнаты на телефоне: лист игрока, раздел «Комната» в настройках, карточка после исключения, голосование и
// весть о том, кто теперь управляет комнатой. Сам телефон здесь ничего не решает: просит сервер и показывает, что тот
// ответил.

import { strict } from './link.js';
import { plural, t } from '../lang.js';

const STRIP = 4000; // мс: столько видна новость, на которую отвечать не нужно…
const CARD = 10000; // …а столько — карточка после исключения

/**
 * notes — место под карточки наверху экрана;
 * ask(html, кнопки) — лист снизу; вернёт его элемент; close() — закрыть лист;
 * room() — { guest, me, state }: связь, кто мы и что сказал телевизор; null — мы не в комнате;
 * redraw() — у владельца что-то поменялось, обновить настройки.
 */
export function createOwner({ notes, ask, close, room, redraw }) {
  const createLine = () => {
    const line = document.createElement('p');
    line.className = 'alarm';
    line.setAttribute('role', 'status');
    line.hidden = true;
    notes.append(line);
    return line;
  };
  const strip = createLine(); // новость, она уйдёт сама…
  const tally = createLine(); // …и как идёт голосование
  const cards = {}; // вид карточки → { el, timer }
  const names = {}; // кого мы просили исключить: номер → имя
  let hiding = 0;
  let banned = []; // { id, name }: список ведёт телевизор
  let greeted = ''; // о чьём возвращении уже сказали
  let offered = ''; // на каких экранах предлагаем продолжить
  let poll = null; // голосование, которое идёт, см. voteFor() в relay/room.js; until — до какого времени
  let ticking = 0;

  const leads = () => Boolean(room()) && room().guest.owner.id === room().me.id;
  const everyone = () => (room().state || {}).people || [];
  const nameOf = (id) => (everyone().find((one) => one.id === id) || {}).name;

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

  /**
   * Карточка поверх экрана. buttons — [надпись, что сделать, главная ли]; time — через сколько уйдёт сама. Такая уже
   * висит — меняем в ней только слова: кнопка не должна пропасть из-под пальца.
   */
  function show(kind, title, text, buttons, time) {
    if (!cards[kind]) {
      const el = document.createElement('section');
      el.className = `notice${kind === 'swap' ? ' ladder' : ''}`;
      el.innerHTML = '<h2></h2><p></p><div></div>';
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
    const { el } = cards[kind];
    el.children[0].textContent = title;
    el.children[1].textContent = text;
  }

  /**
   * Основной телевизор пропал надолго — предлагаем продолжить на другом. Само это не случается: на какой экран все смотрят,
   * знает только человек, а сервер не отличит выключенный телевизор от того, который перезагружают.
   */
  function offer() {
    const { guest } = room() || {}, live = guest && leads() && guest.orphan ? guest.screens.filter(({ on }) => on) : [], key = live.map(({ id }) => id).join();
    if (key === offered) return;
    offered = key;
    hide('swap');
    if (live.length) show('swap', t('Телевизор не отвечает'), t('Продолжить на другом экране? Счёт и места останутся'), live.map(({ id, no }) => [t('Продолжить на экране {no}', { no }), () => guest.order('main', { id }), true]));
  }

  // ---------- Голосование ----------

  /** Кто может ответить, тому карточка с кнопками, остальным — одна строка: играть она не мешает. */
  function showPoll() {
    const { pair, can, vote } = poll, name = nameOf(poll.id), left = Math.max(0, Math.ceil((poll.until - Date.now()) / 1000));
    tally.hidden = can || !name;
    if (!can) hide('poll');
    if (!name) return; // телевизор ещё не сказал, кто за столом
    const title = pair ? t('{name} просит управление комнатой', { name: nameOf(poll.by) || name }) : t('Новый владелец комнаты — {name}?', { name });
    const score = t('За {yes}, нужно {need}', { yes: poll.yes, need: poll.need });
    if (!can) {
      tally.textContent = !pair ? `${title} ${score}` : poll.by === room().me.id ? t('Ждём, что ответит {name}', { name: nameOf(room().guest.owner.id) || t('Игрок') }) : title;
      return;
    }
    const answer = (yes) => () => {
      poll.can = false;
      room().guest.ballot(vote, yes);
      showPoll();
    };
    show('poll', title, pair
      ? plural('Не ответишь — права перейдут через {n} секунду|Не ответишь — права перейдут через {n} секунды|Не ответишь — права перейдут через {n} секунд', left)
      : `${score}. ${plural('Осталась {n} секунда|Осталось {n} секунды|Осталось {n} секунд', left)}`,
    pair ? [[t('Отдать'), answer(true)], [t('Оставить себе'), answer(false)]] : [[t('За'), answer(true), true], [t('Против'), answer(false)]]);
  }

  /** Голосования больше нет. */
  function dropPoll() {
    clearInterval(ticking);
    ticking = 0;
    poll = null;
    hide('poll');
    tally.hidden = true;
  }

  // ---------- Листы ----------

  /**
   * Заголовок и под ним кнопки [крупно, мелко, что сделать]; делать нечего — кнопку не нажать. Среди надписей бывают имена,
   * поэтому всё вставляем текстом.
   */
  function openList(title, rows, last, wide = false) {
    const sheet = ask(`<h2></h2><div class="roster${wide ? ' wide' : ''}"></div>`, [[last, null, true]]), [head, list] = sheet.children;
    head.textContent = title;
    rows.forEach(([name, note, run]) => {
      const key = document.createElement('button');
      key.className = 'key';
      key.innerHTML = '<b></b><span></span>';
      key.children[0].textContent = name;
      key.children[1].textContent = note;
      key.disabled = !run;
      key.addEventListener('click', () => {
        close();
        run();
      });
      list.append(key);
    });
  }

  /** Что владелец может сделать с игроком. Пока голосуют, убрать никого нельзя: вдруг это те, кто против него. */
  function openPlayer(id) {
    const { guest } = room(), name = nameOf(id), voting = Boolean(poll) && !poll.pair;
    if (!name) return;
    const order = (what) => () => {
      names[id] = name;
      guest.order(what, { id });
    };
    const later = t('нельзя, пока идёт голосование');
    openList(name, [
      [t('Сделать владельцем'), t('твои права перейдут этому игроку'), order('give')],
      [t('Исключить'), voting ? later : t('сможет войти снова по этому же коду'), !voting && order('kick')],
      [t('Забанить'), voting ? later : t('не войдёт с этого браузера в эту комнату'), !voting && order('ban')],
    ], t('Отмена'), true);
  }

  /** Что может участник: предложить другого владельца, и себя тоже. Вдвоём голосовать некому, поэтому это просьба. */
  function openCandidate(id) {
    const name = nameOf(id), pair = everyone().filter(({ on }) => on).length === 2;
    if (!name) return;
    openList(name, [
      [pair ? t('Попросить права') : t('Предложить владельцем'), pair ? t('без ответа перейдут через минуту') : t('остальные проголосуют'), () => room().guest.propose(id)],
    ], t('Отмена'), true);
  }

  function openPlayers() {
    const { guest, me } = room(), boss = guest.owner.id, link = (on) => (on ? t('на связи') : t('не в сети'));
    openList(t('Игроки'), leads()
      ? everyone().filter(({ id }) => id !== me.id).map(({ id, name, on }) => [name, link(on), () => openPlayer(id)])
      : everyone().map(({ id, name, on }) => (id === boss ? [name, t('владелец комнаты')] : [name, id === me.id ? t('это ты') : link(on), () => openCandidate(id)])),
    t('Готово'));
  }

  const openBanned = () => openList(t('Забанены'), banned.map(({ id, name }) => [name || t('Игрок'), t('снять бан'), () => room().guest.order('unban', { id })]), t('Готово'));

  /** Другие телевизоры. Отключённый сам не вернётся: на нём придётся набрать код. */
  const openScreens = () => openList(t('Экраны'), room().guest.screens.map(({ id, no, on }) => [t('Экран {no}', { no }), on ? t('на связи') : t('не в сети'), () => openScreen(id, no)]), t('Готово'));
  const openScreen = (id, no) => openList(t('Экран {no}', { no }), [
    [t('Отключить'), t('снова подключить можно будет только по коду'), () => room() && room().guest.order('off', { id })],
  ], t('Отмена'), true);

  /** Раздел «Комната» в настройках, см. settings.js. У участника в нём только игроки. */
  function items() {
    if (!strict || !room() || !room().state) return [];
    const { guest, state } = room(), { hidden, shut } = guest.door || {};
    const folk = { key: 'folk', name: t('Игроки'), state: t('{n} за столом', { n: state.people.length }), run: openPlayers, leaves: true, off: state.people.length < 2 };
    return !leads() ? [folk] : [
      { key: 'hide', name: t('Код на экране'), state: hidden ? t('скрыт') : t('виден'), on: !hidden, run: () => guest.order('hide', { on: !hidden }) },
      { key: 'shut', name: t('Вход'), state: shut ? t('закрыт') : t('открыт'), on: !shut, run: () => guest.order('shut', { on: !shut }) },
      { key: 'code', name: t('Другой код'), state: t('прежний не пустит'), run: () => guest.order('code') },
      { key: 'screens', name: t('Экраны'), state: guest.screens.length ? guest.screens.map(({ no }) => no).join(', ') : t('только основной'), run: openScreens, leaves: true, off: !guest.screens.length },
      folk,
      { key: 'banned', name: t('Забанены'), state: banned.length ? String(banned.length) : t('никого'), run: openBanned, leaves: true, off: !banned.length },
    ];
  }

  // ---------- Что ответил сервер ----------

  const REFUSED = {
    away: () => t('Не вышло: игрока нет на связи'),
    vote: () => t('Не вышло: идёт голосование'),
    many: () => t('Не вышло: список забаненных полон'),
    slow: () => t('Не вышло: слишком часто. Подожди немного'),
    early: () => t('Голосовать можно, когда доиграете здесь хотя бы одну партию'),
    rest: (wait) => (wait < 60
      ? plural('Пока нельзя: следующее голосование через {n} секунду|Пока нельзя: следующее голосование через {n} секунды|Пока нельзя: следующее голосование через {n} секунд', wait)
      : plural('Пока нельзя: следующее голосование через {n} минуту|Пока нельзя: следующее голосование через {n} минуты|Пока нельзя: следующее голосование через {n} минут', Math.ceil(wait / 60))),
  };

  return {
    openList,
    openPlayer,
    items,
    offer,

    /** Телевизор сказал, кто за столом: вдруг имени кандидата мы ещё не знали. */
    look: () => poll && showPoll(),

    /** Просьба выполнена или почему нет. */
    onReply({ t: what, id }, why, wait) {
      if (why) {
        if (what === 'main' && why === 'away') tell(t('Не вышло: экрана нет на связи'));
        else if (REFUSED[why]) tell(REFUSED[why](wait));
        return;
      }
      if (what !== 'kick') return;
      const { guest, state } = room(), { shut } = guest.door || {}, playing = state && state.stage === 'game';
      hide('kicked');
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

    /** Голосование идёт или кончилось, см. onVote в link.js. */
    onVote(note) {
      if (note.end || !poll || poll.vote !== note.vote) dropPoll();
      if (!note.end) {
        poll = Object.assign({}, note, { until: Date.now() + note.left * 1000 });
        ticking = ticking || setInterval(showPoll, 1000);
        showPoll();
      } else if (note.end === 'lost' || note.end === 'kept') tell(t('Владелец комнаты прежний'));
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
      dropPoll();
      Object.keys(cards).forEach(hide);
      clearTimeout(hiding);
      strip.hidden = true;
      banned = [];
      greeted = offered = '';
    },
  };
}
