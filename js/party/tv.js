// Экран телевизора: сначала приглашение — QR-код, код и кто уже вошёл, — потом стол
// выбранной игры. Пульт не нужен: всё остальное нажимают на телефонах.

import { createDice } from '../dice/dice.js';
import { createRoom, isCrowd, isRoom } from './room.js';
import { createCheerStage, isCheer } from './cheers.js';
import { createScreens } from './screens.js';
import { createSecond } from './second.js';
import { qrPicture } from './qr.js';
import { GAMES, MOST, fetchAll, fetchGame, findGame, renew, settled, valuesOf } from '../games.js';
import { listOf, memory, number, restore, stamp, text } from '../memory.js';
import { picky, stayAwake } from '../awake.js';
import { sound } from '../sound/sound.js';
import { safely, sweep, within } from '../safe.js';
import { EDITION, catchUp, detour, fitsKey, strict } from './link.js';
import { spaced } from './code.js';
import { lang, t, translate } from '../lang.js';

const KEEP = 3 * 60 * 60 * 1000; // столько помним комнату и незаконченную партию: телевизор могли выключить
const FRESH = 60 * 1000; // и так часто отмечаем, что всё ещё повторяем другой телевизор
const HOPE = 12000; // столько ждём связи, прежде чем жаловаться
const AWAY = 20000; // столько за столом нет ни одного телефона на связи — возвращаемся к приглашению
const WARM = 15 * 60 * 1000; // столько партия ждёт телефоны, на которых осталась открыта, и продолжается сама
const STUCK = 3; // секунд: дольше стол не убирается — значит, застрял
const DOZE = 60 * 60 * 1000; // столько на приглашение никто не отвечает — телевизору можно погаснуть
const STRIP = 7000; // столько видна новость о ещё одном телевизоре

// Адрес с ?as=2 — это как будто другой телевизор: проверить их можно одному, в соседних окнах. У каждого своя память.
const [PARTY, SCREEN] = ['party', 'screen'].map((name) => name + (new URLSearchParams(location.search).get('as') || ''));

/**
 * Как выглядит запись о комнате, см. restore() в memory.js. У партии, которая лежит в ней, номер свой: не
 * подойдёт она — комната и её код всё равно останутся.
 */
const SAVE = {
  version: 2,
  fits: ({ time, room, stage, game }) => number(time) && isRoom(room) && ['lobby', 'game'].includes(stage) && text(game),
  // Раньше в комнату возвращались по одному коду, а баны и голоса никто не считал.
  older: { 1: ({ room: { code, removed, crew, people }, ...rest }) => Object.assign(rest, { room: { key: { code }, removed, crew, people, banned: [], played: [] } }) },
};

/**
 * А так — запись телевизора, который повторяет другой: чем вернуться в его комнату и что тот рассказал о партии. Вид того, что
 * рассказал, — SAVE, но без ключа.
 */
const COPY = { version: 1, fits: ({ time, key }) => number(time) && fitsKey(key) };

// Вместо QR-кода: вход закрыт — замок, код скрыт — перечёркнутый глаз.
const LOCK = '<svg class="door-sign" viewBox="0 0 24 24" aria-hidden="true"><path d="M7.5 10.5V7.8a4.5 4.5 0 0 1 9 0v2.7M12 14.6v2.2"/><rect x="5" y="10.5" width="14" height="10" rx="2.4"/></svg>';
const VEIL = '<svg class="door-sign" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12s3.4-5.8 9-5.8S21 12 21 12s-3.4 5.8-9 5.8S3 12 3 12zM4.5 4.5l15 15"/><circle cx="12" cy="12" r="2.6"/></svg>';

