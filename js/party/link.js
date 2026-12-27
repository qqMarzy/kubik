// Связь внутри одной комнаты. Из шестизначного кода получаются и тайный адрес, по
// которому ходят записки, и ключ к ним: кто кода не знает, не найдёт комнату и не
// прочтёт, что в ней пишут.

import { createMail } from './mail.js';

const SALT = 'kubik-1'; // сменить, если изменится смысл записок: старые страницы не помешают новым
const ROUNDS = 60000; // перебирать коды подряд долго, а вход не тормозит даже на телевизоре
const COPIES = 300; // столько последних записок помним, чтобы отбросить их копии

// Номер версии приставки. Прибавить единицу, если старая страница новую игру не покажет: тогда
// та сторона, что отстала, откроется заново сама.
export const EDITION = 7;

/** На другой стороне игра новее: открываем страницу заново, но только раз — вдруг обновление сюда ещё не доехало. */
export function catchUp(version) {
  try {
    if (!(version > EDITION) || Number(sessionStorage.getItem('edition')) >= version) return;
    sessionStorage.setItem('edition', version);
    location.reload();
  } catch (e) {
    // Память закрыта: не рискуем перезагружаться по кругу.
  }
}

// Из чего состоят строки в записках: номера, слова вроде 'lobby' или 'blue-side' и сжатая карта вечера. Куда такую
// строку ни вставь, разметкой она не станет. Имя человек пишет сам, и в нём бывает что угодно, поэтому имена выводим
// только через textContent; sdp — приглашение к прямому проводу, его читает сам браузер.
const PLAIN = /^[\w|;,.-]*$/;
const FREE = ['name', 'names', 'sdp'];

/**
 * Похожа ли записка на наши. Прислать её мог любой, кто знает код, поэтому проверяем всё, что пришло: и почтой, и по
 * прямому проводу. Не похожа — выбрасываем целиком, чинить чужое незачем: настоящая придёт следом.
 */
export function decent(value, key = '') {
  if (typeof value === 'string') return FREE.includes(key) || PLAIN.test(value);
  if (!value || typeof value !== 'object') return true;
  return Object.keys(value).every((one) => PLAIN.test(one) && decent(value[one], Array.isArray(value) ? key : one));
}

const encoder = new TextEncoder(), decoder = new TextDecoder();
const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

async function unlock(code) {
  const secret = await crypto.subtle.importKey('raw', encoder.encode(code), 'PBKDF2', false, ['deriveBits']);
  const recipe = { name: 'PBKDF2', hash: 'SHA-256', salt: encoder.encode(SALT), iterations: ROUNDS };
  const bits = new Uint8Array(await crypto.subtle.deriveBits(recipe, secret, 384));
  const key = await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']);
  return { key, room: hex(bits.slice(32)) };
}

/**
 * side — кто мы: 'tv' или 'pad'; телевизор слышит только телефоны и наоборот.
 * onNote(записка) — пришла новая; onChange(n) — сколько серверов сейчас на связи.
 */
export function createLink({ code, side, onNote, onChange }) {
  const seen = new Set();
  let mail = null;
  let key = null;
  let closed = false;
  const topic = (room, to) => `kubik/${room}/${to}`;
  let target = '';

  const opening = unlock(code).then((found) => {
    if (closed) return;
    key = found.key;
    target = topic(found.room, side === 'tv' ? 'pad' : 'tv');
    mail = createMail(topic(found.room, side), { onNote: receive, onChange });
  });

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
    if (!decent(note)) console.warn('В записке лишнее, выбрасываю:', note); // новое поле с текстом назвать name или names
    else if (!closed) onNote(note);
  }

  return {
    async send(note) {
      await opening;
      if (closed) return;
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(JSON.stringify(note))));
      const bytes = new Uint8Array(12 + body.length);
      bytes.set(iv);
      bytes.set(body, 12);
      if (!closed) mail.send(target, bytes);
    },

    close() {
      closed = true;
      if (mail) mail.close();
    },
  };
}
