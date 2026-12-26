// Рычаги на телефоне. Почти все — одна большая плитка во весь экран: на неё можно не смотреть,
// смотреть нужно на телевизор.

import { write } from '../art.js';

const REACH = 52; // пикселей: дальше палец уводить незачем, фишка и так бежит изо всех сил
const DEAD = 0.16; // дрожание пальца на месте — не движение

const clamp = (v, a, b) => Math.min(Math.max(v, a), b);

function add(root, html) {
  const box = document.createElement('div');
  box.innerHTML = html.trim();
  const el = box.firstElementChild;
  root.append(el);
  return el;
}

/** Ловить пальцы на элементе: down, move и up получают событие; up приходит всегда. */
export function touch(el, { down, move = () => {}, up = () => {} }) {
  const held = new Set();
  el.addEventListener('pointerdown', (event) => {
    if (event.button) return;
    held.add(event.pointerId);
    if (el.setPointerCapture) {
      try {
        el.setPointerCapture(event.pointerId);
      } catch (e) {
        // Палец уже убрали.
      }
    }
    down(event, held.size);
  });
  el.addEventListener('pointermove', (event) => held.has(event.pointerId) && move(event));
  ['pointerup', 'pointercancel'].forEach((name) => el.addEventListener(name, (event) => held.delete(event.pointerId) && up(event, held.size)));
  el.addEventListener('contextmenu', (event) => event.preventDefault());
}

/**
 * Стик: где коснулись, там и середина, а дальше палец показывает, куда бежать. on([x, y]) — от −1 до 1.
 * tap() — короткое касание, если игре оно нужно.
 */
export function createStick(root, { on, tap = null, label = '' }) {
  const el = add(root, `<div class="touch stick"><i class="well"><i class="knob"></i></i><span></span></div>`);
  const [well, text] = el.children, [knob] = well.children;
  text.textContent = label;
  let start = null; // середина стика и палец, который его держит
  let sent = [0, 0];
  const send = (x, y) => {
    sent = [Math.round(x * 100) / 100, Math.round(y * 100) / 100];
    on(sent);
  };
  touch(el, {
    down(event) {
      if (start) return;
      const box = el.getBoundingClientRect();
      start = { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp, far: 0, box };
      well.style.transform = `translate(${event.clientX - box.left}px, ${event.clientY - box.top}px)`;
      el.classList.add('held');
    },
    move(event) {
      if (!start || event.pointerId !== start.id) return;
      let dx = event.clientX - start.x, dy = event.clientY - start.y;
      const far = Math.hypot(dx, dy);
      start.far = Math.max(start.far, far);
      if (far > REACH) {
        // Середина тянется за пальцем: чтобы повернуть назад, не нужно вести его через весь экран.
        start.x += dx * (1 - REACH / far);
        start.y += dy * (1 - REACH / far);
        dx *= REACH / far;
        dy *= REACH / far;
        well.style.transform = `translate(${start.x - start.box.left}px, ${start.y - start.box.top}px)`;
      }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      const k = Math.min(1, far / REACH);
      if (k < DEAD) send(0, 0);
      else send(dx / REACH, dy / REACH);
    },
    up(event) {
      if (!start || event.pointerId !== start.id) return;
      if (tap && start.far < 12 && event.timeStamp - start.time < 260) tap();
      start = null;
      knob.style.transform = '';
      el.classList.remove('held');
      send(0, 0);
    },
  });
  return { el, text };
}

/** Две половины экрана: on(−1) — держат левую, on(1) — правую, on(0) — отпустили. */
export function createHalves(root, { on }) {
  const el = add(root, `<div class="touch halves"><i class="left"><svg viewBox="0 0 48 48" aria-hidden="true"><path d="M30 10 14 24l16 14"/></svg></i><i class="right"><svg viewBox="0 0 48 48" aria-hidden="true"><path d="M18 10l16 14-16 14"/></svg></i></div>`);
  const fingers = []; // [палец, сторона]: слушаемся того, что лёг последним
  const tell = () => {
    const side = fingers.length ? fingers[fingers.length - 1][1] : 0;
    el.children[0].classList.toggle('held', side < 0);
    el.children[1].classList.toggle('held', side > 0);
    on(side);
  };
  const sideOf = ({ clientX }) => {
    const { left, width } = el.getBoundingClientRect();
    return clientX < left + width / 2 ? -1 : 1;
  };
  touch(el, {
    down(event) {
      fingers.push([event.pointerId, sideOf(event)]);
      tell();
    },
    move(event) {
      const mine = fingers.find(([id]) => id === event.pointerId), side = sideOf(event);
      if (!mine || mine[1] === side) return;
      mine[1] = side;
      tell();
    },
    up(event) {
      const at = fingers.findIndex(([id]) => id === event.pointerId);
      if (at >= 0) fingers.splice(at, 1);
      tell();
    },
  });
  return { el };
}

/** Одна кнопка во весь экран. down() и up() — нажали и отпустили; label — что на ней написано. */
export function createPress(root, { down, up = () => {}, label = '' }) {
  const el = add(root, '<div class="touch press"><b></b></div>');
  write(el.children[0], label);
  touch(el, {
    down(event, count) {
      el.classList.add('held');
      down(event, count);
    },
    up(event, count) {
      if (!count) el.classList.remove('held');
      up(event, count);
    },
  });
  return { el, label: (text) => write(el.children[0], text) };
}

