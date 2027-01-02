// Связь внутри одной комнаты: единственный вход в неё для телевизора и телефонов. Чем связь сделана, игре всё равно —
// своим сервером (relay.js) или по-старому, через чужие (old.js).

import { LENGTH, SIGNS, isCode, readCode } from './code.js';
import { createOld } from './old.js';
import { createRelay } from './relay.js';

// Номер версии приставки. Прибавить единицу, если старая страница новую игру не покажет: тогда
// та сторона, что отстала, откроется заново сама.
export const EDITION = 10;

// Свой сервер живёт там же, где сама игра: и на сайте для всех, и на пробном, и у проверок на своём компьютере. Адрес берём
// только у страницы, а не из ссылки: иначе чужая ссылка привела бы на чужой сервер. Открыли игру по адресу не отсюда — связь будет
// прежняя, с кодом из одних цифр. Новый адрес вписать и в CSP, в начало index.html.
/** Где живёт игра: сайт для всех и, с любым именем впереди, пробный. */
export const HOMES = ['koobik.app', '*.qqmarzy.workers.dev'];
/** Лежит ли страница там. */
export const atHome = (host) => HOMES.some((home) => (home[0] === '*' ? host.endsWith(home.slice(1)) : host === home));

// Какой связью пользоваться там, где есть обе: ?relay=new или ?relay=old в адресе, а без этого — USUAL. Страница лежит не у
// себя — например, её раздаёт простая программа на компьютере, — своего сервера там нет, и связь прежняя.
const USUAL = 'new';
const [, wish = USUAL] = location.search.match(/[?&]relay=(old|new)\b/) || [];
const server = wish === 'new' && (atHome(location.hostname) || location.hostname === 'localhost') ? location.origin : '';

/** Есть ли у этой страницы свой сервер: он сам раздаёт коды и номера, знает владельца и умеет больше прежней связи. */
export const strict = Boolean(server);
/** Из каких знаков бывает код комнаты: у прежней связи это шесть цифр… */
export const signs = strict ? SIGNS : '0123456789';
/** …похоже ли это на код… */
export const fitsCode = (code) => (strict ? isCode(code) : /^\d{6}$/.test(code));
/** …и что набрали или вставили, см. readCode() в code.js. */
export const spell = (text) => (strict ? readCode(text) : { code: text.replace(/\D/g, '').slice(0, LENGTH), ticket: '', odd: '' });
/** Ведёт ли адрес страницы в комнату: { code, ticket } или null. Билет бывает только в ссылке из QR-кода. */
export function roomIn(hash) {
  const [, code, ticket = ''] = hash.match(/^#(\w{6})(?:\.([\w-]{22}))?$/) || [];
  return code && fitsCode(code) ? { code, ticket } : null;
}
/** Можно ли с такой записью вернуться в комнату, см. onRoom. */
export const fitsKey = (key) => (strict ? /^\w{20,80}$/.test(key.room) && /^[\w-]{20,64}$/.test(key.pass) : /^\d{6}$/.test(key.code));
/** Что дописать к адресу игры в QR-коде, чтобы телефон пришёл той же связью. */
export const detour = wish === USUAL ? '' : `?relay=${wish}`;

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
const DEEP = 20; // столько раз одно в другое у нас не вкладывается, а тысячи скобок в скобках сломали бы и проверку

/**
 * Похожа ли записка на наши. Прислать её мог любой, кто вошёл в комнату, поэтому проверяем всё, что пришло: и почтой, и по
 * прямому проводу. Не похожа — выбрасываем целиком, чинить чужое незачем: настоящая придёт следом.
 */
export function decent(value, key = '', depth = 0) {
  if (typeof value === 'string') return FREE.includes(key) || PLAIN.test(value);
  if (!value || typeof value !== 'object') return true;
  return depth < DEEP && Object.keys(value).every((one) => PLAIN.test(one) && decent(value[one], Array.isArray(value) ? key : one, depth + 1));
}

/**
 * side — кто мы: 'tv' — основной телевизор, 'screen' — ещё один, он повторяет картинку основного, 'pad' — телефон.
 * key  — чем войти. Уже были в комнате — ключ, который в прошлый раз дал onRoom. Телефон в первый раз — { code, ticket, mark }:
 *        код, билет из QR-кода и метка браузера; можно вместе с прежним ключом: вдруг код от той же комнаты. Прежней связи
 *        телефон называет ещё и свой id. Телевизор в первый раз — {}: откроется новая комната. Ещё одному нужен код, как телефону.
 *
 * Дальше — что связь рассказывает:
 *   onRoom(ключ)                           впустили: { room, pass, id }, у прежней связи { code, id }. С ним и возвращаться;
 *   onDoor({ code, ticket, hidden, shut }) телевизору и владельцу: код на экране, скрыт ли он и закрыт ли вход;
 *   onNote(записка, от кого);
 *   onPeer(id, on, out, was)               телевизору: телефон на связи или пропал; out — 'left', 'kick' или 'ban';
 *                                          was — это вернулся тот, кого исключали под номером was;
 *   onOwner({ id, term, why, wait })       кто владелец и сколько секунд ещё ждём, если он пропал;
 *   onMain(on, id, swap)                   телефону и ещё одному телевизору: на связи ли основной, какой он и через сколько секунд
 *                                          пропавший можно будет заменить;
 *   onScreens(все, новость)                основному и владельцу: какие ещё есть телевизоры, { id, no, on }, и о каком из них новость;
 *   onAck(id, k)                           основному: какой кусок картинки экран показал последним, 0 — нужна вся картинка;
 *   onPicture(текст)                       экрану: кусок картинки, см. mirror.js;
 *   onVote(голосование), onReply(команда, почему нет, сколько ждать)   '' — сделано;
 *   onWait(почему)                         пока не впускают, спросим снова сами: 'closed', 'busy', 'full' или 'slow';
 *   onEnd(почему)                          сюда больше нельзя: 'none' — нет такой комнаты, 'gone' — её закрыли, 'pass' — пропуск
 *                                          не подошёл, 'kick', 'ban', 'taken' — открыто в другой вкладке, 'old' — страница устарела;
 *                                          телевизору ещё 'screen' — основной теперь другой, а экрану 'main' — основной теперь он;
 *   onChange(n)                            сколько серверов на связи: 0 — связи нет.
 *
 * Вернёт у всех { close(), bye(), back() }; у телевизора ещё send(записка, кому, что добавить кому-то одному), table(стол),
 * drop(id), end(), picture(кусок картинки, кому, терпит ли); у экрана — ack(k), leave(); у телефона — send(записка), quiet(), leave(), propose(id), ballot(номер, да или нет), а у владельца —
 * order(команда, подробности), см. relay.js.
 */
export function createLink(options) {
  const { onNote } = options;
  return (strict ? createRelay : createOld)(Object.assign({}, options, {
    server,
    onNote(note, from) {
      if (decent(note)) onNote(note, from);
      else console.warn('В записке лишнее, выбрасываю:', note); // новое поле с текстом назвать name или names
    },
  }));
}
