// Прямой провод от телефона к телевизору, мимо серверов: WebRTC. Записка по нему доходит за
// сотые доли секунды, а через сервер — чуть дольше. Это заметно только в играх на
// ловкость, где телефон всё время шлёт, куда сдвинули палец.
//
// Провод — подарок, а не обязанность: сеть или телевизор его не позволят, и те же записки
// пойдут обычной почтой, просто реже. Познакомиться друг с другом телефону и телевизору
// помогает та же почта: телефон присылает приглашение, телевизор — ответ, см. room.js.

import { decent } from './link.js';

const HELPERS = { iceServers: [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }] };
const GATHER = 1500; // мс: столько ждём, пока браузер соберёт адреса, по которым его можно найти
const FULL = 6000; // байт в очереди: дальше копить нет смысла, устаревшее никому не нужно
const MOST = 200; // записок в секунду: палец шлёт тридцать, а чаще — только тот, кто хочет помешать…
const LONG = 16 * 1024; // …и таких длинных у нас тоже не бывает

/** Собрать адреса и отдать описание этой стороны. */
function describe(pc) {
  return new Promise((done) => {
    const ready = () => done(pc.localDescription ? pc.localDescription.sdp : '');
    const check = () => pc.iceGatheringState === 'complete' && ready();
    pc.addEventListener('icegatheringstatechange', check);
    setTimeout(ready, GATHER);
    check();
  });
}

/** Слушать канал: открылся, закрылся, пришла записка. Кто ими заваливает, с тем говорить по проводу больше не будем. */
function listen(line, { onNote, onChange }) {
  let from = 0, count = 0;
  line.onopen = () => onChange(true);
  line.onclose = () => onChange(false);
  line.onmessage = ({ data }) => {
    const now = Date.now();
    if (now - from >= 1000) [from, count] = [now, 0];
    if (++count > MOST || typeof data !== 'string' || data.length > LONG) {
      line.onmessage = null;
      line.close();
      return;
    }
    let note = null;
    try {
      note = JSON.parse(data);
    } catch (e) {
      return;
    }
    if (note && decent(note)) onNote(note);
  };
}

const push = (line, note) => {
  if (line && line.readyState === 'open' && line.bufferedAmount < FULL) line.send(JSON.stringify(note));
};

/** Закрыть и забыть; ошибки уже никому не интересны. */
function drop(pc) {
  try {
    if (pc) pc.close();
  } catch (e) {
    // Уже закрыт.
  }
}

/** Сторона телефона. onNote(записка) — от телевизора, onChange(да/нет) — провод есть или пропал. */
export function createWire({ onNote, onChange }) {
  let pc = null;
  let line = null;
  let open = false;

  const change = (now) => {
    if (open === now) return;
    open = now;
    onChange(now);
  };

  function close() {
    drop(pc);
    pc = line = null;
    change(false);
  }

  return {
    get open() {
      return open;
    },

    /** Приглашение для телевизора; пустая строка — этот браузер так не умеет. */
    async invite() {
      close();
      try {
        const mine = new RTCPeerConnection(HELPERS);
        pc = mine;
        line = mine.createDataChannel('keys', { ordered: false, maxRetransmits: 0 });
        listen(line, { onNote, onChange: (now) => pc === mine && change(now) });
        mine.oniceconnectionstatechange = () => pc === mine && mine.iceConnectionState === 'failed' && close();
        await mine.setLocalDescription(await mine.createOffer());
        return await describe(mine);
      } catch (e) {
        close();
        return '';
      }
    },

    /** Телевизор ответил. */
    async accept(sdp) {
      if (!pc || pc.signalingState !== 'have-local-offer') return;
      try {
        await pc.setRemoteDescription({ type: 'answer', sdp });
      } catch (e) {
        close();
      }
    },

    send: (note) => push(line, note),
    close,
  };
}

/** Сторона телевизора: провода ко всем телефонам. onNote(чей, записка). */
export function createSwitchboard({ onNote }) {
  const lines = {}; // номер телефона → { pc, line }

  /** Этого телефона за столом больше нет: его провод никуда не ведёт. */
  function cut(id) {
    if (lines[id]) drop(lines[id].pc);
    delete lines[id];
  }

  return {
    /** Ответ на приглашение телефона id; пустая строка — не вышло. */
    async answer(id, sdp) {
      cut(id);
      try {
        const pc = new RTCPeerConnection(HELPERS), mine = { pc, line: null };
        lines[id] = mine;
        pc.ondatachannel = ({ channel }) => {
          mine.line = channel;
          listen(channel, { onNote: (note) => lines[id] === mine && onNote(id, note), onChange() {} });
        };
        await pc.setRemoteDescription({ type: 'offer', sdp });
        await pc.setLocalDescription(await pc.createAnswer());
        return await describe(pc);
      } catch (e) {
        return '';
      }
    },

    send: (id, note) => lines[id] && push(lines[id].line, note),
    has: (id) => Boolean(lines[id] && lines[id].line && lines[id].line.readyState === 'open'),
    drop: cut,
    close: () => Object.keys(lines).forEach(cut),
  };
}
