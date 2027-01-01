// Экран не гаснет, пока идёт игра на приставке: телефон ждёт своего хода, а на
// телевизоре никто не трогает пульт.
//
// Телефоны и компьютеры об этом можно попросить прямо (wakeLock). Телевизоры просьбу не
// понимают или пропускают мимо ушей, зато не включают заставку, пока на весь экран идёт
// видео. Поэтому под столом там крутится немой ролик, см. «Ночник» в css/party.css.
//
// У LG «на весь экран» — это без единой строки браузера сверху, а разворачивает он страницу только по нажатию.
// Поэтому там приставка просит нажать ОК, см. showFull() в party/tv.js.
//
// Доигрывать ролик нельзя. Дошёл он до конца и пошёл по кругу — LG считает, что видео кончилось, и через две с половиной
// минуты гаснет. Поэтому задолго до конца ставим новый, с начала.

const root = document.documentElement;

const HOPE = 5000; // столько ждём ответа на просьбу: LG может не ответить вовсе
const AGAIN = 1000; // система передумала и разрешение забрала — просим снова через столько
const LOOK = 20000; // так часто смотрим, идёт ли ролик…
const TRIES = 3; // …и столько раз заводим его заново, если он так и не пошёл
const RIPE = 0.4, LATE = 0.75; // доля ролика: с этой меняем его на новый в первую же спокойную минуту, а с этой — не выбирая

/** Телевизор гаснет, если страница открыта не на весь экран. */
export const picky = /NetCast|Web0S|webOS/i.test(navigator.userAgent);

let wanted = false;
let lock = null;
let asked = 0; // когда попросили и ещё не дождались ответа
let lamp = null;
let looking = 0;
let seen = 0; // докуда дошёл ролик, когда смотрели в прошлый раз
let stuck = 0; // сколько раз подряд он стоял на месте
let covered = false; // кубики летят, и ролик закрыт совсем, см. shade()

const hidden = () => document.visibilityState !== 'visible';

async function ask() {
  if (!wanted || lock || !navigator.wakeLock || hidden() || Date.now() - asked < HOPE) return;
  asked = Date.now();
  let got = null;
  try {
    got = await navigator.wakeLock.request('screen');
  } catch (e) {
    // Разрешат после первого касания — спросим ещё раз тогда.
  }
  asked = 0;
  if (!got) return;
  if (!wanted || lock) {
    got.release(); // пока ждали, игру закрыли
    return;
  }
  lock = got;
  got.addEventListener('release', () => {
    if (lock !== got) return;
    lock = null;
    setTimeout(ask, AGAIN);
  });
}

/** Ролик должен идти без остановки: телевизор мог поставить его на паузу. */
function play() {
  if (!lamp || hidden()) return;
  const started = lamp.children[0].play();
  if (started && started.catch) started.catch(() => {});
}

/**
 * Пора ли менять ролик. Пока страницы не было видно, телевизор мог отдать видео другим программам: такой ролик стоит, и заводить
 * его надо с начала. А тот, что идёт, не должен дойти до конца.
 */
function look() {
  if (!lamp || hidden()) return;
  const { currentTime, duration } = lamp.children[0], done = duration ? currentTime / duration : 0;
  stuck = currentTime === seen ? stuck + 1 : 0;
  seen = currentTime;
  if (stuck ? stuck > TRIES : done < (covered ? LATE : RIPE)) return;
  snuff();
  shine();
}

function shine() {
  lamp = document.createElement('div');
  lamp.className = 'lamp';
  lamp.setAttribute('aria-hidden', 'true');
  lamp.innerHTML = `
    <video muted loop autoplay playsinline disableremoteplayback tabindex="-1">
      <source src="video/awake.mp4" type="video/mp4">
      <source src="video/awake.webm" type="video/webm">
    </video>
    <i></i>`;
  const video = lamp.children[0];
  video.muted = true; // без звука ролик разрешат запустить и без нажатия на пульт
  video.addEventListener('pause', () => setTimeout(play, 1000));
  shade(covered);
  document.body.append(lamp);
  play();
}

function snuff() {
  if (lamp) lamp.remove();
  lamp = null;
}

function light(on) {
  root.classList.toggle('lit', on);
  if (!on) {
    clearInterval(looking);
    snuff();
  } else if (!lamp) {
    seen = stuck = 0;
    looking = setInterval(look, LOOK);
    shine();
  }
}

const again = () => {
  ask();
  play();
};
// Страница вернулась из фона, её развернули, нажали на неё или появилась сеть: всё, что телевизор успел забрать, просим снова.
['visibilitychange', 'fullscreenchange', 'webkitfullscreenchange', 'click', 'keydown'].forEach((what) => document.addEventListener(what, again));
['pageshow', 'focus', 'online'].forEach((what) => window.addEventListener(what, again));

/**
 * Пока кубики летят, крышка закрывает ролик совсем: смешивать их каждый кадр телевизору
 * тяжело. Сам ролик при этом идёт.
 */
export function shade(on) {
  covered = on;
  if (lamp) lamp.children[1].style.opacity = on ? 1 : '';
}

/** tv — это большой экран, за которым никто не сидит с пультом. */
export function stayAwake(on, { tv = false } = {}) {
  wanted = on;
  if (on) ask();
  else if (lock) lock.release();
  light(on && tv);
}