export function createTv({ view, calm }) {
  const root = document.getElementById('tv');
  const address = (location.host + location.pathname).replace(/\/(index\.html)?$/, '');
  root.innerHTML = `
    <section class="lobby">
      <a class="icon back" href="#" data-t-label aria-label="На главный экран">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 5 7.5 12l7 7"/></svg>
      </a>
      <button class="key full"><b></b><span></span></button>
      <div class="qr tile"></div>
      <div class="how">
        <h1></h1>
        <p class="closed"></p>
        <p data-t>Наведи камеру на код или открой</p>
        <p><b>${address}</b></p>
        <p data-t>нажми «Телевизор» и введи код:</p>
        <div class="digits"></div>
        <button class="other" data-t>Новая комната</button>
        <button class="other twin" data-t hidden>Повторять другой телевизор</button>
      </div>
      <div class="spot"></div>
      <ol class="guests"></ol>
      <p class="hint" role="status"></p>
    </section>
    <button class="icon exit away" data-t-label aria-label="К QR-коду">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 5 7.5 12l7 7"/></svg>
    </button>
    <p class="reminder"><span><span data-t>Код комнаты</span> <b></b></span><span hidden></span></p>
    <section class="elsewhere away">
      <h1 data-t>Приставка открыта в другой вкладке</h1>
      <button class="key"><b data-t>Вернуть сюда</b></button>
    </section>`;
  translate(root);
  const $ = (selector) => root.querySelector(selector);
  const lobby = $('.lobby'), guests = $('.guests'), hint = $('.hint'), digits = $('.digits'), spot = $('.spot');
  const fullKey = $('.full'), reminder = $('.reminder'), exit = $('.exit'), elsewhere = $('.elsewhere');
  const ballot = document.createElement('p');
  ballot.className = 'ballot';
  ballot.setAttribute('role', 'status');
  ballot.hidden = true;
  const strip = ballot.cloneNode();
  document.getElementById('notes').append(ballot, strip);

  const dice = createDice(view, { calm });
  const tables = {}; // столы игр, которые уже открывали
  let room = null;
  let current = GAMES[0]; // во что играем
  let options = {}; // что выбрал ведущий; чего он не трогал, того здесь нет, см. settled() в games.js
  let rules = {}; // что выбрано для остальных игр: вернутся к игре — вернётся и это
  let stage = 'lobby'; // 'lobby' — ждём игроков, 'game' — идёт партия
  let paused = null; // незаконченная партия, пока на экране приглашение, см. pause()
  let nth = 0; // какая по счёту партия идёт: ошибка из прежней новой не касается
  let broken = false; // последнюю партию прервала ошибка: об этом скажет приглашение
  let lost = false; // а прошлую не вернуть: запись о ней испорчена или от другой версии игры
  let fatal = ''; // на каком месте партия сломалась в прошлый раз
  let told = null; // что телефоны в последний раз узнали о столе
  let alone = 0; // таймер: за столом никого нет
  let dozing = 0; // и у приглашения тоже
  let linked = 0; // сколько серверов на связи
  let hasty = false; // новые комнаты открывали слишком часто: сервер просит подождать
  let opened = 0; // когда открыли комнату
  let nagging = 0;
  let known = []; // чьи плитки уже показаны
  const stageFx = createCheerStage();
  let hit = { n: 0, to: '' }; // последний помидор: какой по счёту и в кого попал
  let poll = null; // голосование за нового владельца, см. onVote в link.js
  let gone = ''; // почему этот телевизор больше не повторяет другой: об этом скажет приглашение
  let awake = true; // играет ли кто-нибудь: иначе и другим телевизорам пора гаснуть
  let kept = null; // последняя запись о комнате, см. remember()
  let arrival = ''; // новость о другом телевизоре…
  let telling = 0; // …и таймер: скоро она уйдёт

  // Другие телевизоры, если мы основной: им — наша картинка. И наоборот: если основной не мы, второй экран ведёт second.js.
  const screens = createScreens({
    send: (...note) => Boolean(room) && room.picture(...note),
    drop: (id) => room && room.drop(id),
    onJoin: (no) => announce(t('Подключён экран {no}', { no })),
  });
  const second = createSecond({
    place: root,
    tv: () => document.documentElement.classList.contains('tv-set'),
    calm,
    isFull: () => isFull(),
    goFull: () => goFull(),
    onJoin: follow,
    onTell: hear,
    onLead: lead,
    onLeave: unfollow,
  });

  // ---------- Комната ----------

  function open(saved) {
    current = findGame(saved ? saved.game : '');
    options = (saved && saved.options) || {};
    stage = 'lobby';
    broken = lost = false;
    // Страницу открыли посреди партии. Она продолжится, как только отзовётся чей-нибудь
    // телефон, а если никто не отзовётся, на экране приглашение.
    paused = !saved ? null : revive(saved.stage === 'game' ? Object.assign({ self: true, people: saved.room.people }, saved) : saved.paused);
    linked = 0;
    hasty = false;
    opened = Date.now();
    known = [];
    room = createRoom({
      saved: saved && saved.room,
      onPeople,
      onAct,
      onKeys: (person, keys) => stage === 'game' && table().keys && table().keys(person, keys),
      onNewer: (version) => stage === 'lobby' && catchUp(version), // на телефоне игра новее
      onLink(n) {
        linked = n;
        hasty = false;
        if (!n) showPoll(null); // вернётся связь — сервер расскажет заново
        showLobby();
      },
      onDoor() {
        showDoor();
        changed();
      },
      onVote: showPoll,
      onWait() {
        hasty = true;
        showLobby();
      },
      onEnd,
      onScreens: screens.show,
      onAck: screens.hear,
      compose: () => ({
        stage,
        game: current.id,
        options: chosen(),
        play: stage === 'game' ? news() : null,
        sound: { on: sound.on, locked: sound.locked },
        lang: lang.id,
        paused: offer(),
        stays: stage === 'game' && Boolean(kept) && scored(safely(() => current.board(kept.play))), // вернись мы к выбору игры, было бы что продолжать
        hit,
      }),
    });
    room.seat(true, MOST);
    clearTimeout(nagging);
    nagging = setTimeout(showLobby, HOPE);
    showDoor();
    showLobby();
  }

  /** Открыть комнату по записи saved, а без неё — новую. q — как сейчас лежит большой кубик. */
  function begin(saved, q) {
    if (saved && saved.lang && !lang.chosen) lang.use(saved.lang);
    try {
      open(saved);
    } catch (error) {
      // С такой записью комнату не открыть. Открываем новую, иначе на экране не будет даже QR-кода.
      console.error(error);
      if (room) room.close(false);
      open(null);
    }
    lookAround();
    reveal();
    rest(q);
    if (dice.value) count();
    else dice.roll().then(count); // первый раз кубик падает сам
  }

  /** Этой комнаты у нас больше нет. */
  function onEnd(why) {
    if (why === 'old') renew(); // сервер новее страницы
    else if (why === 'taken') retire();
    else if (why === 'screen') yieldTo();
    else replace(); // её закрыли, или вышел срок
  }

  /** Другая комната, с новым кодом: все входят заново. */
  function replace() {
    if (stage === 'game') invite();
    screens.close();
    room.close(true);
    memory.write(PARTY, null);
    open(null);
    reveal();
  }

  /** Приставку открыли в другой вкладке. Решает теперь она, а эта молчит и ничего не записывает. */
  function retire() {
    vacate(false);
    elsewhere.classList.remove('away');
  }

  /** Своей комнаты на этом экране больше нет, и рисовать на нём нечего. forget — закрыть её и на сервере. */
  function vacate(forget) {
    screens.close();
    announce('');
    if (room) room.close(forget);
    room = null;
    paused = null;
    const left = stage === 'game' && clear(aim());
    stage = 'lobby';
    [nagging, alone, dozing].forEach(clearTimeout);
    stayAwake(false);
    sound.music(false);
    dice.finish();
    dice.show(false);
    Promise.resolve(left).then(() => room || view.draw({ dice: [] }));
    showPoll(null);
    [lobby, reminder, exit].forEach((el) => el.classList.add('away'));
    Object.keys(tables).forEach((id) => tables[id].place.classList.add('away'));
  }

  /** Подключился ещё один телевизор. В приглашении об этом строка сверху, а в партии — там, где обычно код комнаты. */
  function announce(text) {
    arrival = text;
    clearTimeout(telling);
    if (text) telling = setTimeout(announce, STRIP, '');
    strip.textContent = text;
    strip.hidden = !text || stage === 'game';
    showFull();
  }

  // ---------- Повторять другой телевизор ----------

  /** Спросить код другого телевизора. Своя комната пока цела: вдруг передумают. */
  function askOther() {
    lobby.classList.add('away');
    dice.finish();
    dice.show(false);
    view.draw({ dice: [] });
    second.ask();
  }

  /** Нас впустили: дальше этот экран повторяет другой, а с ключом вернётся, даже если его выключат. */
  function follow(key) {
    vacate(true);
    memory.write(PARTY, null);
    memory.write(SCREEN, stamp({ time: Date.now(), key }, COPY));
  }

  /**
   * Пока нас не было, владелец продолжил на другом телевизоре. Решает теперь он, а мы повторяем его картинку: своя запись о партии
   * уже никому не нужна.
   */
  function yieldTo() {
    const { key } = room.save();
    vacate(false);
    memory.write(PARTY, null);
    memory.write(SCREEN, stamp({ time: Date.now(), key }, COPY));
    second.join(key);
  }

  /** Владелец назначил этот экран основным: продолжаем партию по записи, которую прислал прежний. Её нет — люди и места всё равно те же. */
  function lead(key) {
    const { save } = restore(memory.read(SCREEN), COPY) || {}, now = Date.now();
    const whole = save && restore(Object.assign({}, save, { time: now, room: Object.assign({}, save.room, { key }) }), SAVE);
    memory.write(SCREEN, null);
    begin(whole || stamp({ time: now, room: { key, removed: [], crew: [], people: [], banned: [], played: [] }, stage: 'lobby', game: GAMES[0].id }, SAVE));
    sound.music(true);
  }

  /** Больше не повторяем: ушли сами, отключил владелец или той комнаты уже нет. */
  function unfollow(why) {
    if (why === 'taken') {
      retire(); // запись общая: теперь она у той вкладки
      return;
    }
    memory.write(SCREEN, null);
    if (why === 'old') renew(); // сервер новее страницы
    if (!room) {
      gone = why;
      begin(null);
      return;
    }
    reveal();
    rest();
  }

  /** Что рассказал основной телевизор кроме картинки. */
  function hear(news) {
    catchUp(news.v); // страница здесь старая: новую картинку она может и не понять
    if (news.lang && !lang.chosen) lang.use(news.lang);
    const copy = memory.read(SCREEN);
    if (copy && (news.save || Date.now() - copy.time > FRESH)) memory.write(SCREEN, Object.assign(copy, { time: Date.now(), save: news.save || copy.save }));
  }

  /** Код и QR-код. Сервер ещё не ответил — на их месте пусто, а скрыл владелец код или закрыл вход — так и скажем. */
  function showDoor() {
    const { code = '', ticket = '', hidden = false, shut = false } = room.door || {}, shown = Boolean(code) && !hidden && !shut;
    const [h1, closed] = $('.how').children;
    $('.how').classList.toggle('shut', hidden || shut);
    h1.textContent = shut ? t('Вход закрыт') : hidden ? t('Код скрыт') : t('Подключай телефон');
    closed.textContent = shut ? t('Попроси владельца открыть') : hidden ? t('Его видит владелец комнаты') : '';
    $('.qr').innerHTML = shown ? qrPicture(`${location.origin}${location.pathname}${detour}#${code}${ticket && `.${ticket}`}`) : shut ? LOCK : hidden ? VEIL : '';
    translate($('.qr'));
    digits.innerHTML = (shown ? code : '      ').split('').map((sign) => `<b class="tile">${sign}</b>`).join('');
    digits.classList.toggle('empty', !shown);
    $('.twin').hidden = !(room.door && room.door.tvs > 1);
    reminder.querySelector('b').textContent = shown ? spaced(code) : '';
    reminder.children[0].classList.toggle('away', !shown);
  }

  /** Голосуют за нового владельца: на телевизоре об этом одна строка, поверх приглашения и стола. */
  function showPoll(next) {
    poll = next && !next.end ? next : null;
    const one = poll && room && room.people.find(({ id }) => id === poll.id);
    ballot.hidden = !one;
    if (one) ballot.textContent = poll.pair ? t('{name} просит управление комнатой', { name: one.name }) : t('Голосуем: новый владелец — {name}?', { name: one.name });
  }

  /** Стол текущей игры: создаём один раз и дальше только показываем. */
  function table() {
    if (!tables[current.id]) {
      const place = document.createElement('section');
      place.className = `play ${current.id}-tv away`;
      root.insertBefore(place, exit); // стрелка остаётся поверх стола
      tables[current.id] = Object.assign(current.createTable({ view, calm, root: place, changed, tell: (id, note) => room && room.tell(id, note) }), { place });
    }
    return tables[current.id];
  }

  /** Что на столе — для телефонов. Стол не отвечает — повторяем прошлое: замолчим, и они решат, что телевизор пропал. */
  function news() {
    safely(() => (told = table().state()));
    // Так о конце партии сообщают столы всех игр; «К выбору игры» — не конец: партия ждёт.
    if (told && told.phase === 'over' && room.finish()) remember();
    return told;
  }

  /** Записать комнату и партию: страницу могут закрыть в любую секунду. */
  function remember() {
    safely(() => memory.write(PARTY, (kept = stamp({
      time: Date.now(),
      room: room.save(),
      stage,
      game: current.id,
      options,
      lang: lang.id,
      play: stage === 'game' ? record() : null,
      paused,
    }, SAVE))));
    tellScreens();
  }

  /**
   * Другим телевизорам, кроме картинки: наша версия, на каком языке говорить, не пора ли гаснуть и запись о партии — с неё любой
   * из них продолжит, если мы пропадём. Ключа от комнаты в ней нет: у каждого он свой.
   */
  const tellScreens = () => screens.tell({ v: EDITION, lang: lang.id, awake, save: kept && Object.assign({}, kept, { time: 0, room: Object.assign({}, kept.room, { key: null }) }) });

  function changed() {
    if (!room) return;
    remember();
    room.send();
  }

  function onPeople() {
    if (stage === 'lobby' && isBack()) resume();
    lookAround();
    showPoll(poll);
    if (stage === 'game') safely(() => table().people(room.people, room.host));
    else {
      showLobby();
      // Пока язык телевизора не выбрали нарочно, он говорит на языке ведущего.
      const leader = room.people.find((one) => one.id === room.host);
      if (leader && leader.lang && !lang.chosen) lang.use(leader.lang);
    }
    changed();
  }

  function onAct(person, what) {
    const host = person.id === room.host;
    const waiting = stage === 'lobby';
    // Выйти и убрать лишнего: на своём сервере это решает он сам, а прежняя связь присылает нажатием.
    if (what.do === 'leave' && !strict) room.remove(person.id, false);
    else if (what.do === 'kick' && !strict && host && waiting && room.people.some(({ id }) => id === what.id)) room.remove(what.id, true);
    else if (what.do === 'set' && host && waiting) {
      const option = current.options.find(({ key }) => key === what.key);
      if (option && valuesOf(option, room.people.length).includes(what.value)) options = Object.assign({}, options, { [what.key]: what.value });
      showLobby();
      changed();
    } else if (what.do === 'game' && host && waiting) pickGame(findGame(what.id));
    else if (what.do === 'cheer' && isCheer(what.id)) cheer(person, what.id);
    else if (what.do === 'sound' && host && ['effects', 'music'].includes(what.key)) sound.turn(what.key, Boolean(what.value));
    else if (what.do === 'lang' && host) lang.choose(what.id);
    else if (what.do === 'start' && host && waiting && room.people.length >= current.min && room.people.length <= current.max) {
      paused = null;
      start();
    } else if (what.do === 'resume' && host && waiting && played(person)) resume();
    else if (what.do === 'lobby' && host && !waiting) pause(false);
    else if (what.do === 'close' && host) replace();
    else if (!waiting) safely(() => table().act(person, what, host));
  }

  /** Что стоит в настройках для тех, кто сейчас в комнате. */
  const chosen = () => settled(current, options, room ? room.people.length : 0);

  function pickGame(next) {
    if (next === current) return;
    rules[current.id] = options;
    current = next;
    options = rules[next.id] || {};
    broken = lost = false;
    showLobby();
    changed();
  }

  /** Реакция с телефона вылетает из плитки того, кто нажал, а помидор ещё и в кого-нибудь попадает. */
  function cheer({ id }, kind) {
    const playing = stage === 'game', { people } = room;
    const seatOf = (who) => (playing ? table().seat(who) : guests.children[people.findIndex((one) => one.id === who)]);
    const others = people.filter((one) => one.id !== id);
    const chosen = playing ? table().target() : '';
    const to = chosen && chosen !== id ? chosen : others.length ? others[Math.floor(Math.random() * others.length)].id : '';
    const seat = seatOf(id), aimed = (to && seatOf(to)) || spot;
    if (!seat) return;
    const from = seat.getBoundingClientRect();
    stageFx.play(kind, {
      from,
      to: aimed.getBoundingClientRect(),
      down: !playing || from.top < innerHeight / 2, // к середине стола, а в приглашении — подальше от QR-кода
      onHit() {
        hit = { n: hit.n + 1, to };
        if (room) room.send();
      },
    });
  }

  // ---------- Приглашение ----------

  function showLobby() {
    if (!room || stage !== 'lobby') return;
    const { people } = room;
    guests.textContent = '';
    for (let i = 0; i < Math.max(current.max, people.length); i++) {
      const one = people[i];
      const seat = document.createElement('li');
      seat.className = one ? `seat tile${one.on ? '' : ' lost'}` : 'seat empty';
      if (one) {
        seat.innerHTML = '<b class="name"></b>';
        seat.children[0].textContent = one.name;
        if (!known.includes(one.id) && !calm) {
          seat.animate([{ transform: 'scale(0.5)', opacity: 0 }, { transform: 'scale(1.08)', opacity: 1, offset: 0.6 }, { transform: 'scale(1)', opacity: 1 }], 380);
        }
      }
      guests.append(seat);
    }
    const fresh = people.filter((one) => !known.includes(one.id)).length;
    if (fresh) sound.join(people.length);
    else if (people.length < known.length) sound.leave();
    known = people.map((one) => one.id);
    hint.textContent = advice();
    hint.classList.toggle('bad', !linked && Date.now() - opened >= HOPE);
    count();
  }

  function advice() {
    if (hasty) return `${t('Слишком много попыток подряд')}. ${t('Попробую снова через минуту')}`;
    if (!linked) return Date.now() - opened < HOPE ? t('Подключаюсь…') : t('Нет связи. Проверь интернет на телевизоре');
    const { people, host, awaited } = room;
    const { min, max } = current, game = current.about(chosen());
    if (!people.length && gone === 'kick') return t('Владелец той комнаты отключил этот экран');
    if (!people.length && gone && gone !== 'self') return t('Комната того телевизора закрыта');
    if (!people.length && offer()) return t('Прошлая партия не закончена. Её можно продолжить с телефона');
    if (!people.length) return lost ? t('Прошлая партия не открылась') : t('Кто войдёт раньше всех, тот и ведёт: выбирает игру и начинает');
    if (awaited) return t('Ждём владельца: {name}', { name: awaited.name });
    const { name } = people.find((one) => one.id === host) || people[0];
    if (lost || broken) return `${lost ? t('Прошлая партия не открылась') : t('Партия прервалась из-за ошибки')}. ${t('Дальше решает {name}', { name })}`;
    if (people.length < min) return t('{game}. Нужен ещё хотя бы один телефон', { game });
    if (people.length > max) return t('{game}: не больше {n} игроков', { game: current.title(), n: max });
    return t('{game}. Начинает {name} — кнопкой на телефоне', { game, name });
  }

  /** Кубик показывает, сколько вас: на каждого нового подпрыгивает. */
  async function count() {
    const n = room ? room.people.length : 0; // с приставки уже ушли
    if (stage !== 'lobby' || root.hidden || dice.busy || !dice.value || !n || dice.value === n) return;
    await dice.roll(null, Math.min(n, 6));
    count();
  }

  function aim() {
    const rect = spot.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, unit: rect.height * 0.62, far: 11 };
  }

  // ---------- Партия ----------

  /** Показать приглашение или стол. */
  function reveal() {
    const playing = stage === 'game';
    lobby.classList.toggle('away', playing);
    [reminder, exit].forEach((el) => el.classList.toggle('away', !playing));
    Object.keys(tables).forEach((id) => tables[id].place.classList.toggle('away', !playing || id !== current.id));
  }

  function start(saved, from) {
    if (!current.createTable) {
      // Игру выбрали раньше, чем она загрузилась. Попросят ещё раз — ждать будет только последняя просьба.
      const next = current, mine = ++nth;
      hint.textContent = t('Загружаю игру…');
      fetchGame(next).then(() => room && mine === nth && stage === 'lobby' && current === next && start(saved, from), () => renew() || (hint.textContent = t('Не получилось загрузить игру. Проверь интернет')));
      return;
    }
    const play = saved ? reread(current, saved) : null;
    if (saved && !play) {
      room.seat(true, MOST);
      forget();
      return;
    }
    paused = null; // только теперь: пока игра загружалась, страницу могли открыть заново
    stage = 'game';
    options = chosen();
    room.seat(false, MOST);
    dice.finish();
    const guest = from || { q: dice.turn, aim: aim() };
    dice.show(false);
    lay(play, guest);
    changed();
    lookAround();
  }

  /** Накрыть стол. Не вышло, сразу или чуть позже, — партию откладываем. */
  async function lay(saved, from) {
    const mine = ++nth;
    broken = lost = false;
    told = null;
    try {
      table();
      reveal();
      table().people(room.people, room.host);
      await table().start({ players: room.people, options, saved, from });
    } catch (error) {
      console.error(error);
      if (mine === nth) stumble(saved);
    }
  }

  /**
   * Стол сломался. Комната и телефоны остаются на местах, а партию ведущий продолжит с телефона или
   * начнёт другую. saved — с чего её открывали: вдруг сам стол ещё ничего не помнит.
   */
  function stumble(saved) {
    if (!room || stage !== 'game') return;
    broken = true;
    pause(false, saved);
    // Второй раз на том же самом месте: продолжать эту партию незачем.
    const place = paused ? JSON.stringify(paused.play) : '';
    if (place && place === fatal) forget();
    fatal = place;
    hint.textContent = advice();
  }

  /** Снова приглашение: можно войти и новым. */
  async function invite() {
    const back = clear(aim());
    stage = 'lobby';
    sound.mood = 0;
    room.seat(true, MOST);
    reveal();
    changed();
    const { q } = await back;
    if (stage !== 'lobby' || root.hidden) return;
    rest(q);
    showLobby();
  }

  /** Убрать стол и забрать с него кубик. Сломанный прячем как есть: следующий экран всё равно должен открыться. */
  async function clear(home) {
    try {
      return await within(broken ? 1 : STUCK, table().stop(home));
    } catch (error) {
      console.error(error);
      sweep();
      safely(() => view.draw({ dice: [] }));
      return { q: null, aim: home };
    }
  }

  // ---------- Незаконченная партия ----------
  //
  // Все телефоны отключились, на телевизоре нажали стрелку или ведущий вернулся к выбору игры —
  // на экране снова приглашение, а партия ждёт. Вернётся телефон, на котором она так и осталась
  // открыта, — продолжится сама; потом её может продолжить ведущий, кнопкой у себя на телефоне.

  /** Партия на столе, готовая к записи. */
  const record = () => (current.save ? stamp(table().save(), current.save) : table().save());

  /** Лежит ли в записи партия: стол могли и не накрыть. */
  const begun = (play) => Boolean(play && (play.game || play.party));

  /** Прочитать запись о партии; null — она испорчена или от другой версии игры. Большую игру спросим, когда она загрузится. */
  function reread(game, play) {
    const good = game.save ? restore(play, game.save) : play;
    return good && (good.ids || good.party) ? good : null;
  }

  /** Отложить партию play, в которой играли people. self — продолжить её саму, если кто-то вернётся. */
  function hold(play, people, time, self, game = current, rules = options) {
    const board = game.board(play);
    return board && JSON.parse(JSON.stringify({ time, self, game: game.id, options: rules, play, board, people }));
  }

  function pause(self, saved) {
    if (stage !== 'game') return;
    const play = [safely(record), saved].find(begun);
    paused = (play && safely(() => hold(play, room.people.map(({ id, name }) => ({ id, name })), Date.now(), self))) || null;
    invite();
  }

  /** Партия, с которой расстались в прошлый раз. Не та или испорчена — начнём заново, но об этом скажем. */
  function revive(left) {
    if (!left || !begun(left.play)) return null;
    const { play, people, time, self, game: id, options: rules } = left, game = findGame(id);
    try {
      const good = reread(game, play);
      if (game.id === id && number(time) && isCrowd(people) && good) {
        const held = hold(good, people, time, Boolean(self), game, rules || {});
        // Большая игра ещё не загружена. Загрузится — проверим как следует.
        if (held && !game.save) fetchGame(game).then(() => paused === held && !reread(game, play) && forget(), () => {});
        if (!held || listOf(held.board, ({ name, score }) => text(name) && Number.isFinite(score))) return held; // null — уже доиграли
      }
    } catch (e) {
      // Чего-то в записи нет, даже счёта не показать.
    }
    lost = true;
    return null;
  }

  /** Прошлую партию не открыть: больше её не предлагаем, а приглашение об этом скажет. */
  function forget() {
    paused = null;
    lost = true;
    hint.textContent = advice();
    changed();
  }

  function resume() {
    const { game, options: rules, play, people } = paused;
    current = findGame(game);
    options = rules;
    room.gather(people);
    start(play);
  }

  const played = ({ id }) => Boolean(paused) && paused.people.some((one) => one.id === id);
  /** Есть ли что продолжать: хоть у кого-то уже не ноль. */
  const scored = (board) => Boolean(board) && board.some(({ score }) => score);

  /** Вернулись те, у кого партия так и осталась открыта, и никого нового ещё нет. */
  function isBack() {
    const here = room.people.filter(({ on }) => on);
    return Boolean(paused) && paused.self && Date.now() - paused.time < WARM && here.length > 0 && here.every((one) => one.stayed && played(one));
  }

  /** Счёт партии, которую ещё можно продолжить, — для ведущего. Если очков нет, то и жалеть не о чем. */
  function offer() {
    return paused && Date.now() - paused.time < KEEP && scored(paused.board) ? { board: paused.board, game: paused.game } : null;
  }

  /** Есть ли кто на связи: за пустым столом не сидим и пустым экраном не светим. */
  function lookAround() {
    clearTimeout(alone);
    clearTimeout(dozing);
    light(true);
    if (room.people.some(({ on }) => on)) return;
    if (stage === 'game') alone = setTimeout(() => pause(true), room.people.length ? AWAY : 1200);
    dozing = setTimeout(() => light(false), DOZE);
  }

  /** Не гаснуть — ни этому телевизору, ни тем, кто его повторяет. Или, наоборот, можно. */
  function light(on) {
    stayAwake(on, { tv: true });
    if (on === awake) return;
    awake = on;
    tellScreens();
  }

  /** Большой кубик снова лежит на своём месте. */
  function rest(q) {
    if (q) dice.lay(q);
    dice.show(true);
    view.aim(aim());
    dice.redraw();
  }

  // ---------- Полный экран ----------

  const page = document.documentElement;
  const isFull = () => Boolean(document.fullscreenElement || document.webkitFullscreenElement);
  const expand = page.requestFullscreen || page.webkitRequestFullscreen;

  function goFull() {
    if (!expand || isFull()) return;
    const asked = expand.call(page);
    if (asked && asked.catch) asked.catch(() => {});
  }
  /**
   * Звук, как и полный экран, браузер включает только по нажатию — пусть хватит одного. Есть телевизоры, которые гаснут, пока
   * страница не на весь экран, см. awake.js: там об этом говорим прямо, и посреди партии тоже.
   */
  function showFull() {
    const small = Boolean(expand) && !isFull(), { locked } = sound, dims = picky && small;
    const [act, why] = fullKey.children, [code, wait] = reminder.children;
    fullKey.hidden = !small && !locked;
    act.textContent = !locked ? t('На весь экран') : small ? t('Полный экран и звук') : t('Включить звук');
    why.textContent = dims ? t('иначе телевизор погаснет') : '';
    code.hidden = Boolean(arrival) || locked || dims;
    wait.hidden = !code.hidden;
    wait.classList.toggle('fresh', Boolean(arrival));
    wait.textContent = arrival || (dims ? t('Нажми ОК, иначе телевизор погаснет') : t('Звук включит кнопка ОК'));
  }
  sound.watch(() => {
    if (root.hidden) return;
    showFull();
    if (room) room.send();
  });
  lang.watch(() => {
    showFull();
    Object.keys(tables).forEach((id) => safely(() => tables[id].relabel()));
    if (root.hidden || !room) return;
    showDoor();
    showPoll(poll);
    showLobby();
    changed();
  });
  document.addEventListener('fullscreenchange', showFull);
  document.addEventListener('webkitfullscreenchange', showFull);
  showFull();

  // Кнопка OK на пульте или щелчок мимо кнопок тоже разворачивают игру.
  root.addEventListener('click', (event) => {
    if (event.target.closest('.full') || !event.target.closest('a, button')) goFull();
  });
  document.addEventListener('keydown', (event) => {
    if (!root.hidden && event.key === 'Enter' && event.target === document.body) goFull();
  });
  $('.other').addEventListener('click', replace);
  $('.twin').addEventListener('click', askOther);
  elsewhere.addEventListener('click', (event) => event.target.closest('button') && location.reload()); // партия записана: откроется снова и заберёт комнату
  exit.addEventListener('click', () => pause(false));

  // Указатель мыши или пульта прячется, если им не двигать.
  let still = 0;
  const wake = () => {
    page.classList.remove('idle');
    clearTimeout(still);
    if (!root.hidden) still = setTimeout(() => page.classList.add('idle'), 2500);
  };
  root.addEventListener('mousemove', wake);

  return {
    layout() {
      if (root.hidden || !room) return;
      if (stage === 'game') table().layout();
      else {
        view.aim(aim());
        dice.redraw();
      }
    },

    enter(from) {
      root.hidden = false;
      elsewhere.classList.add('away');
      requestAnimationFrame(() => root.classList.remove('away'));
      sound.open();
      sound.music(true);
      sound.mood = 0;
      showFull();
      fetchAll();
      wake();
      const copy = strict && restore(memory.read(SCREEN), COPY);
      if (copy && Date.now() - copy.time < KEEP) {
        // Этот экран повторял другой телевизор. Выключали его или нет — пусть повторяет дальше.
        vacate(false);
        second.join(copy.key);
        return;
      }
      const last = memory.read(PARTY), saved = restore(last, SAVE);
      begin(saved && Date.now() - saved.time < KEEP ? saved : null, from && from.q);
      lost = lost || Boolean(!saved && last && (last.play || last.paused)); // комнату не узнать, а партия в ней была
    },

    async leave(home) {
      root.classList.add('away');
      page.classList.remove('idle');
      stayAwake(false);
      [nagging, alone, dozing].forEach(clearTimeout);
      stageFx.clear();
      second.close();
      screens.close();
      if (room) {
        room.leave();
        room.close(false);
      }
      room = null;
      showPoll(null);
      dice.finish();
      dice.show(false);
      const back = stage === 'game' ? await clear(home) : { q: dice.turn, aim: aim() };
      root.hidden = true;
      return back;
    },

    /** Посреди партии на столе что-то оборвалось: сам он уже не отомрёт. Доигранную чинить незачем. */
    mend: () => (told && told.phase === 'over' ? null : stumble()),
  };
}
