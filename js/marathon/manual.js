// Как играть в мини-игру: этот лист открывает «?» на телефоне, пока она на экране. Под ним — правила самого режима.

import { t } from '../lang.js';
import { findMini } from './list.js';
import { rulebook as modeRules } from './rulebook.js';

/** Правила мини-игр ids, если игроков n. */
export const manual = (ids, n) => ids.map(findMini).filter(Boolean).map((def) => `
  <h2>${def.title()}</h2>
  <ol>${[def.rule(n), def.how(n)].concat(def.more(n)).map((line) => `<li>${line}</li>`).join('')}</ol>`).join('');

/** Какая мини-игра сейчас на экране: список из неё одной. Пока названия мелькают, её ещё нет. */
export const nowPlaying = ({ stage, id, spin }) => (['intro', 'count', 'play', 'board'].includes(stage) && !spin ? [id] : []);

/** play — что сказал телевизор; null — партия ещё не началась. */
export function rulebook(options, play) {
  const ids = play ? nowPlaying(play) : [];
  return ids.length ? manual(ids, play.ids.length) + modeRules(options, play, t('Марафон')) : modeRules(options, play);
}
