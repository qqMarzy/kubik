// Дополнительный телевизор: набрать код другого, показывать его картинку и ждать, если он пропал. Игру этот экран не ведёт и
// ничего в ней не решает. Что делать, когда его отключили или владелец назначил его основным, знает tv.js.

import { createLink, fitsCode, signs, spell } from './link.js';
import { LENGTH } from './code.js';
import { createScreen } from './screen.js';
import { picky, stayAwake } from '../awake.js';
import { memory } from '../memory.js';
import { t, translate } from '../lang.js';

const BEAT = 4000; // мс: так часто говорим основному, что уже показали
const AGAIN = 1500; // картинка сбилась — просим новую не чаще этого
const BLINK = 2500; // связь часто пропадает на мгновение, столько об этом молчим
const DOZE = 60 * 60 * 1000; // столько основного нет на связи, или за ним никто не играет, — экрану можно погаснуть

const REFUSED = {
  none: () => t('Комнаты с таким кодом нет. Сверь с экраном'),
  closed: () => `${t('Вход закрыт')}. ${t('Попроси владельца открыть')}`,
  full: () => t('Все места заняты'),
  slow: () => `${t('Слишком много попыток подряд')}. ${t('Попробую снова через минуту')}`,
  ban: () => t('Владелец закрыл тебе вход'),
};

/** Метка браузера нужна серверу только для банов: забаненный телефон экраном сюда тоже не войдёт, см. pad.js. */
const mark = () => (memory.read('pad') || {}).mark || Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');

/**
 * place — страница телевизора; tv() — телевизор ли это; isFull() и goFull() — полный экран;
 * onJoin(ключ) — нас впустили: ключ запомнить, он нужен и после перезагрузки;
 * onTell(что)  — что рассказал о партии основной телевизор, см. tell() в mirror.js;
 * onLead(ключ) — владелец назначил этот экран основным; onLeave(почему) — мы больше не экран: 'self' — ушли сами,
 *                'kick' — нас отключили, 'gone' — комнату закрыли, 'taken' — её открыли в другой вкладке, 'old' — страница устарела.
 */
