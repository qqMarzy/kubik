// Лист с правилами вечера. Клетки в нём нарисованы той же кистью, что и на карте. Идёт мини-игра или её выбирают — сначала
// правила самих мини-игр.

import { t } from '../lang.js';
import { manual, nowPlaying } from '../marathon/manual.js';
import { BUMP, CHEST, DUEL, HASTE, LAP, prize } from './game.js';
import { cellPicture } from './paint.js';

/** Клетка картинкой: прямо в разметку, чтобы лист можно было отдать одной строкой. */
function cell(kind, n) {
  const canvas = cellPicture({ kind, n }, 34);
  return `<img src="${canvas.toDataURL()}" width="34" height="${parseFloat(canvas.style.height)}" alt="">`;
}

/** play — что сказал телевизор; null — партия ещё не началась. */
export function rulebook(options, play) {
  const { ask = null, ids = [] } = play ? play.party : {}, minis = !play ? [] : ask && ask.kind === 'game' ? ask.options : nowPlaying(play);
  return minis.length ? manual(minis, ids.length) + evening(t('Вечер игр')) : evening(t('Как играть'));
}

const evening = (title) => `
  <h2>${title}</h2>
  <ol>
    <li>${t('Бросай кубик и веди фигурку к финишу. На развилках выбирай дорогу: одна короче, на другой больше монет, а третья опасна.')}</li>
    <li>${t('Побеждает не тот, кто дошёл раньше, а тот, у кого больше монет. Но за финиш тоже дают: первому {first}, а тем, кто успел в том же раунде, по {next}.', { first: CHEST[0], next: CHEST[1] })}</li>
    <li>${t('Короткий вечер — дорога в один конец, а в обычном и долгом она замкнута в кольцо. За каждый круг +{n} монет, а тому, кто прошёл его первым, ещё +{more}. Кто-то начал последний круг — все монеты вдвойне.', { n: LAP, more: HASTE })}</li>
    <li>${t('Встал на занятую клетку — забираешь по {n} монеты у каждого, кто на ней.', { n: BUMP })}</li>
    <li>${t('Когда кто-то дошёл до финиша, раунд доигрывают до конца. Потом последняя игра, где монеты вдвойне, и награды вечера.')}</li>
  </ol>
  <h3>${t('Что на клетках')}</h3>
  <ul class="cells">
    <li>${cell('game')}<span>${t('Мини-игра для всех. Какая — решает тот, кто наступил. За первое место +{top}, за последнее −{low}, а в перебивке +{few} и −{little}.', { top: prize(1, 2, false), low: -prize(2, 2, false), few: prize(1, 2, true), little: -prize(2, 2, true) })}</span></li>
    <li>${cell('duel')}<span>${t('Дуэль с соперником на выбор. Кто проиграл, отдаёт {n} монет.', { n: DUEL })}</span></li>
    <li>${cell('what')}<span>${t('Сюрприз: может помочь, а может и помешать.')}</span></li>
    <li>${cell('again')}<span>${t('Ещё один бросок.')}</span></li>
    <li>${cell('ahead', 2)}${cell('behind', 2)}<span>${t('Перенесёт вперёд или назад: сколько уголков, на столько клеток.')}</span></li>
    <li>${cell('plus', 3)}${cell('minus', 3)}<span>${t('Столько монет прибавится или пропадёт.')}</span></li>
  </ul>`;