/** Полоса: палец ведут влево и вправо. on(сдвиг) — на сколько ширин экрана уехали от места касания. */
export function createDrag(root, { on, label = '' }) {
  const el = add(root, '<div class="touch drag"><i class="rail"><i class="knob"></i></i><span></span></div>');
  const [rail, text] = el.children, [knob] = rail.children;
  text.textContent = label;
  let finger = null;
  touch(el, {
    down(event) {
      if (finger) return;
      finger = { id: event.pointerId, x: event.clientX, y: event.clientY };
      el.classList.add('held');
    },
    move(event) {
      if (!finger || event.pointerId !== finger.id) return;
      const wide = el.clientWidth;
      on((event.clientX - finger.x) / wide, (event.clientY - finger.y) / wide);
      finger.x = event.clientX;
      finger.y = event.clientY;
    },
    up(event) {
      if (!finger || event.pointerId !== finger.id) return;
      finger = null;
      el.classList.remove('held');
      on(0, 0, true);
    },
  });
  return { el, show: (k) => (knob.style.transform = `translateX(${clamp(k, -1, 1) * 100}%)`) };
}

/**
 * Плитки на выбор: list — [{ id, html, name }]; on(id) — выбрали. chosen и locked меняет show():
 * что уже выбрано и что нажимать нельзя.
 */
export function createChoice(root, list, { on, kind = '' }) {
  const el = add(root, `<div class="picks ${kind}" role="group">${list.map(({ html }) => `<button class="key">${html}</button>`).join('')}</div>`);
  const keys = Array.from(el.children);
  keys.forEach((key, i) => {
    key.dataset.id = list[i].id;
    if (list[i].name) key.setAttribute('aria-label', list[i].name);
    key.addEventListener('pointerdown', (event) => !event.button && !key.disabled && on(list[i].id));
    key.addEventListener('click', (event) => event.detail === 0 && on(list[i].id)); // клавиатура
  });
  return {
    el,
    show(chosen, locked = () => false) {
      keys.forEach((key, i) => {
        key.setAttribute('aria-pressed', String(list[i].id === chosen));
        key.disabled = locked(list[i].id);
      });
    },
  };
}

/**
 * Число: ведёшь пальцем вверх или вниз, а кнопки по бокам меняют на единицу. on(число) — изменилось,
 * show(число) — как его написать.
 */
export function createWheel(root, { from, to, value, on, show = String }) {
  const STEP = 17; // пикселей на единицу
  const el = add(root, '<div class="touch wheel"><i class="less">−</i><b></b><i class="more">+</i></div>');
  const [less, digits, more] = el.children;
  let finger = null;
  const set = (next, tell = true) => {
    next = clamp(Math.round(next), from, to);
    if (next === value && digits.textContent) return;
    value = next;
    digits.textContent = show(value);
    if (tell) on(value);
  };
  touch(el, {
    down(event) {
      const side = event.target === less ? -1 : event.target === more ? 1 : 0;
      if (side) {
        set(value + side);
        return;
      }
      finger = { id: event.pointerId, y: event.clientY, x: event.clientX, value };
    },
    move(event) {
      if (!finger || event.pointerId !== finger.id) return;
      set(finger.value + (finger.y - event.clientY + event.clientX - finger.x) / STEP);
    },
    up() {
      finger = null;
    },
  });
  set(value, false);
  return {
    el, set,
    get value() {
      return value;
    },
  };
}

/** Щелчок пальцем: on(x, y) — куда и с какой силой толкнули, в пикселях за миллисекунду, y вверх. */
export function createFlick(root, { on, html = '', label = '' }) {
  const el = add(root, `<div class="touch flick"><i class="arrow"><svg viewBox="0 0 60 120" aria-hidden="true"><path d="M30 112V14M8 36 30 12l22 24"/></svg></i><i class="toy">${html}</i><span></span></div>`);
  const [, toy, text] = el.children;
  text.textContent = label;
  let finger = null;
  let trail = []; // где был палец последние мгновения
  touch(el, {
    down(event) {
      if (finger !== null || el.classList.contains('gone')) return;
      finger = event.pointerId;
      trail = [[event.timeStamp, event.clientX, event.clientY]];
      el.classList.add('held');
    },
    move(event) {
      if (event.pointerId !== finger) return;
      trail.push([event.timeStamp, event.clientX, event.clientY]);
      trail = trail.filter(([time]) => event.timeStamp - time < 110);
      const [, x, y] = trail[trail.length - 1], [, x0, y0] = trail[0];
      toy.style.transform = `translate(${(x - x0) * 0.6}px, ${(y - y0) * 0.6}px)`;
    },
    up(event) {
      if (event.pointerId !== finger) return;
      finger = null;
      el.classList.remove('held');
      const [t0, x0, y0] = trail[0], [t1, x1, y1] = trail[trail.length - 1], time = Math.max(16, t1 - t0);
      const vx = (x1 - x0) / time, vy = (y0 - y1) / time;
      toy.style.transform = '';
      if (vy < 0.12) return; // это не бросок
      el.classList.add('gone');
      toy.animate([{ transform: 'none' }, { transform: `translate(${vx * 260}px, ${-el.clientHeight}px)` }], { duration: Math.max(180, 420 / Math.max(vy, 0.4)), easing: 'ease-out' });
      on(vx, vy);
    },
  });
  return { el, reset: () => el.classList.remove('gone') };
}
