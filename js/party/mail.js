// Почта между телевизором и телефонами.
//
// Своего сервера у GitHub Pages нет, а напрямую браузеры друг друга не найдут.
// Поэтому записки идут через бесплатные публичные серверы MQTT — это обычная
// рассылка: кто подписан на тему, тот получает всё, что в неё отправили.
//
// Серверы чужие и ничего не обещают, так что подключаемся сразу ко всем: записка
// уходит через каждый, а лишние копии отбрасывает link.js. Пока жив хотя бы один
// общий для телевизора и телефона, игра идёт. Прочитать записки они не могут:
// link.js их шифрует.

export const OFFICES = [
  { url: 'wss://broker.hivemq.com:8884/mqtt' },
  { url: 'wss://broker.emqx.io:8084/mqtt' },
  { url: 'wss://test.mosquitto.org:8081/mqtt' },
  { url: 'wss://mqtt.eclipseprojects.io:443/mqtt' },
  { url: 'wss://public.cloud.shiftr.io:443/', user: 'public', password: 'public' },
];

const PING = 8000; // как часто спрашиваем сервер, на месте ли он
const DEAF = 24000; // столько тишины — связь оборвалась, даже если браузер этого не заметил
const PATIENCE = 9000; // столько ждём ответа при подключении
const SOON = 300; // первая попытка после обрыва; каждая следующая вдвое позже

const utf8 = new TextEncoder();
const text = (s) => {
  const b = utf8.encode(s);
  return [b.length >> 8, b.length & 255, ...b];
};

/** Пакет MQTT: вид, длина (по 7 бит в байте) и содержимое. */
function packet(kind, ...parts) {
  const length = parts.reduce((sum, part) => sum + part.length, 0);
  const head = [kind];
  let rest = length;
  do {
    const low = rest & 127;
    rest >>= 7;
    head.push(rest ? low | 128 : low);
  } while (rest);
  const out = new Uint8Array(head.length + length);
  out.set(head);
  let at = head.length;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** Одно подключение: само восстанавливается после обрыва. */
function line({ url, user, password }, topic, { onNote, onChange }) {
  let socket = null;
  let ready = false;
  let closed = false;
  let heard = 0; // когда сервер последний раз подавал голос
  let pause = SOON; // сколько ждать перед новой попыткой
  let timer = 0;
  let buffer = new Uint8Array(0);

  function connect() {
    clearTimeout(timer);
    if (closed) return;
    buffer = new Uint8Array(0);
    let mine;
    try {
      mine = new WebSocket(url, 'mqtt');
    } catch (e) {
      timer = setTimeout(connect, 15000);
      return;
    }
    socket = mine;
    mine.binaryType = 'arraybuffer';
    mine.onopen = () => {
      const name = 'kubik' + Math.random().toString(36).slice(2, 12);
      const flags = 2 | (user ? 0xc0 : 0); // каждый раз начинаем с чистого листа
      mine.send(packet(0x10, text('MQTT'), [4, flags, 0, 40], text(name), user ? text(user) : [], user ? text(password) : []));
    };
    mine.onmessage = (event) => {
      if (socket !== mine) return;
      heard = Date.now();
      read(new Uint8Array(event.data));
    };
    mine.onclose = () => socket === mine && retry();
    timer = setTimeout(() => socket === mine && !ready && retry(), PATIENCE);
  }

  /** Бросаем это подключение и скоро пробуем снова. */
  function retry() {
    const old = socket;
    socket = null;
    if (old) {
      try {
        old.close();
      } catch (e) {
        // Уже закрыто.
      }
    }
    if (ready) {
      ready = false;
      onChange();
    }
    clearTimeout(timer);
    if (closed) return;
    timer = setTimeout(connect, pause);
    pause = Math.min(pause * 2, 15000);
  }

  /** Пакеты приходят кусками и пачками: копим байты и отрезаем целые. */
  function read(bytes) {
    const joined = new Uint8Array(buffer.length + bytes.length);
    joined.set(buffer);
    joined.set(bytes, buffer.length);
    buffer = joined;
    for (;;) {
      let at = 1, size = 0, shift = 0, byte = 128;
      while (byte & 128) {
        if (at >= buffer.length || shift > 21) return;
        byte = buffer[at++];
        size |= (byte & 127) << shift;
        shift += 7;
      }
      if (buffer.length < at + size) return;
      take(buffer[0], buffer.subarray(at, at + size));
      buffer = buffer.slice(at + size);
    }
  }

  function take(kind, body) {
    switch (kind >> 4) {
      case 2: // сервер впустил или нет
        if (body[1]) retry();
        else socket.send(packet(0x82, [0, 1], text(topic), [0]));
        break;
      case 9: // подписка оформлена
        if (body[2] === 0x80) return retry();
        ready = true;
        pause = SOON;
        clearTimeout(timer);
        onChange();
        break;
      case 3: { // записка
        const skip = 2 + ((body[0] << 8) | body[1]) + (kind & 6 ? 2 : 0);
        onNote(body.slice(skip));
        break;
      }
    }
  }

  const ping = () => ready && socket.readyState === 1 && socket.send(packet(0xc0));
  const watch = setInterval(() => {
    if (!ready) return;
    if (Date.now() - heard > DEAF) retry();
    else ping();
  }, PING);

  connect();

  return {
    get ready() {
      return ready;
    },

    send(to, bytes) {
      if (ready && socket.readyState === 1) socket.send(packet(0x30, text(to), bytes));
    },

    /** Телефон проснулся или вернулась сеть: проверяем связь, не дожидаясь таймеров. */
    check() {
      if (closed) return;
      pause = SOON;
      if (!ready) {
        if (!socket || socket.readyState > 1) connect();
        return;
      }
      const before = heard, mine = socket;
      ping();
      setTimeout(() => socket === mine && ready && heard === before && retry(), 1800);
    },

    close() {
      closed = true;
      clearInterval(watch);
      if (ready && socket.readyState === 1) socket.send(packet(0xe0));
      retry();
    },
  };
}

/** topic — что слушаем; onNote(байты) — пришла записка; onChange(сколько серверов на связи). */
export function createMail(topic, { onNote, onChange }) {
  const lines = [];
  const count = () => lines.filter((one) => one.ready).length;
  OFFICES.forEach((office) => lines.push(line(office, topic, { onNote, onChange: () => onChange(count()) })));

  const wake = () => document.visibilityState === 'visible' && lines.forEach((one) => one.check());
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('online', wake);
  window.addEventListener('pageshow', wake);

  return {
    get open() {
      return count();
    },
    send: (to, bytes) => lines.forEach((one) => one.send(to, bytes)),
    close() {
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
      window.removeEventListener('pageshow', wake);
      lines.forEach((one) => one.close());
    },
  };
}
