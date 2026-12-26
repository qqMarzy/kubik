// Телефон в комнате: рассказывает телевизору, кто он и что нажато, и слушает ответ.

import { EDITION, createLink } from './link.js';
import { lang } from '../lang.js';

const BEAT = 4000; // как часто напоминаем о себе
const AGAIN = 700; // нажатие повторяем, пока телевизор его не подтвердит
const QUIET = 9500; // столько телевизор молчит — связи с ним нет
const FEW = 3; // больше реакций без ответа не копим: вернётся связь — и они посыплются разом

/**
 * onState(состояние) — новости от телевизора; onQuiet(да/нет) — он пропал или вернулся;
 * onLink(n) — сколько серверов на связи: 0 — телефон без интернета.
 */
export function createGuest({ code, id, name, onState, onQuiet, onLink }) {
  let acts = []; // нажатия, которых телевизор ещё не видел: [номер, что нажато]
  let count = 0;
  let last = 0; // номер последнего состояния
  let tv = '';
  let heard = Date.now();
  let nudged = 0;
  let quiet = false;

  const link = createLink({
    code,
    side: 'pad',
    onNote: receive,
    onChange(n) {
      onLink(n);
      if (n) send();
    },
  });

  const send = () => link.send({ id, name, v: EDITION, lang: lang.id, got: last, acts });

  function receive(state) {
    if (!state || !state.s) return;
    if (state.tv === tv && state.s <= last) return; // пришло позже, чем более новое
    tv = state.tv;
    last = state.s;
    heard = Date.now();
    if (state.acks) acts = acts.filter(([n]) => n > (state.acks[id] || 0));
    if (quiet) onQuiet((quiet = false));
    // Нас там нет или мы «пропали» — например, страницу на телевизоре открыли заново.
    if (state.people && !(state.out && state.out[id])) {
      const seat = state.people.find((one) => one.id === id);
      if (!(seat && seat.on) && Date.now() - nudged > 800) {
        nudged = Date.now();
        send();
      }
    }
    onState(state);
  }

  const beat = setInterval(send, BEAT);
  const again = setInterval(() => acts.length && send(), AGAIN);
  const watch = setInterval(() => {
    const now = Date.now() - heard > QUIET;
    if (now !== quiet) onQuiet((quiet = now));
  }, 500);

  // Телефон разблокировали: сразу спрашиваем, что нового, и даем телевизору время ответить.
  const wake = () => {
    if (document.visibilityState !== 'visible') return;
    heard = Math.max(heard, Date.now() - QUIET + 4000);
    setTimeout(send, 60);
  };
  // Страницу закрыли: на телевизоре это видно сразу, а не через десять секунд.
  const bye = () => link.send({ id, bye: true });
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('pagehide', bye);

  return {
    code,

    /** Нажатие уйдёт сейчас и будет повторяться, пока не дойдёт. light — не важное: реакция, салют. */
    act(what) {
      if (what.light && acts.length >= FEW) return;
      count = Math.max(count + 1, Date.now());
      acts.push([count, what]);
      send();
    },

    /** Есть ли важные нажатия, на которые телевизор ещё не ответил. */
    get waiting() {
      return acts.some(([, what]) => !what.light);
    },

    rename(next) {
      name = next;
      send();
    },

    /** Рассказать о себе ещё раз: например, сменился язык. */
    hello: send,

    close() {
      clearInterval(beat);
      clearInterval(again);
      clearInterval(watch);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('pagehide', bye);
      bye();
      setTimeout(() => link.close(), 400);
    },
  };
}
