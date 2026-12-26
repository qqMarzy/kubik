// Марафон на телефоне: правила следующей мини-игры и кнопка «Погнали!», потом рычаги этой игры,
// а после неё — место и очки. Рычаги рисует сама мини-игра, см. папку games.

import { findMini } from './list.js';
import { standing } from './plan.js';
import { fx } from '../fx.js';
import { pop, squeeze } from '../motion.js';
import { sound } from '../sound/sound.js';
import { fillKey, fillNote } from '../farkle/words.js';
import { format, plural, t } from '../lang.js';

const SALUTE = 160; // мс между залпами победителя

/** wire — быстрая связь: { keys, now, direct }, см. party/guest.js; остальное как у других джойстиков. */
export function createMarathonPad({ view, calm, root, act, wire, cheers, headline }) {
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
  let scene = ''; // что показано: этап и номер игры
  let mini = null; // половина мини-игры: { def, half }
  let pressed = 0; // на какой странице уже нажали «Погнали!»
  let volley = 0;
  let shots = 0;

  const me = () => now.play.ids.indexOf(now.me.id);
  const rank = (i) => 1 + now.play.totals.filter((total) => total > now.play.totals[i]).length;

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

  /** Открыть рычаги мини-игры. */
  function open(def) {
    close();
    const { play } = now, i = me();
    zone.className = `zone ${def.id}-pad`;
    mini = { def, half: null };
    mini.half = def.pad({
      root: zone, view, calm, sound, say, chat, i,
      n: play.ids.length, names: play.names, hues: play.hues,
      act: (what) => act(Object.assign({ at: play.step, time: Math.round(wire.now()) }, what)),
      keys: (list) => wire.keys(list && [play.step % 1000].concat(list)),
      now: wire.now,
      buzz: (time) => navigator.vibrate && navigator.vibrate(time),
      /** Рычаги больше не нужны: выбываешь или уже выбор сделан. */
      rest(big, small = '') {
        zone.classList.add('off');
        wire.keys(null);
        say(big, small);
        chat(true);
      },
      wake() {
        zone.classList.remove('off');
        chat(false);
      },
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

  function render(next) {
    now = next;
    const { play, host, people } = now, i = me();
    if (i < 0) return;
    const def = findMini(play.id), leads = host === now.me.id;
    const key = `${play.stage}${play.step}${play.spin ? '?' : ''}`, fresh = key !== scene;
    scene = key;
    root.dataset.stage = play.stage;
    root.className = root.className.replace(/ ?hue-\w+/g, '') + ` hue-${play.hues[i]}`;
    headline(play.stage === 'over' || play.spin ? t('Марафон') : def.title());
    if (play.stage !== 'play') close();
    fillNote(tally, []);
    fillKey(mainKey, '');
    fillKey(moreKey, '');

    if (play.stage === 'intro' && play.spin) {
      say(t('Что выпадет?'), t('Смотри на телевизор'));
      chat(false);
    } else if (play.stage === 'intro') {
      if (fresh) {
        sound.next();
        if (navigator.vibrate) navigator.vibrate(40);
        pop(title);
      }
      const done = play.ready.includes(i) || pressed === play.step;
      say(def.title(), def.how(play.ids.length));
      if (!done) fillKey(mainKey, t('Погнали!'));
      if (leads) fillKey(moreKey, t('Другая игра'));
      chat(done);
      const wait = play.names.filter((name, k) => !play.ready.includes(k) && (people.find((one) => one.id === play.ids[k]) || {}).on);
      if (done && wait.length) fillNote(tally, [t('Ждём: {names}', { names: wait.join(', ') })]);
    } else if (play.stage === 'count') {
      say(def.title(), t('Смотри на телевизор'));
      chat(false);
    } else if (play.stage === 'play') {
      if (!mini || mini.def !== def) {
        chat(false);
        open(def);
      }
      mini.half.show(play.mini, play.own[now.me.id] || null);
    } else if (play.stage === 'board') {
      const place = play.places[i], gain = play.gains[i];
      if (fresh) {
        if (place === 1) sound.gain(400, 0);
        if (navigator.vibrate) navigator.vibrate(place === 1 ? [40, 60, 40, 60, 120] : 30);
        pop(title, 380);
      }
      say(place ? `${t('{n}-е место', { n: place })}${gain ? ` +${gain}` : ''}` : def.title(), `${plural('Всего {n} очко|Всего {n} очка|Всего {n} очков', play.totals[i])} · ${t('{n}-е место', { n: rank(i) })}`);
      chat(true);
    } else if (play.stage === 'over') {
      const best = rank(i) === 1;
      root.classList.toggle('won', best);
      if (fresh) {
        pop(title, 420);
        if (best) fx.rain(3.5, 40);
      }
      const first = play.names[standing(play.totals)[0]];
      say(best ? t('Победа!') : t('{n}-е место', { n: rank(i) }), best ? t('Касайся экрана: на телевизоре салют') : t('Первое место: {name}', { name: first }));
      chat(!best);
      zone.innerHTML = `<p class="sum"><b>${format(play.totals[i])}</b><span>${t('очков за марафон')}</span></p>`;
      if (leads) {
        fillKey(mainKey, t('Ещё раз'));
        fillKey(moreKey, t('Сменить игроков'));
      } else {
        const leader = people.find((one) => one.id === host);
        if (leader) fillNote(tally, [t('Дальше решает {name}', { name: leader.name })]);
      }
    }
    if (play.stage !== 'over') root.classList.remove('won');
  }

  mainKey.addEventListener('click', () => {
    const { stage, step } = now.play;
    if (stage === 'intro') {
      pressed = step;
      act({ do: 'ready', at: step });
      render(now);
    } else if (stage === 'over') act({ do: 'again' });
  });
  moreKey.addEventListener('click', () => {
    const { stage, step } = now.play;
    if (stage === 'intro') act({ do: 'other', at: step });
    else if (stage === 'over') act({ do: 'lobby' });
  });
  // Палец, который ведут от самого края экрана, айфон принимает за «назад» и уводит со страницы.
  root.addEventListener('touchstart', (event) => {
    if (now && now.play.stage === 'play' && !event.target.closest('button')) event.preventDefault();
  }, { passive: false });
  zone.addEventListener('pointerdown', ({ clientX: x, clientY: y }) => {
    if (!now || now.play.stage !== 'over' || rank(me()) !== 1 || Date.now() - volley < SALUTE) return;
    volley = Date.now();
    fx.pop(x, y, { count: 18, power: 0.5, life: 1.2 });
    sound.mark(true, 1 + (shots++ % 8));
    act({ do: 'fire', x: x / innerWidth, y: y / innerHeight, light: 1 });
  });

  return {
    render,
    relabel: () => now && render(now),

    /** Экран открыли: заранее пробуем протянуть прямой провод к телевизору. */
    start() {
      scene = '';
      view.draw({ dice: [] });
      wire.direct();
    },

    /** Телевизор шепнул что-то этому телефону. */
    tell: (what) => mini && mini.half && mini.half.tell && mini.half.tell(what),

    layout() {
      if (mini && mini.half && mini.half.layout) mini.half.layout();
    },

    stop() {
      close();
      now = null;
      scene = '';
      fx.clear();
      view.draw({ dice: [] });
    },
  };
}
