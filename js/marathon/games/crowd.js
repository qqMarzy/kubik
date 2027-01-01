// Перебивка «На глаз»: мимо проносится толпа. Сколько в ней было тех, кого просили считать?

import { createWheel } from '../keys.js';
import { ranking } from '../plan.js';
import { t } from '../../lang.js';

const RUN = 8; // секунд бежит толпа
const ANSWER = 11; // секунд на ответ
const MOST = 40;

const sheep = (wool, side, face) => `<svg viewBox="0 0 100 80" aria-hidden="true"><path d="M30 62v14M44 64v14M62 64v14M74 60v14" stroke="var(--${face})" stroke-width="7" stroke-linecap="round"/>
  <path d="M20 58c-12-2-16-16-6-23-3-13 10-20 19-15 5-11 21-12 27-3 10-6 23 1 21 13 11 6 8 23-5 25-8 12-20 9-26 5-9 7-24 7-30-2z" fill="var(--${side})"/><path d="M20 53c-12-2-16-16-6-23-3-13 10-20 19-15C38 4 54 3 60 12c10-6 23 1 21 13 11 6 8 23-5 25-8 12-20 9-26 5-9 7-24 7-30-2z" fill="var(--${wool})"/>
  <ellipse cx="82" cy="35" rx="15" ry="12.5" fill="var(--${face})"/><circle cx="87" cy="32" r="3" fill="var(--flash)"/><path d="M70 27l-9-4 6 11z" fill="var(--${face})"/></svg>`;
const fish = (color) => `<svg viewBox="0 0 100 64" aria-hidden="true"><path d="M26 34 4 14v40z" fill="var(--${color}-side)"/><path d="M20 34c10-22 32-28 50-22 14 4 22 13 27 22-5 9-13 18-27 22-18 6-40 0-50-22z" fill="var(--${color})"/><path d="M50 12c-2-8 6-10 16-10-2 5 0 8 4 11zM48 38c8 4 10 10 4 16" fill="var(--${color}-side)"/><circle cx="80" cy="28" r="6" fill="var(--flash)"/><circle cx="82" cy="28" r="3" fill="var(--pip)"/></svg>`;
const balloon = (color) => `<svg viewBox="0 0 64 100" aria-hidden="true"><path d="M32 74c-4 8 6 12 0 24" fill="none" stroke="var(--ink)" stroke-width="3"/><ellipse cx="32" cy="38" rx="29" ry="36" fill="var(--${color}-side)"/><ellipse cx="32" cy="35" rx="29" ry="35" fill="var(--${color})"/><path d="M26 70h12l-6-7z" fill="var(--${color}-side)"/><path d="M14 28q3-14 13-17" fill="none" stroke="var(--flash)" stroke-width="6" stroke-linecap="round" opacity="0.6"/></svg>`;

// Кого считать и кто мешает. wide — ширина в сотых долях высоты экрана, up — летят вверх.
const THEMES = [
  { ask: () => t('Считай белых овец!'), them: sheep('die', 'die-side', 'pip'), others: [sheep('pip', 'board-side', 'board-side')], wide: 12 },
  { ask: () => t('Считай чёрных овец!'), them: sheep('pip', 'board-side', 'board-side'), others: [sheep('die', 'die-side', 'pip')], wide: 12 },
  { ask: () => t('Считай жёлтых рыбок!'), them: fish('yellow'), others: [fish('orange'), fish('blue')], wide: 11, swim: true },
  { ask: () => t('Считай синих рыбок!'), them: fish('blue'), others: [fish('teal'), fish('pink')], wide: 11, swim: true },
  { ask: () => t('Считай красные шарики!'), them: balloon('red'), others: [balloon('pink'), balloon('orange'), balloon('green')], wide: 8.4, up: true },
  { ask: () => t('Считай зелёные шарики!'), them: balloon('green'), others: [balloon('teal'), balloon('yellow'), balloon('red')], wide: 8.4, up: true },
];

