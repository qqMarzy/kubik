// Сломался один экран, стол или джойстик — всё остальное должно работать дальше. Здесь то, чем они
// отгорожены друг от друга. Сами ошибки не прячем: они остаются в журнале браузера.

/** Сделать run(). Сломалось — записать ошибку в журнал и вернуть instead. */
export function safely(run, instead) {
  try {
    return run();
  } catch (error) {
    console.error(error);
    return instead;
  }
}

/**
 * Дождаться promise, но не дольше seconds секунд: сломанная анимация не закончится никогда. Пока страница
 * не на виду, кадров нет и ничего не движется, поэтому это время не считается.
 */
export async function within(seconds, promise) {
  let clock = 0;
  const late = new Promise((done, fail) => {
    let left = seconds;
    clock = setInterval(() => document.hidden || --left || fail(new Error('Экран застрял')), 1000);
  });
  try {
    return await Promise.race([promise, late]);
  } finally {
    clearInterval(clock);
  }
}

/** Прибрать за сломанным экраном то, что общее для всех: надпись над столом, открытый лист и шторку над холстом. */
export function sweep() {
  document.getElementById('stamp').hidden = true;
  document.querySelectorAll('dialog[open]').forEach((sheet) => sheet.close());
  document.body.classList.remove('covered', 'veiled');
}
