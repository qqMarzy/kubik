// Мелкие анимации, общие для столов и телефонов.

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

export const center = (rect) => ({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });

/** Число в элементе el на глазах меняется от from до to; print(n) — как его писать. */
export function count(el, from, to, print, done = () => {}) {
  const unit = from % 50 || to % 50 ? 1 : 50; // очки Фаркла бегут круглыми, остальные числа — по одному
  const mine = {}; // если счёт начали заново, старый останавливается сам
  el.counting = mine;
  const start = performance.now();
  (function step(now) {
    if (el.counting !== mine) return;
    const k = calm ? 1 : Math.min(Math.max((now - start) / 420, 0), 1);
    el.textContent = print(k < 1 ? Math.round((from + (to - from) * k) / unit) * unit : to);
    if (k < 1) {
      requestAnimationFrame(step);
      return;
    }
    el.counting = null;
    done();
  })(start);
}

/** Надпись взлетает из точки from и ныряет в точку to; lift — насколько сначала поднимется. */
export function soar(text, from, to, lift, done) {
  const el = document.createElement('div');
  el.className = 'gain';
  el.textContent = text;
  document.body.append(el);
  const path = (x, y, scale) => `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${scale})`;
  const flight = el.animate(
    [
      { transform: path(from.x, from.y - lift * 0.3, 0.9), opacity: 0 },
      { transform: path(from.x, from.y - lift, 1.15), opacity: 1, offset: 0.25 },
      { transform: path(to.x, to.y, 0.8), opacity: 1 },
    ],
    { duration: calm ? 1 : 560, easing: 'cubic-bezier(0.5, 0, 0.4, 1)', fill: 'forwards' }
  );
  flight.onfinish = flight.oncancel = () => {
    el.remove();
    done();
  };
}

/** Появиться с хлопком: сначала чуть больше, чем нужно. */
export function pop(el, time = 320) {
  if (calm) return;
  el.animate([{ transform: 'scale(0.4)', opacity: 0 }, { transform: 'scale(1.12)', opacity: 1, offset: 0.6 }, { transform: 'scale(1)', opacity: 1 }], { duration: time, easing: 'ease-out' });
}

/** Экран вздрагивает, как от удара. */
export function quake(el) {
  if (calm) return;
  const shifts = [[0, 0], [-9, 3], [8, -4], [-6, -2], [5, 3], [-3, 1], [0, 0]];
  el.animate(shifts.map(([x, y]) => ({ transform: `translate(${x}px, ${y}px)` })), 420);
}

/** Надпись длиннее своего места: мельчает, чтобы поместиться целиком. */
export function squeeze(el) {
  el.style.fontSize = '';
  const { clientWidth, scrollWidth } = el;
  if (clientWidth && scrollWidth > clientWidth) el.style.fontSize = `${((parseFloat(getComputedStyle(el).fontSize) * clientWidth) / scrollWidth) * 0.97}px`;
}
