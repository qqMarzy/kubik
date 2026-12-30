// Другие телевизоры комнаты глазами основного: кому слать картинку и кто от неё отстал. Сама запись картинки — в mirror.js, а
// как её показывают на той стороне — в screen.js.

import { createMirror } from './mirror.js';

const LAG = 11000; // мс: столько экран не подтверждает, что показал, — считаем, что связи с ним нет
const FIRST = 40000; // …а целую картинку ждём дольше: карта вечера большая, а сеть бывает медленной
const AGAIN = 3000; // не чаще этого готовим её для одного и того же экрана

/** send(текст, кому, терпит ли) — вернёт, ушло ли; drop(номер) — закрыть соединение; onJoin(номер на экране) — подключился ещё один. */
export function createScreens({ send, drop, onJoin }) {
  const mirror = createMirror({ send });
  let states = {}; // номер → { since: когда послали целую картинку, k: что он с тех пор показал }
  let sent = []; // [когда, сколько кусков уже ушло]: раз в секунду
  let watch = 0;
  let said = ''; // что мы им уже рассказали

  function full(id) {
    states[id] = { since: Date.now(), k: 0 };
    mirror.full(id);
  }

  /** Кто не показал того, что ушло одиннадцать секунд назад, с тем связи нет. Вернётся — получит картинку целиком. */
  function look() {
    const now = Date.now();
    sent.push([now, mirror.sent]);
    while (sent.length > 1 && sent[1][0] <= now - LAG) sent.shift();
    const [[then, due]] = sent;
    if (then > now - LAG) return;
    Object.keys(states).forEach((id) => {
      const { since, k } = states[id];
      if (k >= due || now - since < (k ? LAG : FIRST)) return;
      delete states[id];
      drop(id);
    });
  }

  return {
    /** Что связь говорит о других экранах: list — все { id, no, on }, news — о каком из них новость; null — это весь список сразу. */
    show(list, news) {
      const on = list.filter((one) => one.on).map(({ id }) => id);
      Object.keys(states).forEach((id) => on.includes(id) || delete states[id]);
      mirror.show(on);
      on.forEach((id) => (!states[id] || (news && news.id === id)) && full(id));
      if (Boolean(on.length) !== Boolean(watch)) {
        clearInterval(watch);
        watch = on.length ? setInterval(look, 1000) : 0;
        sent = [];
      }
      if (news && news.on) onJoin(news.no);
    },

    /** Экран показал всё до куска k. 0 — картинка у него сбилась, нужна целиком. */
    hear(id, k) {
      const one = states[id];
      if (!one) return;
      if (k) one.k = k;
      else if (Date.now() - one.since > AGAIN) full(id);
    },

    /** Рассказать экранам что-то кроме картинки, см. mirror.js. Одно и то же не повторяем. */
    tell(what) {
      const text = JSON.stringify(what);
      if (text === said) return;
      said = text;
      mirror.tell(what);
    },

    /** Комнаты у нас больше нет. */
    close() {
      clearInterval(watch);
      watch = 0;
      states = {};
      mirror.close();
    },
  };
}
