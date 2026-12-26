// Экран не гаснет, пока идёт игра на приставке: телефон ждёт своего хода, а на
// телевизоре никто не трогает пульт.
//
// Телефоны и компьютеры об этом можно попросить прямо (wakeLock). Телевизоры просьбу не
// понимают или пропускают мимо ушей, зато не включают заставку, пока на весь экран идёт
// видео. Поэтому под столом там крутится немой ролик, см. «Ночник» в css/party.css.

const root = document.documentElement;

let wanted = false;
let lock = null;
let lamp = null;

async function ask() {
  if (!wanted || lock || !navigator.wakeLock || document.visibilityState !== 'visible') return;
  try {
    lock = await navigator.wakeLock.request('screen');
    lock.addEventListener('release', () => (lock = null));
    if (!wanted) lock.release();
  } catch (e) {
    // Разрешат после первого касания — спросим ещё раз тогда.
  }
}

/** Ролик должен идти без остановки: телевизор мог поставить его на паузу. */
function play() {
  if (!lamp || document.visibilityState !== 'visible') return;
  const started = lamp.children[0].play();
  if (started && started.catch) started.catch(() => {});
}

function light(on) {
  root.classList.toggle('lit', on);
  if (!on) {
    if (lamp) lamp.remove();
    lamp = null;
    return;
  }
  if (lamp) return;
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
  document.body.append(lamp);
  play();
}

const again = () => {
  ask();
  play();
};
document.addEventListener('visibilitychange', again);
document.addEventListener('click', again);

/**
 * Пока кубики летят, крышка закрывает ролик совсем: смешивать их каждый кадр телевизору
 * тяжело. Сам ролик при этом идёт.
 */
export function shade(on) {
  if (lamp) lamp.children[1].style.opacity = on ? 1 : '';
}

/** tv — это большой экран, за которым никто не сидит с пультом. */
export function stayAwake(on, { tv = false } = {}) {
  wanted = on;
  if (on) ask();
  else if (lock) lock.release();
  light(on && tv);
}
