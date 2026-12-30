// Прежняя связь: через чужие бесплатные серверы MQTT, см. mail.js. Живёт, пока приставка не переехала на свой сервер, а
// потом её можно стереть вместе с mail.js и строчкой в link.js.
//
// Из шестизначного кода получаются и тайный адрес, по которому ходят записки, и ключ к ним: кто кода не знает, не найдёт
// комнату и не прочтёт, что в ней пишут. Спросить, кто есть кто, здесь некого. Поэтому код придумывает телевизор, номер —
// сам телефон, а владелец — тот из тех, кто на связи, кто вошёл раньше всех. Передать права, забанить, голосовать, сменить
// или скрыть код так нельзя.

import { createMail } from './mail.js';

const SALT = 'kubik-1'; // сменить, если изменится смысл записок: старые страницы не помешают новым
const ROUNDS = 60000; // перебирать коды подряд долго, а вход не тормозит даже на телевизоре
const COPIES = 300; // столько последних записок помним, чтобы отбросить их копии

const encoder = new TextEncoder(), decoder = new TextDecoder();
const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
const newCode = () => String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));

async function unlock(code) {
  const secret = await crypto.subtle.importKey('raw', encoder.encode(code), 'PBKDF2', false, ['deriveBits']);
  const recipe = { name: 'PBKDF2', hash: 'SHA-256', salt: encoder.encode(SALT), iterations: ROUNDS };
  const bits = new Uint8Array(await crypto.subtle.deriveBits(recipe, secret, 384));
  const key = await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']);
  return { key, room: hex(bits.slice(32)) };
}

/** То же лицо, что у relay.js: что значат части, написано в link.js. */
export function createOld({ side, key: { code = newCode(), id }, onRoom, onDoor, onNote, onOwner, onEnd, onChange }) {
  const tv = side === 'tv';
  const seen = new Set();
  let mail = null;
  let key = null;
  let closed = false;
  let leaving = false; // слушать уже незачем, но последняя записка ещё должна уйти
  let host = ''; // владелец
  let target = '';
  const topic = (room, to) => `kubik/${room}/${to}`;

  const opening = unlock(code).then((found) => {
    if (closed) return;
    key = found.key;
    target = topic(found.room, tv ? 'pad' : 'tv');
    mail = createMail(topic(found.room, side), { onNote: receive, onChange });
  });

  Promise.resolve().then(() => {
    if (closed) return;
    onRoom({ code, id });
    if (tv) onDoor({ code, ticket: '', hidden: false, shut: false });
  });

  function lead(next) {
    if (next === host) return;
    host = next;
    onOwner({ id: host, term: 0, why: '', wait: 0 });
  }

  async function receive(bytes) {
    if (bytes.length < 29) return;
    const stamp = hex(bytes.subarray(0, 12));
    if (seen.has(stamp)) return; // та же записка с другого сервера
    seen.add(stamp);
    if (seen.size > COPIES) seen.delete(seen.values().next().value);
    let note;
    try {
      const open = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(0, 12) }, key, bytes.subarray(12));
      note = JSON.parse(decoder.decode(open));
    } catch (e) {
      return; // не для нас или мусор
    }
    if (closed || leaving || !note) return;
    if (!tv && note.closed) {
      onEnd('gone');
      return;
    }
    if (!tv && /^\w{0,24}$/.test(note.host)) lead(note.host);
    onNote(note, note.id);
  }

  async function post(note) {
    await opening;
    if (closed) return;
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(JSON.stringify(note))));
    const bytes = new Uint8Array(12 + body.length);
    bytes.set(iv);
    bytes.set(body, 12);
    if (!closed) mail.send(target, bytes);
  }

  function close() {
    closed = true;
    if (mail) mail.close();
  }

  function part() {
    leaving = true;
    setTimeout(close, 400);
  }

  return {
    /** Записка здесь одна на всех, поэтому и то, что одному, уходит вместе с ней. */
    send(note, to, extras = {}) {
      if (!tv) {
        post(Object.assign({ id }, note));
        return;
      }
      if (!note.s) return; // не состояние, а что-то для одного: шепнуть здесь нельзя, услышат все
      const all = Object.assign({ host, out: {}, wires: {} }, note);
      Object.keys(extras).forEach((one) => {
        const { out, wires, play } = extras[one];
        Object.assign(all.out, out);
        Object.assign(all.wires, wires);
        if (play) all.play = Object.assign({}, all.play, { own: Object.assign({}, all.play.own, play.own) });
      });
      post(all);
    },

    /** Владелец — кто вошёл раньше всех и сейчас на связи. here — кто на связи. */
    table: ({ seats, here }) => lead(seats.find((one) => here.includes(one)) || seats[0] || ''),
    drop() {},
    quiet() {},
    back() {},

    /** Страницу закрыли: на телевизоре это видно сразу, а не через десять секунд. */
    bye: () => !tv && post({ id, bye: true }),

    /** Комнаты больше не будет: телефоны вернутся к вводу кода. */
    end() {
      post({ s: Date.now() + 1, closed: true });
      part();
    },

    close: tv ? close : part,
  };
}
