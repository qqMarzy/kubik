// Показ одной мини-игры на телефоне: правила и кнопка «Готов!», потом рычаги этой игры. Рычаги
// рисует сама мини-игра, см. папку games. Что показать между играми, решает тот, кто показ
// заказал: марафон или вечер игр.

import { HUES } from './hues.js';
import { findMini } from './list.js';
import { fillKey, fillNote } from '../farkle/words.js';
import { pop, squeeze } from '../motion.js';
import { sound } from '../sound/sound.js';
import { t } from '../lang.js';

const SPARE = 6000; // мс: столько ждём остальных, прежде чем предложить ведущему начать без них

/** wire — быстрая связь: { keys, now, direct }, см. party/guest.js; остальное как у других джойстиков. */
export function createLevers({ view, calm, root, act, wire, cheers, headline }) {
  root.innerHTML = `
    <div class="words"><h2></h2><p></p></div>
    <div class="zone"></div>
    <footer class="panel">
      <p class="tally"></p>
      <div class="actions">
        <button class="key white"><b></b><span></span></button>
        <button class="key citron"><b></b><span></span></button>
      </div>
    </footer>`;
  const [words, zone, panel] = root.children, [title, note] = words.children;
  const tally = panel.children[0], [mainKey, moreKey] = panel.querySelectorAll('.key');

  let now = null; // последнее от телевизора: { play, me, host, people }
  let scene = ''; // что показано: этап и его номер
  let mini = null; // половина мини-игры: { def, half }
  let pressed = 0; // на какой странице уже нажали «Готов!»
  let since = 0; // с какого времени ждём остальных…
  let nagging = 0; // …и таймер

  function say(big, small = '') {
    if (title.textContent !== big) {
      title.textContent = big;
      squeeze(title);
    }
    if (note.textContent !== small) note.textContent = small;
  }

  function chat(on) {
    if (on && cheers.parentNode !== panel) panel.insertBefore(cheers, panel.lastElementChild);
    cheers.hidden = !on;
  }

  /** Открыть рычаги мини-игры; i — какой я по счёту среди тех, кто играет. */
  function open(def, i) {
    close();
    const { play } = now, mine = (mini = { def, half: null });
    // У мини-игры мог остаться таймер. Рычагов уже нет, на экране место и очки — и трогать их он не должен.
    const still = (fn) => (...args) => mini === mine && fn(...args);
    zone.className = `zone ${def.id}-pad`;
    mine.half = def.pad({
      root: zone, view, calm, sound, squeeze, say: still(say), chat: still(chat), i,
      n: play.ids.length, names: play.names,
      hues: play.hues.map((hue) => (HUES.includes(hue) ? hue : HUES[0])), // цвет бывает и в разметке: чужого там быть не должно
      act: (what) => act(Object.assign({ time: Math.round(wire.now()) }, what, { at: play.step })), // at занят: по нему видно, что нажатие от этой игры
      keys: still((list) => wire.keys(list && [play.step % 1000].concat(list))),
      now: wire.now,
      buzz: still((time) => navigator.vibrate && navigator.vibrate(time)),
      /** Рычаги больше не нужны: выбываешь или уже выбор сделан. */
      rest: still((big, small = '') => {
        zone.classList.add('off');
        wire.keys(null);
        say(big, small);
        chat(true);
      }),
      wake: still(() => {
        zone.classList.remove('off');
        chat(false);
      }),
    });
  }

  function close() {
    if (!mini) return;
    if (mini.half && mini.half.stop) mini.half.stop();
    mini = null;
    wire.keys(null);
    zone.textContent = '';
    zone.className = 'zone';
  }

  /** Ведущему: остальных ждём уже долго, и можно начать без них. */
  const tired = () => now.host === now.me.id && Boolean(since) && Date.now() - since >= SPARE;

  function settle() {
    clearTimeout(nagging);
    since = 0;
  }

  mainKey.addEventListener('click', () => {
    if (!now || now.play.stage !== 'intro') return;
    const { step } = now.play;
    if (tired()) act({ do: 'go', at: step });
    else {
      pressed = step;
      act({ do: 'ready', at: step });
    }
    show();
  });

  /** Правила, отсчёт и сама игра. */
  function show(fresh = false) {
    const { play, me, people } = now, i = play.ids.indexOf(me.id), def = findMini(play.id);
    headline(play.spin ? t('Мини-игра') : def.title());
    if (play.stage === 'intro' && play.spin) {
      say(t('Что выпадет?'), t('Смотри на телевизор'));
      chat(false);
    } else if (play.stage === 'intro') {
      if (fresh) {
        sound.next();
        if (navigator.vibrate) navigator.vibrate(40);
        pop(title);
      }
      const done = i < 0 || play.ready.includes(i) || pressed === play.step;
      const wait = play.names.filter((name, k) => k !== i && !play.ready.includes(k) && (people.find((one) => one.id === play.ids[k]) || {}).on);
      if (!done || !wait.length) settle();
      else if (!since) {
        since = Date.now();
        nagging = setTimeout(() => now && now.play.stage === 'intro' && show(), SPARE);
      }
      say(def.title(), i < 0 ? t('Смотри на телевизор') : def.how(play.ids.length));
      fillKey(mainKey, !done ? t('Готов!') : tired() ? t('Не ждать') : '');
      chat(done);
      fillNote(tally, done && wait.length ? [t('Ждём: {names}', { names: wait.join(', ') })] : []);
    } else if (play.stage === 'count' || i < 0) {
      say(def.title(), t('Смотри на телевизор'));
      chat(i < 0);
    } else {
      if (!mini || mini.def !== def) {
        chat(false);
        open(def, i);
      }
      mini.half.show(play.mini, play.own[me.id] || null);
    }
  }

  return {
    words, title, zone, panel, tally, mainKey, moreKey, say, chat, close,

    /**
     * Пришло состояние от телевизора. Вернёт { mine, fresh }: mine — показана мини-игра, и рисовать
     * больше нечего, fresh — этап новый.
     */
    render(next) {
      now = next;
      const { play } = now, key = `${play.stage}${play.step}${play.spin ? '?' : ''}`, fresh = key !== scene;
      scene = key;
      root.dataset.stage = play.stage;
      if (play.stage !== 'play') close();
      if (fresh) settle();
      fillNote(tally, []);
      fillKey(mainKey, '');
      fillKey(moreKey, '');
      const mine = ['intro', 'count', 'play'].includes(play.stage);
      if (mine) show(fresh);
      return { mine, fresh };
    },

    /** Телевизор шепнул что-то этому телефону. */
    tell: (what) => mini && mini.half && mini.half.tell && mini.half.tell(what),

    layout() {
      if (mini && mini.half && mini.half.layout) mini.half.layout();
    },

    /** Экран открыли: заранее пробуем протянуть прямой провод к телевизору. */
    start() {
      scene = '';
      view.draw({ dice: [] });
      wire.direct();
    },

    stop() {
      close();
      settle();
      now = null;
      scene = '';
      view.draw({ dice: [] });
    },
  };
}
