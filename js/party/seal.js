// Личное в общей записке. Телевизор рассылает всем одно и то же, но кубики в «Блефе» и корабль в «Морском бое» должен
// видеть только хозяин. Для этого у каждой стороны своя пара ключей: открытый ходит в записках, тайный не покидает
// устройства. Из своего тайного и чужого открытого обе стороны получают один и тот же общий ключ, а тот, кто видел только
// записки, — нет.

const CURVE = { name: 'ECDH', namedCurve: 'P-256' };
const encoder = new TextEncoder(), decoder = new TextDecoder();

// Байты строкой, в которой только буквы, цифры, «-» и «_»: другую link.js не пропустит.
const pack = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
const unpack = (text) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (sign) => sign.charCodeAt(0));

/** Похожа ли строка на открытый ключ: две его половинки через точку. */
export const isKey = (key) => typeof key === 'string' && /^[\w-]{43}\.[\w-]{43}$/.test(key);

/** Печать этого устройства, новая на каждый вход. Вместо неё null, если браузер таких ключей не знает. */
export async function createSeal() {
  try {
    const pair = await crypto.subtle.generateKey(CURVE, false, ['deriveKey']);
    const { x, y } = await crypto.subtle.exportKey('jwk', pair.publicKey);
    const shared = {}; // чужой открытый ключ → общий

    const agree = (theirs) => {
      if (!shared[theirs]) {
        const [a, b] = theirs.split('.');
        shared[theirs] = crypto.subtle.importKey('jwk', { kty: 'EC', crv: CURVE.namedCurve, x: a, y: b, ext: true }, CURVE, false, [])
          .then((key) => crypto.subtle.deriveKey({ name: CURVE.name, public: key }, pair.privateKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']));
      }
      return shared[theirs];
    };

    return {
      /** Открытый ключ: его показываем другой стороне. */
      key: `${x}.${y}`,

      /** Запечатать что угодно для того, чей это открытый ключ. */
      async close(theirs, what) {
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const body = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await agree(theirs), encoder.encode(JSON.stringify(what)));
        return `${pack(iv)}.${pack(new Uint8Array(body))}`;
      },

      /** Открыть запечатанное; null — это не нам или не от того, чей это ключ. */
      async open(theirs, text) {
        try {
          const [iv, body] = text.split('.').map(unpack);
          return JSON.parse(decoder.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await agree(theirs), body)));
        } catch (e) {
          return null;
        }
      },
    };
  } catch (e) {
    return null;
  }
}
