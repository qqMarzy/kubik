// Наклон телефона вместо пальца. Айфон сначала спрашивает разрешение, причём только в ответ на касание.

import { memory } from '../memory.js';

const Tilt = window.DeviceOrientationEvent;
const FULL = 20; // градусов: наклонили на столько — рычаг до упора
const SILENCE = 900; // столько мс ждём от датчика первого слова
const RAD = Math.PI / 180;

let allowed = false;
let hear = null; // кто слушает: hear(от −1 до 1)

/** Насколько правый край экрана ниже левого, в градусах, — как бы телефон ни держали. */
function lean({ beta, gamma }) {
  const turn = (window.screen && screen.orientation && screen.orientation.angle) || window.orientation || 0;
  const down = turn === 90 ? Math.sin(beta * RAD) : turn === 270 || turn === -90 ? -Math.sin(beta * RAD) : Math.cos(beta * RAD) * Math.sin(gamma * RAD);
  return Math.asin(Math.min(Math.max(down, -1), 1)) / RAD;
}

const feel = (event) => hear && event.gamma !== null && hear(Math.min(Math.max(lean(event) / FULL, -1), 1));

/** Приходит ли от датчика хоть что-нибудь. */
const alive = () => new Promise((done) => {
  const first = ({ gamma }) => gamma !== null && finish(true);
  const late = setTimeout(() => finish(false), SILENCE);
  function finish(answer) {
    clearTimeout(late);
    window.removeEventListener('deviceorientation', first);
    done(answer);
  }
  window.addEventListener('deviceorientation', first);
});

export const tilt = {
  /** Есть ли смысл предлагать. */
  able: Boolean(Tilt) && 'ontouchstart' in window,

  /** Выбрал ли игрок наклон в прошлый раз. */
  get wanted() {
    return tilt.able && memory.read('tilt') === true;
  },

  /** Слушать наклон; вернёт, получилось ли. Просить айфон можно только в ответ на касание. */
  async listen(next) {
    try {
      if (!allowed) allowed = (Tilt.requestPermission ? await Tilt.requestPermission() : 'granted') !== 'denied' && (await alive());
    } catch (e) {
      allowed = false;
    }
    window.removeEventListener('deviceorientation', feel);
    hear = allowed ? next : null;
    if (allowed) window.addEventListener('deviceorientation', feel);
    return allowed;
  },

  /** Запомнить выбор. */
  want: (on) => memory.write('tilt', on),

  stop() {
    hear = null;
    window.removeEventListener('deviceorientation', feel);
  },
};
