// Дверь: по коду с экрана знает, чья это комната и впускают ли туда сейчас. Стоит отдельно от комнаты: сколько бы
// чужих ни стучалось, комната спит или играет дальше. А ещё код можно сменить, никого не отключая.
//
// Cloudflare здесь не упомянут: хранилище и часы даёт тот, кто дверь поставил, — worker.js или tools/check-relay.mjs.

const REST = 15000; // мс: в комнату вошло слишком много новых — столько отвечаем сами, её не спрашивая

/**
 * store         — хранилище: get(имя), put({ имя: значение }), wipe();
 * now()         — который час, мс;
 * digest(текст) — обещание отпечатка: сам билет дверь не хранит;
 * admit(комната, просьба) — спросить комнату, впустит ли она.
 */
export function createDoor({ store, now, digest, admit }) {
  let door = store.get('door') || null; // { room, ticket: отпечаток билета, state, shut }
  let quiet = 0; // до какого времени комнату не беспокоим

  const keep = (next) => store.put({ door: (door = next) });

  return {
    /** Комната занимает код. Его держит другая — пусть возьмёт следующий. */
    claim({ room, ticket, state, shut }) {
      if (door && door.room !== room) return { ok: false };
      keep({ room, ticket, state, shut });
      return { ok: true };
    },

    /** Началась партия, кончились места, владелец закрыл вход — или наоборот. */
    tell({ room, state, shut }) {
      if (door && door.room === room) keep(Object.assign({}, door, { state, shut }));
      return { ok: true };
    },

    /** Код больше не ведёт в эту комнату. */
    drop({ room }) {
      if (door && door.room === room) {
        door = null;
        store.wipe();
      }
      return { ok: true };
    },

    /**
     * Кто-то набрал код или навёл камеру. ask — { as: 'phone' или 'screen', code, mark, ticket, room }: ticket есть у
     * камеры, room — комната, которую телефон помнит. Ответ — { why: почему нет } или то, что дала комната.
     */
    async knock(ask) {
      const seal = ask.ticket ? await digest(ask.ticket) : '';
      if (!door || (seal && seal !== door.ticket)) return { why: 'none' };
      if (ask.room === door.room) return { why: 'back' }; // он здесь уже был: у него есть пропуск
      if (door.shut) return { why: 'closed' };
      if (ask.as === 'phone' && door.state !== 'open') return { why: door.state };
      if (now() < quiet) return { why: 'slow' };
      const told = await admit(door.room, { as: ask.as, code: ask.code, mark: ask.mark });
      if (told.why === 'slow') quiet = now() + REST;
      if (told.dead) {
        door = null;
        store.wipe();
      }
      return told.why ? { why: told.why } : told;
    },
  };
}
