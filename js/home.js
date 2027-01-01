// Главный экран: один большой кубик, число и вход в мини-игры.

import { createDice } from './dice/dice.js';
import { SAVE as farkle } from './farkle/game.js';
import { SAVE as ludo } from './ludo/game.js';
import { memory, restore } from './memory.js';
import { lang, t } from './lang.js';
import { sound } from './sound/sound.js';

const FAR = 9; // расстояние до камеры в ширинах кубика: близко, поэтому кубик объёмный

export function createHome({ view, calm }) {
  const $ = (id) => document.getElementById(id);
  const root = $('home');
  const field = $('throw');
  const value = $('value');
  const note = $('note');
  const spoken = $('spoken');
  const css = getComputedStyle(document.documentElement);
  const color = (name) => css.getPropertyValue(`--${name}`).trim();

  const dice = createDice(view, { calm });
  let throws = 0;
  let open = false; // открыт ли этот экран: войти и выйти можно и за один кадр
  let pop = null; // анимация выпавшего числа

  /** Где на экране стоит большой кубик (см. aim в render.js). */
  function aim() {
    const width = document.documentElement.clientWidth;
    const height = document.documentElement.clientHeight;
    return { x: width / 2, y: height / 2, unit: Math.min(width * 0.36, height * 0.18, 190), far: FAR };
  }

  function layout() {
    const now = aim();
    document.documentElement.style.setProperty('--unit', `${now.unit}px`);
    view.aim(now);
    dice.redraw();
  }

  async function play(point) {
    const roll = dice.roll(point);
    if (!roll) return; // кубик ещё летит

    if (point) {
      throws++;
      label();
    }
    if (pop) pop.cancel();
    root.classList.add('rolling');

    show(await roll);
  }

  function show(number) {
    value.textContent = number;
    spoken.textContent = t('Выпало {n}', { n: number });
    root.classList.remove('rolling', 'first');
    pop = value.animate(
      [
        { transform: 'scale(0.5)', opacity: 0, color: color('flash') },
        { transform: 'scale(1.18)', opacity: 1, color: color('flash'), offset: 0.35 },
        { transform: 'scale(0.97)', color: color('flash'), offset: 0.6 },
        { transform: 'scale(1)', opacity: 1, color: color('ink') },
      ],
      { duration: calm ? 1 : 620, easing: 'ease-out' },
    );
  }

  /** Надписи, которые зависят от того, что происходит. */
  function label() {
    note.textContent = throws ? t('Бросок {n}', { n: throws }) : t('Нажми, чтобы бросить');
    $('farkle-note').textContent = restore(memory.read('farkle'), farkle) ? t('Продолжить партию') : t('2–6 игроков');
    $('ludo-note').textContent = restore(memory.read('ludo'), ludo) ? t('Продолжить партию') : t('2–8 игроков');
    $('tycoon-note').textContent = memory.read('tycoon') ? t('Продолжить партию') : t('2–8 игроков'); // он ещё не загружен, и проверить запись нечем
    // Большой экран — это телевизор, маленький — джойстик к нему.
    const big = matchMedia('(min-width: 900px) and (min-height: 440px)').matches;
    const party = $('party');
    party.href = big ? '#tv' : '#pad';
    party.children[0].textContent = big ? t('Приставка') : t('Телевизор');
    party.children[1].textContent = big ? t('телефоны — джойстики') : t('телефон — джойстик');
  }
  lang.watch(label);

  // pointerdown срабатывает сразу, как палец коснулся экрана.
  field.addEventListener('pointerdown', (event) => {
    if (event.isPrimary && event.button === 0) play({ x: event.clientX, y: event.clientY });
  });
  // Клавиатура и экранный диктор.
  field.addEventListener('click', (event) => {
    if (event.detail === 0) play(aim());
  });

  return {
    aim,
    layout,

    /** Показать экран. from.q — как лежит кубик, если он вернулся с другого экрана. */
    enter(from) {
      open = true;
      root.hidden = false;
      requestAnimationFrame(() => open && root.classList.remove('away'));
      sound.music(false);
      label();
      if (from && from.q) {
        dice.lay(from.q);
        value.textContent = dice.value;
        root.classList.remove('first');
      }
      dice.show(true);
      layout();
      if (dice.value === null) play(); // первый кубик падает сам
    },

    /** Спрятать экран и отдать кубик: как он лежит и где стоит камера. */
    leave() {
      dice.finish();
      dice.show(false);
      open = false;
      root.classList.add('away');
      setTimeout(() => {
        if (!open) root.hidden = true;
      }, 250);
      return { q: dice.turn, aim: aim() };
    },
  };
}
