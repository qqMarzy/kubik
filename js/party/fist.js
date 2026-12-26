// Кубики под пальцем: на джойстике их можно взять, потрясти и бросить вверх, к телевизору.
// Или встряхнуть сам телефон, если это включили в настройках, см. shake.js.

import { t } from '../lang.js';

const HELD = 220; // мс: держим дольше — значит, трясём: пусть это видят все
const FLICK = 0.9; // пикселей в мс: быстрее вверх — это бросок, даже если палец ещё на экране

const clamp = (v, a, b) => Math.min(Math.max(v, a), b);

/**
 * hand — кубики, call — кнопка-невидимка над ними, low() — ниже этой линии отпустил: передумал;
 * act и say — отправить телевизору и написать наверху экрана;
 * may(phone) — можно ли сейчас взять кубики, phone — встряхивают сам телефон;
 * take() — берут: ответить, какие кубики и где им трястись, { dice, spots };
 * roll() — бросили, back() — передумали; words — { fly, stay, stop }: что будет, если отпустить,
 * если отпустить внизу и если перестать трясти телефон.
 */
export function createFist({ view, hand, call, low, act, say, may, take, roll, back, words }) {
  let grip = null; // кто держит: { id, x, y, dice, last, told, keep }

  /** Кубики поднялись со стола и трясутся; how — чем их держат. */
  function hold(how) {
    const { dice, spots } = take();
    grip = Object.assign({ dice }, how);
    hand.shake(dice, spots, { loud: true });
  }

  /** Трясём уже заметно долго: это видно и на телевизоре, и на других телефонах. */
  function boast(how) {
    grip.told = true;
    act({ do: 'hold', on: 1, light: 1 });
    say(t('Тряси!'), how);
  }

  function fling() {
    grip = null;
    roll();
  }

  /** Коснулись кубиков: они в руке, и их можно потрясти. */
  function grab(event) {
    if (!event.isPrimary || event.button || grip || !may(false)) return;
    hold({ id: event.pointerId, x: event.clientX, y: event.clientY, last: event, keep: false, told: false });
    if (call.setPointerCapture) call.setPointerCapture(event.pointerId);
    const { id } = grip;
    setTimeout(() => grip && grip.id === id && boast(words.fly()), HELD);
  }

  function drag(event) {
    if (!grip || event.pointerId !== grip.id) return;
    const { last, dice } = grip;
    const time = Math.max(1, event.timeStamp - last.timeStamp);
    const speed = Math.hypot(event.clientX - last.clientX, event.clientY - last.clientY) / time;
    const from = view.spotAt(grip.x, grip.y), to = view.spotAt(event.clientX, event.clientY);
    const edge = view.spotAt(document.documentElement.clientWidth, event.clientY).x; // за край экрана не уходят
    const room = Math.max(0.3, edge - 0.75 - Math.max(...dice.map((die) => Math.abs(hand.look(die).x))));
    hand.lead(clamp(to.x - from.x, -room, room), to.z - from.z, clamp(0.8 + speed * 0.9, 0.8, 2));
    if ((last.clientY - event.clientY) / time > FLICK && grip.y - event.clientY > 34) {
      fling();
      return;
    }
    grip.last = event;
    // Опустил кубики к кнопкам — значит, передумал.
    const keep = event.clientY > low();
    if (keep === grip.keep) return;
    grip.keep = keep;
    if (!grip.told && !keep) return;
    if (keep) say(t('Не бросать?'), words.stay());
    else say(t('Тряси!'), words.fly());
  }

  function release(event) {
    if (!grip || event.pointerId !== grip.id) return;
    if (event.type === 'pointerup' && !grip.keep) {
      fling();
      return;
    }
    const { told } = grip;
    grip = null;
    if (told) act({ do: 'hold', on: 0, light: 1 });
    back();
  }

  call.addEventListener('pointerdown', grab);
  call.addEventListener('pointermove', drag);
  call.addEventListener('pointerup', release);
  call.addEventListener('pointercancel', release);
  // Клавиатура и экранный диктор.
  call.addEventListener('click', (event) => event.detail === 0 && roll());

  return {
    /** Держат ли сейчас кубики. */
    get held() {
      return Boolean(grip);
    },

    /** Больше не держат: кубики полетели или экран сменился. */
    open: () => (grip = null),

    /** Встряхнули сам телефон: кубики трясутся вместе с ним и вылетают, когда рука остановится. */
    motion: {
      start() {
        if (grip || !may(true)) return false;
        hold({ id: 'phone' });
        boast(words.stop());
        return true;
      },
      force: (force) => grip && grip.id === 'phone' && hand.lead(0, 0, force),
      stop: () => grip && grip.id === 'phone' && fling(),
    },
  };
}