export const crowd = {
  id: 'crowd',
  short: true,
  title: () => t('На глаз'),
  rule: () => t('Мимо пронесётся толпа. Прикинь, сколько в ней тех, кого попросят считать. Побеждает самый точный'),
  how: () => t('Сначала смотри на телевизор, а потом поставь здесь своё число'),
  more: () => [t('Кого считать, скажут перед забегом. Остальные только сбивают.')],

  tv(scene) {
    const { players } = scene;
    const theme = scene.pick(THEMES), many = scene.int(11, 28), rest = scene.int(7, 16);
    const field = scene.add('<div class="meadow"></div>');
    const title = scene.add('<div class="query"><b></b><i></i></div>');
    title.children[0].textContent = theme.ask();
    title.children[1].innerHTML = theme.them;
    const guess = players.map(() => 0), sure = players.map(() => false);
    let stage = 'look';

    function send(art) {
      const el = scene.add(`<i class="${theme.up ? 'rise' : theme.swim ? 'swim' : 'hop'}">${art}</i>`, field), { u } = scene;
      const size = scene.random(0.8, 1.15), wide = theme.wide * size * u, time = scene.random(2600, 4600);
      el.style.width = `${wide.toFixed(0)}px`;
      const begin = scene.random(0, RUN * 1000 - time);
      let frames;
      if (theme.up) {
        const x = scene.random(6, 94) * 0.01 * innerWidth - wide / 2, drift = scene.random(-10, 10) * u;
        frames = [`translate(${x}px, ${88 * u}px)`, `translate(${x + drift}px, ${-28 * u}px)`];
      } else {
        const left = theme.swim ? Math.random() < 0.5 : true, y = scene.random(18, 70) * u, flip = left ? 1 : -1;
        el.style.zIndex = Math.round(y);
        frames = [`translate(${left ? -wide * 1.3 : innerWidth + wide * 0.3}px, ${y}px) scaleX(${flip})`, `translate(${left ? innerWidth + wide * 0.3 : -wide * 1.3}px, ${y + scene.random(-6, 6) * u}px) scaleX(${flip})`];
      }
      el.animate(frames.map((transform) => ({ transform })), { duration: time, delay: begin, fill: 'both' });
      el.children[0].style.animationDelay = `${scene.random(-0.5, 0).toFixed(2)}s`;
    }

    function ask() {
      stage = 'ask';
      field.textContent = '';
      title.className = 'query big';
      title.children[0].textContent = t('Сколько их было?');
      scene.sound.next();
      scene.timer(ANSWER, open);
      scene.changed();
    }

    function open() {
      if (stage !== 'ask') return;
      stage = 'show';
      scene.changed();
      title.className = 'query big told';
      const digits = title.children[0], start = performance.now(), time = 1500;
      let last = -1;
      (function count() {
        const u = Math.min(1, (performance.now() - start) / time), now = Math.round(many * (1 - (1 - u) ** 2));
        if (now !== last) {
          last = now;
          digits.textContent = now;
          scene.sound.rise(now / 34, 0.08);
        }
        if (u < 1) {
          requestAnimationFrame(count);
          return;
        }
        const miss = guess.map((mine) => (mine ? Math.abs(mine - many) : null)), best = Math.min(...miss.filter((v) => v !== null));
        miss.forEach((far, i) => scene.seat(i, guess[i] || '–', far !== null && far === best ? 'lead' : ''));
        if (Number.isFinite(best)) scene.sound.gain(500, 0);
        const { x, y } = scene.center(digits.getBoundingClientRect());
        scene.fx.pop(x, y);
        scene.after(2200, () => scene.finish(ranking(miss.map((far) => (far === null ? null : -far)))));
      })();
    }

    return {
      start() {
        scene.after(1500, () => {
          title.className = 'query away';
          for (let k = 0; k < many; k++) send(theme.them);
          for (let k = 0; k < rest; k++) send(scene.pick(theme.others));
          scene.after(RUN * 1000 + 200, ask);
        });
      },
      keys(i, [value]) {
        if (stage !== 'ask' || sure[i]) return;
        if (!guess[i]) scene.seat(i, '…');
        guess[i] = scene.clamp(Math.round(value), 1, MOST);
      },
      act(i, { do: what, value = 1 }) {
        if (what !== 'sure' || stage !== 'ask' || sure[i]) return;
        sure[i] = true;
        guess[i] = scene.clamp(Math.round(value), 1, MOST);
        scene.seat(i, '✓', 'done');
        scene.sound.mark(true, 1);
        scene.changed();
        if (players.every((one) => !one.on || sure[one.i])) scene.after(500, open);
      },
      state: () => ({ stage, sure, many: stage === 'show' ? many : 0, guess: stage === 'show' ? guess : [] }),
    };
  },

  pad(key) {
    const wheel = createWheel(key.root, { from: 1, to: MOST, value: 15, on: (value) => key.keys([value]) });
    const done = document.createElement('button');
    done.className = 'key white sure';
    done.innerHTML = `<b>${t('Столько!')}</b>`;
    done.addEventListener('click', () => key.act({ do: 'sure', value: wheel.value }));
    key.root.append(done);
    return {
      show(mini) {
        if (!mini) return;
        const { stage } = mini, sure = mini.sure[key.i];
        key.root.classList.toggle('closed', stage !== 'ask' || sure);
        done.disabled = stage !== 'ask' || sure;
        if (stage === 'look') key.say(t('Считай!'), t('Смотри на телевизор'));
        else if (stage === 'ask' && !sure) {
          key.keys([wheel.value]);
          key.say(t('Сколько их было?'), t('Веди пальцем вверх или вниз'));
        } else if (stage === 'ask') key.rest(t('Есть!'), t('Ждём остальных'));
        else key.rest(t('Их было {n}', { n: mini.many }), mini.guess[key.i] ? t('Твой ответ: {n}', { n: mini.guess[key.i] }) : '');
      },
    };
  },
};
