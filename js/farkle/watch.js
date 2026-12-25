// Чужой ход на экране телефона: шесть маленьких кубиков повторяют всё, что делает тот,
// кто сейчас бросает. Обведены те, что за этот ход уже принесли очки, они же слева.

import { DICE } from './game.js';

const ALL = Array.from({ length: DICE }, (_, i) => i);
const random = (a, b) => a + Math.random() * (b - a);

/** hand — кубики, box — место для них на экране. */
export function createWatch({ view, hand, box }) {
  let order = ALL; // какой кубик на каком месте, слева направо
  let scored = 0; // сколько первых принесли очки
  let seen = ''; // что уже показано
  let laid = ''; // и какой бросок уже лежит
  let step = 1.3; // между серединами соседних кубиков, в их ширинах

  const spotAt = (place) => ({ x: (place - (DICE - 1) / 2) * step, z: 0 });
  const spotOf = (die) => spotAt(order.indexOf(die));

  /** Кубики скользят на свои места; числа сверху не меняются. */
  const settle = (dice) => dice.forEach((die) => {
    const spot = spotOf(die);
    if (Math.abs(hand.look(die).x - spot.x) > 0.02 || hand.shaking(die)) hand.fly(die, spot, { time: 0.3, height: 0.25 });
  });
  const shake = (dice) => hand.shake(dice, dice.map(spotOf));

  function paint(dimmed = []) {
    order.forEach((die, place) => {
      hand.mark(die, place < scored);
      hand.dim(die, dimmed.includes(die));
    });
  }

  /** Кубики roll упали; кубиков с очками потом больше, и они переезжают влево. */
  async function land({ phase, kept, roll, picked }, now) {
    scored = kept.length;
    const lying = order.slice(0, scored), flying = order.slice(scored);
    paint();
    settle(lying);
    await Promise.all(flying.map((die, i) => hand.fly(
      die,
      Object.assign({ value: roll[i], angle: random(-6, 6) }, spotOf(die)),
      { delay: i * 0.05, time: 0.34, height: 0.8, twirl: 1 }
    )));
    if (laid !== now) return;
    if (phase === 'bust') {
      scored = 0;
      paint(ALL);
      return;
    }
    const good = flying.filter((_, i) => picked[i]);
    order = lying.concat(good, flying.filter((_, i) => !picked[i]));
    scored += good.length;
    paint();
    if (hand.shaking(flying[0])) return; // пока они ложились, их уже снова взяли в руку
    settle(order);
  }

  return {
    /** Камера для шести кубиков в ряд. */
    aim() {
      const rect = box.getBoundingClientRect();
      const unit = Math.min(rect.width / (DICE * 1.4), rect.height / 1.85, 56);
      step = Math.min(rect.width / (DICE + 0.15) / unit, 1.42);
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 + unit * 0.1, unit, far: 20 };
    },

    /** Начать заново: где кубикам лечь и какими числами вверх. */
    deal({ kept, roll }) {
      order = ALL;
      scored = 0;
      seen = laid = '';
      const values = kept.concat(roll);
      return ALL.map((place) => Object.assign({ value: values[place] || 1 + Math.floor(random(0, 6)) }, spotAt(place)));
    },

    /** Экран изменился: всё сразу на новые места. */
    place: () => ALL.forEach((die) => hand.put(die, Object.assign({ q: hand.turn(die) }, spotOf(die)))),

    /** Пришло новое положение на столе. */
    show(play) {
      const { turn, phase, kept, roll, hold } = play;
      const next = [turn, phase, kept.join(''), roll.join(''), Boolean(hold)].join();
      if (next === seen) return;
      seen = next;

      if (phase === 'ready') {
        // Все шесть в телефоне у того, чей ход, а здесь просто ждут.
        laid = '';
        scored = 0;
        paint(hold ? [] : ALL);
        if (hold) shake(ALL);
        else settle(ALL);
        return;
      }

      // Отложенные кубики точно такие же, как на телевизоре.
      if (laid === '' || phase === 'fly') {
        kept.forEach((value, place) => {
          if (hand.look(order[place]).value !== value) hand.put(order[place], Object.assign({ value }, spotAt(place)));
        });
      }
      if (phase === 'fly') {
        scored = kept.length;
        paint();
        settle(order.slice(0, scored));
        shake(order.slice(scored));
        return;
      }
      const now = [turn, kept.join(''), roll.join('')].join();
      if (now !== laid) {
        laid = now;
        land(play, now);
      } else if (hold) shake(scored < DICE ? order.slice(scored) : ALL);
      else settle(order);
    },
  };
}
