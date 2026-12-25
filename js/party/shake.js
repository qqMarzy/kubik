// Встряхнуть телефон, чтобы встряхнуть кубики. По умолчанию выключено: включают это в
// настройках джойстика. Айфон ещё и спрашивает разрешение, причём только в ответ на
// касание и каждый раз, когда браузер открыли заново.

import { memory } from '../memory.js';

const Motion = window.DeviceMotionEvent;
const START = 7; // м/с²: сильнее — уже трясут, а не просто взяли в руку…
const LONG = 220; // …если это длится столько мс
const STOP = 3.2; // слабее — рука остановилась…
const CALM = 200; // …и стоит столько мс: пора бросать
const SILENCE = 900; // столько мс ждём от датчика первого слова

const wanted = () => memory.read('shake') === true;

let allowed = false;
let gravity = null; // куда тянет земля: вычитаем, чтобы осталось только движение руки
let power = 0; // сглаженная сила тряски, м/с²
let before = 0;
let since = 0; // с какого момента сила выше START или, когда уже трясём, ниже STOP
let shaking = false;
let hand = null; // кто слушает: { start, force, stop }

function feel({ accelerationIncludingGravity: a }) {
  if (!hand || !a || a.x === null) return;
  const now = performance.now(), step = Math.min(0.1, Math.max(0.001, (now - before) / 1000));
  before = now;
  if (!gravity) gravity = [a.x, a.y, a.z];
  const slow = 1 - Math.exp(-step / 0.45), quick = 1 - Math.exp(-step / 0.09);
  const force = Math.hypot(...[a.x, a.y, a.z].map((v, i) => v - (gravity[i] += (v - gravity[i]) * slow)));
  power += (force - power) * quick;

  const edge = shaking ? power < STOP : power > START;
  if (!edge) since = 0;
  else if (!since) since = now;
  if (shaking) hand.force(Math.min(2, 0.6 + power / 14));
  if (!since || now - since < (shaking ? CALM : LONG)) return;
  since = 0;
  shaking = !shaking;
  if (shaking) {
    if (!hand.start()) shaking = false; // сейчас бросать нельзя
  } else hand.stop();
}

/** Приходит ли от датчика хоть что-нибудь: разрешения мало, датчика может и не быть. */
const alive = () => new Promise((done) => {
  const hear = ({ accelerationIncludingGravity: a }) => a && a.x !== null && finish(true);
  const late = setTimeout(() => finish(false), SILENCE);
  function finish(answer) {
    clearTimeout(late);
    window.removeEventListener('devicemotion', hear);
    done(answer);
  }
  window.addEventListener('devicemotion', hear);
});

/** Попросить у телефона датчик движения. Вернёт, работает ли он. */
async function ask() {
  try {
    const answer = Motion.requestPermission ? await Motion.requestPermission() : 'granted';
    allowed = answer !== 'denied' && (await alive());
  } catch (e) {
    allowed = false; // просить можно только в ответ на касание
  }
  window.removeEventListener('devicemotion', feel);
  if (allowed) window.addEventListener('devicemotion', feel);
  return allowed;
}

export const shake = {
  /** Есть ли у телефона датчик и есть ли смысл предлагать. */
  able: Boolean(Motion) && 'ontouchstart' in window,

  get on() {
    return shake.able && wanted();
  },

  /** Включить или выключить; вернёт, получилось ли. */
  async turn(on) {
    if (on && !(await ask())) return false;
    memory.write('shake', on);
    if (!on) window.removeEventListener('devicemotion', feel);
    return true;
  },

  /**
   * Слушать тряску: start() — начали трясти, вернёт, можно ли; force(n) — как сильно, около
   * единицы; stop() — рука остановилась. null — больше не слушать.
   */
  listen(next) {
    hand = next;
    shaking = false;
    gravity = null;
    power = since = 0;
    if (!hand || !shake.on || allowed) return;
    // Разрешение с прошлого раза могло остаться, а если нет — попросим при первом касании.
    ask().then((ok) => {
      if (ok || !Motion.requestPermission) return;
      window.addEventListener('click', () => shake.on && ask(), { once: true });
    });
  },
};
