// Картинки, нарисованные кодом: грани кубика, реакции, корона и клякса от помидора.
// Цвета — из :root в css/style.css.

const SPOTS = {
  0: [],
  1: [[12, 12]],
  2: [[17, 7], [7, 17]],
  3: [[17, 7], [12, 12], [7, 17]],
  4: [[7, 7], [17, 7], [7, 17], [17, 17]],
  5: [[7, 7], [17, 7], [12, 12], [7, 17], [17, 17]],
  6: [[7, 6.5], [7, 12], [7, 17.5], [17, 6.5], [17, 12], [17, 17.5]],
};

/** Кубик, на котором выпало n; 0 — пустой. hue — цвет, если кубик не белый: точки тогда светлые. */
export const face = (n, hue = '') =>
  `<svg viewBox="0 0 24 24" aria-hidden="true"><rect y="2" width="24" height="22" rx="5.5" fill="var(--${hue || 'die'}-side)"/>` +
  `<rect width="24" height="22.5" rx="5.5" fill="var(--${hue || 'die'})"/>${SPOTS[n]
    .map(([x, y]) => `<circle cx="${x}" cy="${y * 0.94}" r="${n === 1 ? 3.9 : 2.35}" fill="var(--${hue ? 'flash' : n === 1 ? 'one' : 'pip'})"/>`)
    .join('')}</svg>`;

// ---------- Реакции: кубики, у которых вместо точек лица ----------

const LINE = 'fill="none" stroke="var(--pip)" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"';

const cube = (inside) =>
  `<svg viewBox="0 0 48 50" aria-hidden="true"><rect y="5" width="48" height="45" rx="12" fill="var(--die-side)"/>` +
  `<rect width="48" height="46" rx="12" fill="var(--die)"/>${inside}</svg>`;

const eyes = (y, r = 3.7) => `<circle cx="15" cy="${y}" r="${r}" fill="var(--pip)"/><circle cx="33" cy="${y}" r="${r}" fill="var(--pip)"/>`;

const LEAVES = [0, 90, 180, 270]
  .map((turn) => `<path d="M24 22.4C18 18.8 13.8 15.2 14.6 9.6 15.3 4.6 21.2 3.4 24 6.4 26.8 3.4 32.7 4.6 33.4 9.6 34.2 15.2 30 18.8 24 22.4Z" transform="rotate(${turn} 24 24)"/>`)
  .join('');

export const FACES = {
  laugh: cube(`<path d="M10 20.5q4.6-6.6 9.2 0M28.8 20.5q4.6-6.6 9.2 0" ${LINE}/>
    <path d="M11.5 26.6h25a12.5 12.4 0 0 1-25 0z" fill="var(--pip)" stroke="var(--pip)" stroke-width="2" stroke-linejoin="round"/>
    <path d="M16.6 35.8a8.6 6 0 0 1 14.8 0 12.5 12.4 0 0 1-14.8 0z" fill="var(--tomato)"/>`),
  wow: cube(`${eyes(19)}<path d="M10.5 11.4q4.5-3.4 8.6-.6M28.9 10.8q4.1-2.8 8.6.6" ${LINE}/>
    <ellipse cx="24" cy="33" rx="5.4" ry="7" fill="var(--pip)"/>`),
  sad: cube(`${eyes(20.5)}<path d="M10.4 14.2l7.2-3.4M37.6 14.2l-7.2-3.4M16.6 36.4q7.4-7.6 14.8 0" ${LINE}/>
    <path d="M36.4 25.4c2.7 3.7 3.9 5.4 3.9 7.4a3.9 3.9 0 0 1-7.8 0c0-2 1.2-3.7 3.9-7.4z" fill="var(--wave)"/>`),
  cool: cube(`<path d="M6.5 14.6h35" ${LINE}/>
    <path d="M8.6 14.6h13.6v4.2a6.8 6.8 0 0 1-13.6 0zM25.8 14.6h13.6v4.2a6.8 6.8 0 0 1-13.6 0z" fill="var(--pip)" stroke="var(--pip)" stroke-width="2" stroke-linejoin="round"/>
    <path d="M13 20.4l3.6-3.6M30.2 20.4l3.6-3.6" stroke="var(--die)" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M16.6 34.4q8 5.2 15.4-2.6" ${LINE}/>`),
  luck: cube(`<g transform="translate(-1.2 -1.4) rotate(45 24 24)"><g fill="var(--olive)">${LEAVES}</g><g fill="none" stroke="var(--die)" stroke-width="1.8">${LEAVES}</g></g>
    <path d="M22.8 24q-.2 10 3 16.4" fill="none" stroke="var(--olive-side)" stroke-width="2.6" stroke-linecap="round"/>`),
  tomato: `<svg viewBox="0 0 48 50" aria-hidden="true">
    <path d="M24 14.4c11.6-4.6 21.6 2 21.6 14.8C45.6 41 36 48.4 24 48.4S2.4 41 2.4 29.2C2.4 16.4 12.4 9.8 24 14.4z" fill="var(--tomato-side)"/>
    <path d="M24 12.8c11.6-4.6 21.6 2 21.6 14.2C45.6 38.4 36 45 24 45S2.4 38.4 2.4 27C2.4 14.8 12.4 8.2 24 12.8z" fill="var(--tomato)"/>
    <path d="M8.4 25.4q.6-6.6 6-8.4" fill="none" stroke="var(--die)" stroke-width="3.2" stroke-linecap="round" opacity="0.55"/>
    <path d="M24 13.6l-3.4 6.4-1.8-5.2-7.6 1.2 5.2-5.2-4-3 7.6.4 3-5.4 3.2 5 7.8-1.2-3.8 4 6 4.6-7.6-.6-1.6 5z" fill="var(--olive)" stroke="var(--olive)" stroke-width="1.6" stroke-linejoin="round"/>
  </svg>`,
};

