// Экран не гаснет, пока идёт игра на приставке: телефон ждёт своего хода, а на
// телевизоре никто не трогает пульт.

let wanted = false;
let lock = null;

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

document.addEventListener('visibilitychange', ask);
document.addEventListener('click', ask);

export function stayAwake(on) {
  wanted = on;
  if (on) ask();
  else if (lock) lock.release();
}
