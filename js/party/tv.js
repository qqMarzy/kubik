// Экран телевизора: сначала приглашение — QR-код, цифры и кто уже вошёл, — потом стол
// выбранной игры. Пульт не нужен: всё остальное нажимают на телефонах.

import { createDice } from '../dice/dice.js';
import { createRoom, isCrowd, isRoom } from './room.js';
import { createCheerStage, isCheer } from './cheers.js';
import { qrPicture } from './qr.js';
import { GAMES, MOST, fetchAll, fetchGame, findGame, renew, settled, valuesOf } from '../games.js';
import { listOf, memory, number, restore, stamp, text } from '../memory.js';
import { stayAwake } from '../awake.js';
import { sound } from '../sound/sound.js';
import { safely, sweep, within } from '../safe.js';
import { catchUp } from './link.js';
import { lang, t, translate } from '../lang.js';

const KEEP = 3 * 60 * 60 * 1000; // столько помним комнату и незаконченную партию: телевизор могли выключить
const HOPE = 12000; // столько ждём связи, прежде чем жаловаться
const AWAY = 20000; // столько за столом нет ни одного телефона на связи — возвращаемся к приглашению
const WARM = 15 * 60 * 1000; // столько партия ждёт телефоны, на которых осталась открыта, и продолжается сама
const STUCK = 3; // секунд: дольше стол не убирается — значит, застрял
const DOZE = 10 * 60 * 1000; // столько на приглашение никто не отвечает — телевизору можно погаснуть

/**
 * Как выглядит запись о комнате, см. restore() в memory.js. У партии, которая лежит в ней, номер свой: не
 * подойдёт она — комната и её код всё равно останутся.
 */
const SAVE = {
  version: 1,
  fits: ({ time, room, stage, game }) => number(time) && isRoom(room) && ['lobby', 'game'].includes(stage) && text(game),
};

const spaced = (code) => `${code.slice(0, 3)} ${code.slice(3)}`;