/** Клякса от помидора: каждый раз другая. */
export function splat() {
  const random = (a, b) => a + Math.random() * (b - a);
  const rays = 8, turn = random(0, 6);
  const points = Array.from({ length: rays * 2 }, (_, i) => {
    const angle = turn + ((i + random(-0.25, 0.25)) * Math.PI) / rays, r = i % 2 ? random(17, 24) : random(36, 56);
    return [50 + Math.cos(angle) * r, 50 + Math.sin(angle) * r];
  });
  const middle = (i) => {
    const a = points[i % points.length], b = points[(i + 1) % points.length];
    return `${((a[0] + b[0]) / 2).toFixed(1)} ${((a[1] + b[1]) / 2).toFixed(1)}`;
  };
  const edge = `M${middle(0)}${points.map((_, i) => {
    const [x, y] = points[(i + 1) % points.length];
    return `Q${x.toFixed(1)} ${y.toFixed(1)} ${middle(i + 1)}`;
  }).join('')}Z`;
  const drops = Array.from({ length: 5 }, () => {
    const angle = random(0, 7), far = random(38, 46);
    return `<circle cx="${(50 + Math.cos(angle) * far).toFixed(1)}" cy="${(50 + Math.sin(angle) * far).toFixed(1)}" r="${random(1.8, 4).toFixed(1)}"/>`;
  }).join('');
  const seeds = Array.from({ length: 7 }, () => {
    const angle = random(0, 7), far = random(4, 17);
    return `<ellipse cx="${(50 + Math.cos(angle) * far).toFixed(1)}" cy="${(50 + Math.sin(angle) * far).toFixed(1)}" rx="2" ry="1.3"/>`;
  }).join('');
  return `<svg viewBox="0 0 100 100" aria-hidden="true"><g fill="var(--tomato-side)" transform="translate(0 2)"><path d="${edge}"/>${drops}</g>
    <g fill="var(--tomato)"><path d="${edge}"/>${drops}</g><g fill="var(--on-olive)" opacity="0.8">${seeds}</g></svg>`;
}

/** Монета: ставки, банк, кошелёк. */
export const COIN = '<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="22" r="16" fill="var(--yellow-side)"/><circle cx="20" cy="19" r="16" fill="var(--yellow)"/><circle cx="20" cy="19" r="10" fill="none" stroke="var(--yellow-side)" stroke-width="2.6"/></svg>';

export const CROWN = `<svg class="crown" viewBox="0 0 60 46" aria-hidden="true">
  <path d="M8.5 42 4.5 15.5 18 25 30 7l12 18 13.5-9.5-4 26.5z" fill="var(--citron-side)" stroke="var(--citron-side)" stroke-width="5" stroke-linejoin="round"/>
  <path d="M8.5 38.5 4.5 12 18 21.5 30 3.5l12 18L55.5 12l-4 26.5z" fill="var(--citron)" stroke="var(--citron)" stroke-width="5" stroke-linejoin="round"/>
  <g fill="var(--die)"><circle cx="18" cy="32" r="3.2"/><circle cx="30" cy="32" r="3.2"/><circle cx="42" cy="32" r="3.2"/></g>
</svg>`;

// ---------- Значки: в шрифте игры таких букв нет, а чужой шрифт телевизора мог бы показать квадратик ----------

const SIGNS = {
  '✓': '<svg class="sign" viewBox="0 0 24 24"><path d="M4.5 13.5l5.5 5L20 6.5" fill="none" stroke="currentColor" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  '●': '<svg class="sign" viewBox="0 0 20 24"><circle cx="10" cy="12.5" r="7.6" fill="currentColor"/></svg>',
  '★': '<svg class="sign" viewBox="0 0 24 24"><path d="M12 2.4l2.9 6.2 6.8.8-5 4.6 1.3 6.7-6-3.3-6 3.3 1.3-6.7-5-4.6 6.8-.8z" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
};

/** Написать в элемент текст; значки ✓ ● ★ — картинками. */
export function write(el, text) {
  text = String(text);
  if (el.dataset.wrote === text) return;
  el.dataset.wrote = text;
  if (text && Array.from(text).every((sign) => SIGNS[sign])) el.innerHTML = Array.from(text).map((sign) => SIGNS[sign]).join('');
  else el.textContent = text;
}
