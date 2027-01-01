// Телефон как джойстик: код с телевизора, имя, ожидание остальных, а потом управление
// той игрой, которая идёт на телевизоре (его рисует сама игра).

import { createGuest } from './guest.js';
import { createOwner } from './owner.js';
import { isId } from './room.js';
import { createCheerKeys, smear } from './cheers.js';
import { createHandful } from '../dice/handful.js';
import { LENGTH, spaced } from './code.js';
import { catchUp, fitsCode, fitsKey, roomIn, signs, spell, strict } from './link.js';
import { GAMES, fetchAll, fetchGame, findGame, renew, valuesOf } from '../games.js';
import { checked, memory, number, text } from '../memory.js';
import { stayAwake } from '../awake.js';
import { sound } from '../sound/sound.js';
import { settings } from '../settings.js';
import { safely } from '../safe.js';
import { forgetTyping } from '../undo.js';
import { lang, t, translate } from '../lang.js';

const KEEP = 3 * 60 * 60 * 1000; // столько помним, в какой комнате были…
const FRESH = 60 * 1000; // …и так часто отмечаем, что мы ещё в ней
const NAME = 12;

// Адрес с ?as=2 — это как будто другой телефон: проверить игру можно одному, в соседних вкладках.
const KEY = `pad${new URLSearchParams(location.search).get('as') || ''}`;

// Почему не пускают и что с этим делать.
const REFUSED = {
  busy: () => [t('Партия уже идёт'), t('Как только она закончится, ты войдёшь автоматически. Не закрывай страницу')],
  full: () => [t('Все места заняты'), t('Если кто-то выйдет, ты войдёшь автоматически')],
  closed: () => [t('Вход закрыт'), t('Попроси владельца открыть')],
  slow: () => [t('Слишком много попыток подряд'), t('Попробую снова через минуту')],
  kick: () => [t('Тебя убрали из игры'), t('Войти снова можно по коду с экрана')],
  removed: () => [t('Тебя убрали из игры'), t('Войти снова можно с новым кодом')], // на прежней связи
  ban: () => [t('Владелец закрыл тебе вход'), t('В эту комнату можно войти, только если он снимет запрет')],
  gone: () => [t('Комната закрыта'), t('На телевизоре теперь другой код')],
};

/** Метка браузера: 128 случайных бит. Прав не даёт, но по ней владелец не пустит обратно того, кого забанил. */
const newMark = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');