export function createTv({ view, calm }) {
  const root = document.getElementById('tv');
  const address = (location.host + location.pathname).replace(/\/(index\.html)?$/, '');
  root.innerHTML = `
    <section class="lobby">
      <a class="icon back" href="#" data-t-label aria-label="На главный экран">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 5 7.5 12l7 7"/></svg>
      </a>
      <button class="key full"><b></b></button>
      <div class="qr tile"></div>
      <div class="how">
        <h1 data-t>Подключай телефон</h1>
        <p data-t>Наведи камеру на код или открой</p>
        <p><b>${address}</b></p>
        <p data-t>нажми «Телевизор» и введи цифры:</p>
        <div class="digits"></div>
        <button class="other" data-t>Другой код</button>
      </div>
      <div class="spot"></div>
      <ol class="guests"></ol>
      <p class="hint" role="status"></p>
    </section>
    <button class="icon exit away" data-t-label aria-label="К QR-коду">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 5 7.5 12l7 7"/></svg>
    </button>
    <p class="reminder"><span><span data-t>Код комнаты</span> <b></b></span><span data-t hidden>Звук включит кнопка ОК</span></p>`;
  translate(root);
  const $ = (selector) => root.querySelector(selector);
  const lobby = $('.lobby'), guests = $('.guests'), hint = $('.hint'), digits = $('.digits'), spot = $('.spot');
  const fullKey = $('.full'), reminder = $('.reminder'), exit = $('.exit');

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
  let opened = 0; // когда открыли комнату
  let nagging = 0;
  let known = []; // чьи плитки уже показаны
  const stageFx = createCheerStage();
  let hit = { n: 0, to: '' }; // последний помидор: какой по счёту и в кого попал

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
        showLobby();
      },
      compose: () => ({
        stage,
        game: current.id,
        options: chosen(),
        play: stage === 'game' ? news() : null,
        sound: { on: sound.on, locked: sound.locked },
        lang: lang.id,
        paused: offer(),
        hit,
      }),
    });
    room.seat(true, MOST);
    $('.qr').innerHTML = qrPicture(`${location.origin}${location.pathname}#${room.code}`);
    translate($('.qr'));
    digits.innerHTML = room.code.split('').map((d) => `<b class="tile">${d}</b>`).join('');
    reminder.querySelector('b').textContent = spaced(room.code);
    clearTimeout(nagging);
    nagging = setTimeout(showLobby, HOPE);
    showLobby();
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
    return told;
  }

  function changed() {
    if (!room) return;
    safely(() => memory.write('party', stamp({
      time: Date.now(),
      room: room.save(),
      stage,
      game: current.id,
      options,
      lang: lang.id,
      play: stage === 'game' ? record() : null,
      paused,
    }, SAVE)));
    room.send();
  }

  function onPeople() {
    if (stage === 'lobby' && isBack()) resume();
    lookAround();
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
    if (what.do === 'leave') room.remove(person.id, false);
    else if (what.do === 'kick' && host && waiting && room.people.some(({ id }) => id === what.id)) room.remove(what.id, true);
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
    else if (what.do === 'lobby' && host && !waiting) finish();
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
    if (!linked) return Date.now() - opened < HOPE ? t('Подключаюсь…') : t('Нет связи. Проверь интернет на телевизоре');
    const { people, host } = room;
    const { min, max } = current, game = current.about(chosen());
    if (!people.length && offer()) return t('Прошлая партия не закончена. Её можно продолжить с телефона');
    if (!people.length) return lost ? t('Прошлая партия не открылась') : t('Кто войдёт раньше всех, тот и ведёт: выбирает игру и начинает');
    if (lost || broken) return `${lost ? t('Прошлая партия не открылась') : t('Партия прервалась из-за ошибки')}. ${t('Дальше решает {name}', { name: people.find((one) => one.id === host).name })}`;
    if (people.length < min) return t('{game}. Нужен ещё хотя бы один телефон', { game });
    if (people.length > max) return t('{game}: не больше {n} игроков', { game: current.title(), n: max });
    return t('{game}. Начинает {name} — кнопкой на телефоне', { game, name: people.find((one) => one.id === host).name });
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

  /** Партия закончена. */
  function finish() {
    paused = null;
    invite();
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
  // Все телефоны отключились или на телевизоре нажали стрелку — на экране снова
  // приглашение, а партия ждёт. Вернётся телефон, на котором она так и осталась открыта, —
  // продолжится сама; потом её может продолжить ведущий, кнопкой у себя на телефоне.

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

  /** Вернулись те, у кого партия так и осталась открыта, и никого нового ещё нет. */
  function isBack() {
    const here = room.people.filter(({ on }) => on);
    return Boolean(paused) && paused.self && Date.now() - paused.time < WARM && here.length > 0 && here.every((one) => one.stayed && played(one));
  }

  /** Счёт партии, которую ещё можно продолжить, — для ведущего. Если очков нет, то и жалеть не о чем. */
  function offer() {
    return paused && Date.now() - paused.time < KEEP && paused.board.some(({ score }) => score) ? { board: paused.board, game: paused.game } : null;
  }

  /** Есть ли кто на связи: за пустым столом не сидим и пустым экраном не светим. */
  function lookAround() {
    clearTimeout(alone);
    clearTimeout(dozing);
    stayAwake(true, { tv: true });
    if (room.people.some(({ on }) => on)) return;
    if (stage === 'game') alone = setTimeout(() => pause(true), room.people.length ? AWAY : 1200);
    dozing = setTimeout(() => stayAwake(false), DOZE);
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
  /** Звук, как и полный экран, браузер включает только по нажатию — пусть хватит одного. */
  function showFull() {
    const small = Boolean(expand) && !isFull(), { locked } = sound;
    fullKey.hidden = !small && !locked;
    fullKey.children[0].textContent = !locked ? t('На весь экран') : small ? t('Полный экран и звук') : t('Включить звук');
    const [code, wait] = reminder.children;
    code.hidden = locked;
    wait.hidden = !locked;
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
  $('.other').addEventListener('click', () => {
    room.close(true);
    memory.write('party', null);
    open(null);
  });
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
      requestAnimationFrame(() => root.classList.remove('away'));
      sound.open();
      sound.music(true);
      showFull();
      fetchAll();
      const last = memory.read('party'), saved = restore(last, SAVE);
      if (saved && saved.lang && !lang.chosen) lang.use(saved.lang);
      try {
        open(saved && Date.now() - saved.time < KEEP ? saved : null);
      } catch (error) {
        // С такой записью комнату не открыть. Открываем новую, иначе на экране не будет даже QR-кода.
        console.error(error);
        if (room) room.close(false);
        open(null);
      }
      lost = lost || Boolean(!saved && last && (last.play || last.paused)); // комнату не узнать, а партия в ней была
      lookAround();
      wake();
      reveal();
      rest(from && from.q);
      if (dice.value) count();
      else dice.roll().then(count); // первый раз кубик падает сам
    },

    async leave(home) {
      root.classList.add('away');
      page.classList.remove('idle');
      stayAwake(false);
      [nagging, alone, dozing].forEach(clearTimeout);
      stageFx.clear();
      if (room) room.close(false);
      room = null;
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