export function createSecond({ place, tv, calm, isFull, goFull, onJoin, onTell, onLead, onLeave }) {
  const panel = document.createElement('section'), show = document.createElement('section');
  panel.className = 'join away';
  panel.innerHTML = `
    <button class="icon back" data-t-label aria-label="Назад">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 5 7.5 12l7 7"/></svg>
    </button>
    <div class="join-text">
      <h1 data-t>Повторять другой телевизор</h1>
      <p data-t>Набери код с его экрана: стрелки и «ОК» на пульте</p>
      <div class="typed">${'<b class="tile"></b>'.repeat(LENGTH)}</div>
      <p class="message" role="status"></p>
    </div>
    <div class="signs">
      ${signs.split('').map((sign) => `<button class="key" data-sign="${sign}"><b>${sign}</b></button>`).join('')}
      <button class="key wipe"><b data-t>Стереть</b></button>
    </div>`;
  show.className = 'second away';
  show.innerHTML = `
    <button class="icon exit" data-t-label aria-label="Назад">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 5 7.5 12l7 7"/></svg>
    </button>
    <p class="ballot" role="status" hidden></p>`;
  place.append(panel, show);
  [panel, show].forEach((el) => translate(el));
  const cells = panel.querySelectorAll('.typed b'), note = panel.querySelector('.message'), keys = Array.from(panel.querySelectorAll('button'));
  const line = show.querySelector('.ballot');

  let typed = '';
  let link = null;
  let screen = null; // показывает картинку; null — нас ещё не впустили
  let key = null;
  let told = 0; // какой кусок мы подтвердили последним
  let asked = 0; // когда просили картинку целиком
  let linked = 0;
  let main = 0; // когда пропал основной телевизор; 0 — он на связи
  let cut = 0; // и когда пропала связь у нас
  let quiet = 0; // с какого времени экрану можно гаснуть; 0 — играют
  let beats = [];

  // ---------- Код с пульта ----------

  function write(code) {
    typed = code;
    cells.forEach((cell, i) => {
      cell.textContent = code[i] || '';
      cell.classList.toggle('full', Boolean(code[i]));
    });
  }

  function type(sign) {
    if (link) stop(); // набирают другой, а прежний ещё проверяется
    note.textContent = '';
    const { code, odd } = spell(typed + sign);
    if (odd) note.textContent = t('Знака «{sign}» в кодах не бывает. Сверь с экраном', { sign: odd });
    write(code);
    if (!fitsCode(code)) return;
    goFull(); // нажатие только что было, а без него полный экран не дадут
    note.textContent = t('Подключаюсь…');
    join({ code, mark: mark() });
  }

  const wipe = () => (link && stop(), (note.textContent = ''), write(typed.slice(0, -1)));

  /** Стрелки пульта: к ближайшей кнопке в ту сторону. */
  function steer([dx, dy]) {
    const middle = (el) => {
      const { left, top, width, height } = el.getBoundingClientRect();
      return [left + width / 2, top + height / 2];
    };
    const now = keys.includes(document.activeElement) ? document.activeElement : null;
    if (!now) {
      keys[1].focus();
      return;
    }
    const [x, y] = middle(now), far = (el) => {
      const [a, b] = middle(el), along = (a - x) * dx + (b - y) * dy, aside = Math.abs((a - x) * dy) + Math.abs((b - y) * dx);
      return along > 4 ? along + aside * 2.5 : Infinity;
    };
    const next = keys.filter((el) => el !== now).sort((a, b) => far(a) - far(b))[0];
    if (far(next) < Infinity) next.focus();
  }

  const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  function press(event) {
    const { key: name } = event;
    if (panel.classList.contains('away') || place.hidden || event.ctrlKey || event.metaKey || event.altKey) return;
    if (ARROWS[name]) steer(ARROWS[name]);
    else if (name === 'Backspace' || name === 'Delete') wipe();
    else if (name === 'Escape') leave('self');
    else if (/^\S$/.test(name)) type(name);
    else return;
    event.preventDefault();
  }

  panel.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.sign) type(button.dataset.sign);
    else if (button.classList.contains('wipe')) wipe();
    else leave('self');
  });

  // ---------- Связь ----------

  /** Войти: по коду или с ключом, который дал onJoin. С ключом мы уже экран: ждём картинку сразу, а не когда сервер ответит. */
  function join(ways) {
    stop();
    if (ways.pass) {
      key = ways;
      open();
    }
    link = createLink({
      key: ways,
      side: 'screen',
      onRoom(next) {
        key = next;
        open();
        onJoin(key);
      },
      onPicture: (text) => screen && screen.take(text),
      onMain(on) {
        main = on ? 0 : main || Date.now();
      },
      onChange(n) {
        linked = n;
        cut = n ? 0 : cut || Date.now();
        told = 0; // после обрыва основной пришлёт всё заново
      },
      onWait(why) {
        note.textContent = REFUSED[why] ? REFUSED[why]() : '';
      },
      onEnd(why) {
        if (why === 'main') lead();
        else if (screen || !REFUSED[why]) leave(why);
        else {
          stop();
          write('');
          note.textContent = REFUSED[why]();
        }
      },
      onNote() {},
      onOwner() {},
    });
    cut = Date.now();
  }

  function stop() {
    if (link) link.close();
    link = null;
    linked = 0;
  }

  /** Впустили: дальше на экране только картинка основного. */
  function open() {
    if (screen) return;
    panel.classList.add('away');
    show.classList.remove('away');
    screen = createScreen({ place: show, tv: tv(), calm, onTell(news) {
      quiet = news.awake ? 0 : quiet || Date.now();
      onTell(news);
    }, onLost() {
      if (Date.now() - asked < AGAIN) return;
      asked = Date.now();
      if (link) link.ack(0);
    } });
    told = asked = main = quiet = 0;
    beats = [setInterval(confirm, BEAT), setInterval(look, 500)];
    look();
  }

  /** Сказать основному, до какого куска всё показано. Нового не показали — молчим: сервер пусть спит. */
  function confirm() {
    if (!linked || main) return;
    const { shown, busy } = screen;
    if (shown ? shown === told : busy) return;
    link.ack((told = shown));
  }

  /** Что написать поверх картинки и светить ли экраном. */
  function look() {
    const now = Date.now(), late = (since) => Boolean(since) && now - since > BLINK;
    const text = late(cut) ? t('Нет связи. Подключаюсь…')
      : late(main) ? t('Телевизор не отвечает. Жду…')
        : !screen.ready ? t('Подключаюсь…')
          : picky && !isFull() ? t('Нажми ОК, иначе телевизор погаснет') : '';
    if (line.textContent !== text) line.textContent = text;
    line.hidden = !text;
    const since = Math.max(cut, main, quiet);
    stayAwake(!since || now - since < DOZE, { tv: true });
  }

  /** Больше ничего не показываем. */
  function close() {
    stop();
    beats.forEach(clearInterval);
    beats = [];
    if (screen) screen.close();
    screen = null;
    key = null;
    write('');
    note.textContent = '';
    [panel, show].forEach((el) => el.classList.add('away'));
  }

  function leave(why) {
    if (why === 'self' && link && screen) link.leave();
    close();
    onLeave(why);
  }

  function lead() {
    const mine = key;
    close();
    onLead(mine);
  }

  show.querySelector('.exit').addEventListener('click', () => leave('self'));
  document.addEventListener('keydown', press);

  return {
    /** Спросить код другого телевизора. */
    ask() {
      close();
      panel.classList.remove('away');
      keys[1].focus();
    },
    join,
    close,
    /** Мы сейчас показываем чужую картинку, а не свою. */
    get on() {
      return Boolean(screen);
    },
  };
}