export function createPad({ view, calm }) {
  const root = document.getElementById('pad');
  root.innerHTML = `
    <header class="bar">
      <button class="icon" data-act="back" data-t-label aria-label="Выйти">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 5 7.5 12l7 7"/></svg>
      </button>
      <p></p>
      <button class="icon" data-act="settings" data-t-label aria-label="Настройки">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8.2h7.6M16.8 8.2H20M4 15.8h3.2M12.4 15.8H20"/><circle cx="14.2" cy="8.2" r="2.6"/><circle cx="9.8" cy="15.8" r="2.6"/></svg>
      </button>
      <button class="icon" data-act="help" data-t-label aria-label="Правила">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.8 9.2a3.3 3.3 0 1 1 4.9 2.9c-1.1.6-1.7 1.3-1.7 2.4M12 18.2v.1"/></svg>
      </button>
    </header>
    <div class="body"></div>`;
  translate(root);
  const [bar, body] = root.children, notes = document.getElementById('notes');
  const alarm = document.createElement('p');
  alarm.className = 'alarm';
  alarm.setAttribute('role', 'status');
  alarm.hidden = true;
  notes.append(alarm);
  const headline = bar.children[1], help = bar.children[3];
  const sheet = document.getElementById('rules');
  const one = createHandful(view, 1, { calm }); // большой кубик улетает с главного экрана и возвращается
  const cheers = createCheerKeys((id) => guest && guest.act({ do: 'cheer', id, light: 1 }));

  // Кто мы и в какой комнате были: код, по которому вошли, и ключ, с которым возвращаться, см. link.js.
  const me = checked({ id: `p${Math.random().toString(36).slice(2, 10)}`, name: '', mark: newMark(), code: '', room: '', pass: '', time: 0 }, memory.read(KEY), {
    id: isId, name: text, mark: (mark) => text(mark) && /^[\w-]{16,64}$/.test(mark), code: (code) => text(code) && fitsCode(code), room: text, pass: text, time: (time) => number(time),
  });
  let guest = null;
  let here = ''; // код, по которому вошли
  let inside = false; // впустили ли нас
  let waiting = ''; // почему пока не пускают; просимся снова сами
  let taken = false; // место открыли в другой вкладке
  let state = null; // последнее, что сказал телевизор
  let page = ''; // какая страница открыта в body
  let chose = false; // ведущий только что выбрал игру: её настройки должны оказаться на виду
  let pads = {}; // джойстики игр, которые уже открывали
  let pad = null;
  let hurt = null; // на каком шаге партии сломался джойстик, см. mend()
  let visit = 0; // меняется при входе и выходе: ушли раньше, чем кубик долетел, — его уже ведёт leave()
  let quiet = false;
  let linked = 0;
  let hits = -1; // какой помидор на телевизоре был последним; −1 — ещё не знаем

  const owner = createOwner({
    notes,
    ask,
    close: () => sheet.close(),
    room: () => (guest ? { guest, me, state } : null),
    redraw: () => settings.refresh(),
  });

  /** Быстрая связь с телевизором для игр на ловкость, см. guest.js. */
  const wire = {
    keys: (keys) => guest && guest.keys(keys),
    now: () => (guest ? guest.now() : Date.now()),
    direct: () => guest && guest.direct(),
  };

  function remember() {
    me.time = Date.now();
    memory.write(KEY, me);
  }

  /** Этой комнаты для нас больше нет. Имя и метка остаются. */
  function forget() {
    Object.assign(me, { code: '', room: '', pass: '' });
    remember();
  }

  function title(text, hot = false) {
    headline.textContent = text;
    headline.classList.remove('code');
    bar.classList.toggle('hot', hot);
  }

  /** Код комнаты наверху: его диктуют другу или копируют. Скрытый видит только владелец. */
  function titleCode(code = (guest.door && guest.door.code) || state.code) {
    title(code ? spaced(code) : t('Код скрыт'));
    headline.classList.toggle('code', Boolean(code));
  }

  /** Сменить страницу; html не трогаем, если она уже открыта. */
  function turn(name, html = '') {
    if (page === name) return false;
    closePad();
    page = name;
    root.dataset.page = name;
    body.hidden = false;
    body.innerHTML = html;
    forgetTyping();
    help.classList.toggle('off', name !== 'lobby');
    return true;
  }

  // ---------- Вход ----------

  function showCode(message = '') {
    turn('');
    title(t('Телевизор'));
    const recent = me.code && fitsKey(me) && Date.now() - me.time < KEEP;
    turn('code', `
      <h1>${t('Введи код с телевизора')}</h1>
      <label class="digits">
        <input inputmode="none" autocomplete="off" autocorrect="off" autocapitalize="characters" spellcheck="false" aria-label="${t('Код из шести знаков')}">
        ${'<b class="tile"></b>'.repeat(LENGTH)}
      </label>
      <p class="message" role="status"></p>
      <div class="code-keys">
        ${signs.split('').map((sign) => `<button class="key" data-sign="${sign}"><b>${sign}</b></button>`).join('')}
        <button class="key wipe"><b>${t('Стереть')}</b></button>
      </div>
      <button class="key back-in"${recent ? '' : ' hidden'}><b>${t('Вернуться в игру')}</b></button>
      <p class="advice">${t('Открой на телевизоре {address} — там появятся код и картинка для камеры', { address: `<b>${location.host + location.pathname.replace(/\/$/, '')}</b>` })}</p>
      <p class="advice"><a href="#tv">${t('Этот экран и есть большой')}</a></p>`);
    const input = body.querySelector('input'), cells = body.querySelectorAll('.digits b'), note = body.querySelector('.message');
    let typed = '';
    /** Набрали ещё знак, вставили код или всю ссылку. */
    const type = (text) => {
      const { code, ticket, odd } = spell(text);
      typed = input.value = code;
      cells.forEach((cell, i) => {
        cell.textContent = code[i] || '';
        cell.classList.toggle('full', Boolean(code[i]));
      });
      note.textContent = odd ? t('Знака «{sign}» в кодах не бывает. Сверь с экраном', { sign: odd }) : '';
      if (code.length < LENGTH) return;
      input.blur();
      location.hash = `#${code}${ticket && `.${ticket}`}`;
    };
    note.textContent = message;
    input.addEventListener('input', () => type(input.value));
    body.querySelector('.code-keys').addEventListener('click', (event) => {
      const key = event.target.closest('button');
      if (key) type(key.dataset.sign ? typed + key.dataset.sign : typed.slice(0, -1));
    });
    body.querySelector('.back-in').addEventListener('click', () => (location.hash = `#${me.code}`));
  }

  // На компьютере код можно и набрать, и вставить клавишами: ловит их невидимое поле поверх плиток.
  document.addEventListener('keydown', ({ key, code, target, ctrlKey, metaKey, altKey }) => {
    if (root.hidden || page !== 'code' || altKey || target.tagName === 'INPUT') return;
    if (ctrlKey || metaKey ? code === 'KeyV' : key === 'Backspace' || /^\S$/.test(key)) body.querySelector('.digits input').focus();
  });

  /** Имя спрашиваем, когда уже впустили: вдруг в эту комнату и нельзя. */
  function showName() {
    titleCode(here);
    if (!turn('name', `
      <h1>${t('Как тебя зовут?')}</h1>
      <form>
        <input class="field-name" maxlength="${NAME}" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="go" aria-label="${t('Имя')}">
        <button class="key white"><b>${t('Войти')}</b></button>
      </form>`)) return;
    const input = body.querySelector('input');
    const button = body.querySelector('button');
    const check = () => (button.disabled = !input.value.trim());
    input.addEventListener('input', check);
    check();
    body.querySelector('form').addEventListener('submit', (event) => {
      event.preventDefault();
      if (!input.value.trim()) return;
      me.name = input.value.trim();
      input.blur();
      scrollTo(0, 0);
      remember();
      if (guest) guest.rename(me.name);
      else join({ code: here });
      render();
    });
    input.focus();
  }

  /** Войти по коду. Кто здесь уже был, возвращается на своё место: у него есть пропуск. */
  function join({ code, ticket = '' }) {
    drop();
    here = code;
    if (!strict && !me.name) {
      showName(); // прежняя связь впускает только с именем
      return;
    }
    const own = strict && fitsKey(me) ? { room: me.room, pass: me.pass, id: me.id } : null;
    const key = !strict ? { code, id: me.id } : own && me.code === code ? own : Object.assign({ code, ticket, mark: me.mark }, own);
    fetchAll();
    guest = createGuest({
      key,
      name: me.name,
      onTell: (note) => pad && pad.tell && pad.tell(note),
      onRoom(seat) {
        inside = true;
        waiting = '';
        Object.assign(me, { code }, seat);
        remember();
        history.replaceState(null, '', `#${code}`); // билет в адресе больше не нужен: пусть не уйдёт никому вместе со ссылкой
        render();
      },
      onOwner(next) {
        owner.onOwner(next);
        owner.offer();
        render();
      },
      onDoor() {
        settings.refresh();
        owner.offer();
        render();
      },
      onOrphan: owner.offer,
      onVote: owner.onVote,
      onReply: owner.onReply,
      onNews: owner.onNews,
      onWait(why) {
        waiting = why;
        render();
      },
      onEnd(why) {
        if (why === 'old') renew();
        else if (why === 'taken') {
          taken = true;
          render();
        } else part(why, { code, ticket });
      },
      onState(next) {
        state = next;
        catchUp(state.v);
        if (Date.now() - me.time > FRESH) remember(); // игра идёт долго, а помним мы комнату не вечно
        render();
        settings.refresh();
        owner.look();
        // В тебя попали помидором: он долетает и до телефона.
        if (!next.hit) return;
        if (hits >= 0 && next.hit.n !== hits && next.hit.to === me.id) smear();
        hits = next.hit.n;
      },
      onQuiet(now) {
        quiet = now;
        render();
      },
      onLink(n) {
        linked = n;
        if (n) waiting = '';
        else owner.onVote({ end: 'off' }); // вернётся связь — сервер расскажет заново, если ещё голосуют
        render();
      },
    });
    render();
  }

  /** Сюда больше нельзя: комнаты нет, или владелец нас убрал. */
  function part(why, door) {
    drop();
    forget();
    if (why === 'pass') {
      join(door); // сервер нас не помнит: входим как новый игрок
      return;
    }
    history.replaceState(null, '', '#pad'); // сами обратно не просимся
    if (REFUSED[why]) showRefused(why);
    else showCode(t('Комнаты с таким кодом нет. Сверь с экраном'));
  }

  /** Разорвать связь с телевизором. Забываем её раньше, чем закрываем: последние её вести нас уже не касаются. */
  function drop() {
    const old = guest;
    guest = null;
    if (old) {
      old.close();
      settings.close(); // и в листах то, чего больше нет
      if (sheet.open) sheet.close();
    }
    state = null;
    inside = taken = quiet = false;
    waiting = '';
    linked = 0;
    hits = -1;
    alarm.hidden = true;
    owner.clear();
  }

  // ---------- Что показать ----------

  function render() {
    if (!guest) return;
    alarm.hidden = !quiet || !state || taken;
    alarm.textContent = linked ? t('Телевизор не отвечает. Жду…') : t('Нет интернета. Жду…');
    if (taken) {
      showTaken();
      return;
    }
    if (waiting) {
      showRefused(waiting);
      return;
    }
    if (inside && !me.name) {
      showName();
      return;
    }
    if (!state) {
      showSearch();
      return;
    }
    const mine = state.people.find((person) => person.id === me.id);
    const why = (state.out || {})[me.id];
    if (!mine) {
      if (REFUSED[why]) showRefused(why);
      else showSearch();
      return;
    }
    if (state.stage === 'lobby') showLobby(mine);
    else showGame(mine);
  }

  function showSearch() {
    titleCode(here);
    turn('search', `
      <h1></h1>
      <p class="advice"></p>
      <button class="key"><b>${t('Ввести другой код')}</b></button>`);
    const [h1, p, button] = body.children;
    h1.textContent = quiet ? t('Телевизор не отвечает') : t('Ищу телевизор…');
    p.textContent = !quiet || (linked && strict) ? '' : linked
      ? t('Комнаты с таким кодом нет. Сверь с экраном')
      : t('Похоже, у телефона нет интернета');
    button.hidden = !quiet;
    button.onclick = again;
  }

  function again() {
    drop();
    history.replaceState(null, '', '#pad');
    showCode();
  }

  /** Место открыли в другой вкладке или на другом телефоне: не отбираем его, пока не попросят. */
  function showTaken() {
    titleCode(here);
    if (!turn('taken', `
      <h1>${t('Игра открыта в другом месте')}</h1>
      <button class="key white"><b>${t('Играть здесь')}</b></button>`)) return;
    body.querySelector('button').onclick = () => {
      taken = false;
      guest.back();
      render();
    };
  }

  function showRefused(why) {
    const [what, later] = REFUSED[why]();
    if (why === 'gone') title(t('Телевизор'));
    else titleCode(here);
    turn(`refused-${why}`, `
      <h1>${what}</h1>
      <p class="advice">${later}</p>
      <button class="key"><b>${t('Ввести другой код')}</b></button>`);
    body.querySelector('button').onclick = again;
  }

  /** Изменилось ли то, что показано в el? Если нет, не трогаем: иначе кнопка исчезнет прямо под пальцем. */
  function fresh(el, shows) {
    const changed = el.shows !== shows;
    el.shows = shows;
    return changed;
  }

  /** Все в сборе? Имя, соседи, а у ведущего ещё правила и кнопка «Начать». */
  function showLobby(mine) {
    const game = findGame(state.game);
    const host = guest.owner.id === me.id;
    titleCode();
    if (turn('lobby', `
      <div class="seat tile turn me"><input class="name" maxlength="${NAME}" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="done" aria-label="${t('Имя')}"></div>
      <p class="advice">${t('Имя можно поменять')}</p>
      <ul class="crew"></ul>
      <div class="paused" hidden><p><b></b><span></span></p><button class="key citron"><b>${t('Продолжить')}</b></button></div>
      <div class="settings"></div>
      <div class="launch">
        <p class="message" role="status"></p>
        <button class="key white start"><b>${t('Начать')}</b></button>
      </div>`)) {
      chose = false;
      cheers.hidden = false;
      const input = body.querySelector('.name');
      input.addEventListener('change', () => {
        me.name = input.value.trim() || me.name;
        input.value = me.name;
        remember();
        guest.rename(me.name);
      });
      input.addEventListener('keydown', (event) => event.key === 'Enter' && input.blur());
      input.addEventListener('blur', () => scrollTo(0, 0));
      body.querySelector('.start').addEventListener('click', () => guest.act({ do: 'start' }));
      body.querySelector('.paused .key').addEventListener('click', () => guest.act({ do: 'resume' }));
      body.querySelector('.settings').addEventListener('click', (event) => {
        const button = event.target.closest('button');
        if (!button) return;
        const { game: id, key, value } = button.dataset;
        chose = Boolean(id) && id !== state.game;
        guest.act(id ? { do: 'game', id } : { do: 'set', key, value: Number(value) });
      });
      body.querySelector('.crew').addEventListener('click', (event) => {
        const button = event.target.closest('[data-person]');
        if (!button) return;
        const { person: id } = button.dataset;
        if (strict) owner.openPlayer(id);
        else guest.order('kick', { id });
      });
    }

    const input = body.querySelector('.name');
    if (document.activeElement !== input) input.value = mine.name;

    const crew = body.querySelector('.crew'), others = state.people.filter((person) => person.id !== me.id);
    if (fresh(crew, JSON.stringify([host, others.map(({ id, name, on }) => [id, name, on])]))) {
      crew.textContent = '';
      others.forEach((person) => {
        const li = document.createElement('li');
        li.className = `seat tile${person.on ? '' : ' lost'}`;
        li.innerHTML = `<b class="name"></b>${host ? `<button><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${strict ? 'M5.5 12h.01M12 12h.01M18.5 12h.01' : 'M7 7l10 10M17 7 7 17'}"/></svg></button>` : ''}`;
        li.children[0].textContent = person.name;
        if (host) {
          li.children[1].dataset.person = person.id;
          li.children[1].setAttribute('aria-label', strict ? person.name : t('Убрать: {name}', { name: person.name }));
        }
        crew.append(li);
      });
    }

    // Прошлую партию не доиграли: ведущий, который в ней был, может её вернуть.
    const board = (state.paused && state.paused.board) || [];
    const paused = body.querySelector('.paused'), [about, scores] = paused.children[0].children;
    paused.hidden = !host || !board.some(({ id }) => id === me.id);
    if (board.length) {
      const left = findGame(state.paused.game);
      about.textContent = t('Незаконченная партия');
      scores.textContent = board.map(({ name, score }) => `${name} ${left.print(score)}`.replace(/ /g, '\u00a0')).join(' · ');
    }

    const settings = body.querySelector('.settings'), total = state.people.length;
    const rows = !host ? '' : `
      <div class="choice wide" role="group" aria-label="${t('Мини-игры')}">
        ${GAMES.map(({ id, title: name, players }) => `<button class="key" data-game="${id}" aria-pressed="${id === game.id}"><b>${name()}</b><span>${players()}</span></button>`).join('')}
      </div>
      ${game.options.map((option) => [option, valuesOf(option, total)]).map(([{ key, title: ask, hint, named, print = String }, values]) => `
      <p>${ask()}</p>
      <div class="choice${named ? ' named' : ''}" role="group" aria-label="${ask()}">
        ${values.map((value) => `<button class="key" data-key="${key}" data-value="${value}" aria-pressed="${state.options[key] === value}"><b>${print(value)}</b>${hint ? `<span>${hint(value, total)}</span>` : ''}</button>`).join('')}
      </div>`).join('')}`;
    const redrawn = fresh(settings, rows);
    if (redrawn) settings.innerHTML = rows;

    // Ведущему нужна под рукой кнопка «Начать», а остальным под надписью — реакции.
    const launch = body.querySelector('.launch'), below = host ? launch : null;
    launch.classList.toggle('mine', host);
    if (cheers.parentNode !== body || cheers.nextElementSibling !== below) body.insertBefore(cheers, below);

    const enough = total >= game.min, many = total > game.max;
    const leader = state.people.find((person) => person.id === guest.owner.id);
    body.querySelector('.message').textContent = !enough
      ? t('Ждём ещё хотя бы один телефон')
      : many ? t('{game}: не больше {n} игроков', { game: game.title(), n: game.max })
        : host || !leader ? '' : guest.owner.wait ? t('Ждём владельца: {name}', { name: leader.name }) : t('Начинает {name}. Смотри на телевизор', { name: leader.name });
    const start = body.querySelector('.start');
    start.hidden = !host;
    start.disabled = !enough || many;

    // Выбрали игру, а её настройки ушли под «Начать»: поднимаем их на вид.
    if (!redrawn || !chose) return;
    chose = false;
    const hidden = settings.getBoundingClientRect().bottom + parseFloat(getComputedStyle(launch).marginTop) - launch.getBoundingClientRect().top;
    if (hidden > 0) body.scrollTop += hidden;
  }

  function showGame(mine) {
    const game = findGame(state.game);
    if (!state.play) return; // стол ещё не накрыт
    if (!game.createPad) {
      fetchGame(game).then(() => guest && state && render(), () => renew() || setTimeout(() => guest && render(), 3000));
      return;
    }
    if (page === 'broken' && hurt === state.play.step) return;
    try {
      if (page !== 'game') openPad(game);
      pad.render({ play: state.play, me: mine, host: guest.owner.id, people: state.people, waiting: guest.waiting });
    } catch (error) {
      console.error(error);
      mend();
    }
  }

  function openPad(game) {
    turn('game');
    body.hidden = true;
    help.classList.remove('off');
    if (!pads[game.id]) {
      const place = document.createElement('section');
      place.className = `play ${game.id}-pad`;
      root.append(place);
      const act = (what) => guest && guest.act(what);
      const top = (text, hot) => pad && pad.place === place && title(text, hot); // закрываясь, джойстик наверху ничего не меняет
      try {
        pads[game.id] = Object.assign(game.createPad({ view, calm, root: place, act, wire, cheers, headline: top }), { place });
      } catch (error) {
        place.remove();
        throw error;
      }
    }
    pad = pads[game.id];
    pad.place.hidden = false;
    if (pad.start) pad.start();
    pad.layout();
  }

  function closePad() {
    if (!pad) return;
    const old = pad;
    pad = null;
    safely(() => old.stop());
    old.place.hidden = true;
  }

  /**
   * Джойстик сломался: собираем его заново. Не помогло — так и говорим, а на следующем шаге партии
   * пробуем ещё раз. Партия тем временем идёт дальше.
   */
  function mend() {
    if (!guest || !state || !state.play) return;
    const again = hurt !== state.play.step;
    hurt = state.play.step;
    closePad();
    page = '';
    if (again) {
      render();
      return;
    }
    title(findGame(state.game).title());
    turn('broken', `
      <h1>${t('Джойстик сломался')}</h1>
      <p class="advice">${t('Партия идёт дальше. Открой страницу заново — и вернёшься на своё место')}</p>
      <button class="key white"><b>${t('Открыть заново')}</b></button>`);
    help.classList.remove('off');
    body.querySelector('button').onclick = () => location.reload();
  }

  // ---------- Верхние кнопки ----------

  /** Лист снизу: html и кнопки [надпись, что сделать, белая ли]. */
  function ask(html, buttons) {
    sheet.innerHTML = `${html}<div class="actions"></div>`;
    const actions = sheet.lastElementChild;
    buttons.forEach(([text, run, white]) => {
      const button = document.createElement('button');
      button.className = `key${white ? ' white' : ''}`;
      button.innerHTML = `<b>${text}</b>`;
      button.addEventListener('click', () => {
        if (!run || run(button) !== false) sheet.close();
      });
      actions.append(button);
    });
    sheet.onclick = (event) => event.target === sheet && sheet.close();
    sheet.showModal();
    sheet.scrollTop = 0;
    return sheet;
  }

  /** Владелец отсюда же настраивает звук и язык телевизора. Права могут и перейти, пока лист открыт. */
  function openSettings() {
    const leads = () => guest && state && state.sound && guest.owner.id === me.id;
    // Не ждём ответа телевизора, чтобы кнопка переключилась сразу.
    const turnSound = (key, value) => {
      state.sound.on[key] = value;
      guest.act({ do: 'sound', key, value });
    };
    const speak = (id) => {
      state.lang = id;
      guest.act({ do: 'lang', id });
    };
    settings.open({ pad: true, room: owner.items, tv: () => (leads() ? Object.assign({ turn: turnSound, speak, lang: state.lang }, state.sound) : null) });
  }

  function goHome() {
    if (guest && state) guest.leave();
    location.hash = '';
  }

  /** Идёт ли партия: хоть с джойстиком, хоть со сломанным. */
  const playing = () => page === 'game' || page === 'broken';

  /**
   * Стрелка «назад». Участник посреди партии уходит один, а владелец решает и за всех: вернуться к выбору игры или закрыть
   * комнату. За столом больше никого — спрашивать не о чем.
   */
  function openExit() {
    const inside = playing(), leads = Boolean(guest && state) && guest.owner.id === me.id, crowd = leads && state.people.length > 1;
    if (!inside && !crowd) {
      goHome();
      return;
    }
    if (!leads) {
      ask(
        `<h2>${t('Выйти из игры?')}</h2><p>${t('Остальные доиграют без тебя. Вернуться можно с этого же телефона')}</p>`,
        [[t('Выйти'), () => goHome()], [t('Остаться'), null, true]]
      );
      return;
    }
    const act = (what) => () => guest && guest.act({ do: what }), lost = state.paused || (inside && state.play && state.play.phase !== 'over');
    const shut = () => ask(
      `<h2>${t('Закрыть комнату?')}</h2><p>${t('Все выйдут, а на телевизоре появится новый код')}${lost ? `. ${t('Незаконченная партия пропадёт')}` : ''}</p>`,
      [[t('Закрыть'), act('close')], [t('Отмена'), null, true]]
    );
    owner.openList(t('Что дальше?'), [].concat(
      inside ? [[t('К выбору игры'), state.stays ? t('эту партию можно будет продолжить') : t('все останутся за столом'), act('lobby')]] : [],
      [[t('Закрыть комнату'), t('все выйдут, код сменится'), shut]],
      crowd ? [[t('Выйти без остальных'), t('комнатой будет управлять другой'), goHome]] : []
    ), t('Остаться'), true);
  }

  bar.addEventListener('click', (event) => {
    const button = event.target.closest('[data-act]');
    if (!button) return;
    if (button.dataset.act === 'settings') openSettings();
    else if (button.dataset.act === 'help') {
      ask(findGame(state.game).rules(state.options, playing() ? state.play : null), [[t('Понятно'), null, true]]);
    } else openExit();
  });

  /** Куда ведёт адрес: сразу в комнату или к вводу кода. */
  function follow() {
    const found = roomIn(location.hash);
    if (!found) {
      drop();
      showCode();
    } else if (!guest || here !== found.code) join(found);
  }

  // Сменился язык: всё, что на экране, пишем заново.
  lang.watch(() => {
    if (root.hidden) return;
    if (page !== 'game') page = '';
    if (!guest) {
      follow();
      return;
    }
    guest.hello();
    render();
    if (pad) pad.relabel();
  });

  return {
    follow,
    mend: () => pad && mend(),

    layout() {
      if (pad) pad.layout();
    },

    async enter(from) {
      root.hidden = false;
      requestAnimationFrame(() => root.classList.remove('away'));
      stayAwake(true);
      sound.music(false); // музыка играет на телевизоре
      page = '';
      follow();
      if (!from || !from.q || pad) return;
      // Большой кубик улетает вверх, к телевизору.
      view.aim(from.aim);
      one.put(0, { x: 0, z: 0, q: from.q });
      one.show(true);
      const mine = ++visit;
      await one.fly(0, { x: 0, z: view.spotAt(from.aim.x, -160).z - 2 }, { time: 0.45, height: 2, twirl: 1 });
      if (mine !== visit) return;
      one.show(false);
      if (!pad) view.draw({ dice: [] });
    },

    /** Кубик возвращается сверху на главный экран. */
    async leave(home) {
      visit++;
      root.classList.add('away');
      if (sheet.open) sheet.close();
      stayAwake(false);
      closePad();
      drop();
      page = '';
      view.aim(home);
      one.put(0, { x: 0, z: view.spotAt(home.x, -160).z - 2, value: 1 + Math.floor(Math.random() * 6) });
      one.show(true);
      await one.fly(0, { x: 0, z: 0, angle: 12 - Math.random() * 24 }, { time: 0.5, height: 2, twirl: 1 });
      one.show(false);
      root.hidden = true;
      return { q: one.turn(0), aim: home };
    },
  };
}
