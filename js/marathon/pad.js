// Марафон на телефоне: мини-игры показывает levers.js, а здесь — место и очки после каждой и конец
// вечера.

import { findMini } from './list.js';
import { createLevers } from './levers.js';
import { standing } from './plan.js';
import { fx } from '../fx.js';
import { pop } from '../motion.js';
import { sound } from '../sound/sound.js';
import { fillKey, fillNote } from '../farkle/words.js';
import { format, plural, t } from '../lang.js';

const SALUTE = 160; // мс между залпами победителя

/** Всё как у других джойстиков, см. README. */
export function createMarathonPad(kit) {
  const { root, act, headline } = kit;
  const levers = createLevers(kit);
  const { title, zone, tally, mainKey, moreKey, say, chat } = levers;

  let now = null; // последнее от телевизора: { play, me, host, people }
  let volley = 0;
  let shots = 0;

  const me = () => now.play.ids.indexOf(now.me.id);
  const rank = (i) => 1 + now.play.totals.filter((total) => total > now.play.totals[i]).length;

  function render(next) {
    now = next;
    const { play, host, people } = now, i = me();
    if (i < 0) return;
    const leads = host === now.me.id;
    root.className = root.className.replace(/ ?hue-\w+/g, '') + ` hue-${play.hues[i]}`;
    const { mine, fresh } = levers.render(next);
    if (play.stage === 'intro' && play.spin) headline(t('Марафон'));
    if (play.stage === 'intro' && !play.spin && leads) fillKey(moreKey, t('Другая игра'));
    if (play.stage !== 'over') root.classList.remove('won');
    if (mine) return;

    if (play.stage === 'board') {
      const def = findMini(play.id), place = play.places[i], gain = play.gains[i];
      headline(def.title());
      if (fresh) {
        if (place === 1) sound.gain(400, 0);
        if (navigator.vibrate) navigator.vibrate(place === 1 ? [40, 60, 40, 60, 120] : 30);
        pop(title, 380);
      }
      const all = plural('Всего {n} очко|Всего {n} очка|Всего {n} очков', play.totals[i]);
      say(place ? `${t('{n}-е место', { n: place })}${gain ? ` +${gain}` : ''}` : def.title(), play.totals.some(Boolean) ? `${all} · ${t('{n}-е место', { n: rank(i) })}` : all);
      chat(true);
    } else if (play.stage === 'over') {
      const best = rank(i) === 1;
      headline(t('Марафон'));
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
  }

  mainKey.addEventListener('click', () => now && now.play.stage === 'over' && act({ do: 'again' }));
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
    start: levers.start,
    tell: levers.tell,
    layout: levers.layout,
    stop() {
      now = null;
      levers.stop();
      fx.clear();
    },
  };
}
