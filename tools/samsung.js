// Как браузер Samsung перекрашивает сайты в тёмное: вставить в консоль и вызвать DARK(true),
// вернуть всё назад — DARK(false). Правила взяты из разбора его исходного кода:
// https://www.ctrl.blog/entry/samsung-internet-night-mode.html
// У каждой роли свой промежуток яркости, в который сжимается цвет, а оттенок остаётся.
// Очень светлый текст, холсты, прозрачность и фильтры не меняются.

window.DARK = (on) => {
  document.getElementById('dk-style')?.remove();
  if (!on) return;
  const RANGE = { root: [0.03, 0.08], bg: [0.03, 0.12], button: [0.15, 0.29], grad: [0.02, 0.12], border: [0.27, 0.33], outline: [0.14, 0.2], shadow: [0.28, 0.33], text: [0.29, 1, 1], svg: [0.3, 0.3] };
  const one = (r, g, b, role) => {
    const y = (0.299 * r + 0.587 * g + 0.114 * b) / 255, cb = (b / 255 - y) * 0.564, cr = (r / 255 - y) * 0.713;
    const [lo, hi, inv] = RANGE[role];
    if (inv && y >= 0.85) return [r, g, b];
    const v = lo + (inv ? 1 - y : y) * (hi - lo);
    return [v + 1.403 * cr, v - 0.714 * cr - 0.344 * cb, v + 1.773 * cb].map((x) => Math.round(Math.min(1, Math.max(0, x)) * 255));
  };
  const map = (text, role) => text.replace(/rgba?\(([^)]+)\)/g, (all, inside) => {
    const p = inside.split(/[ ,/]+/).map(Number);
    const a = p[3] === undefined ? 1 : p[3];
    if (!a) return all;
    return `rgba(${one(p[0], p[1], p[2], role).join(',')},${a})`;
  });
  const rules = [];
  const all = [document.documentElement, ...document.querySelectorAll('body, body *')].filter((e) => !e.closest('script,style,filter,noscript') && e.tagName !== 'CANVAS');
  all.forEach((el, i) => {
    el.dataset.dk = i;
    for (const pseudo of ['', '::before', '::after']) {
      const s = getComputedStyle(el, pseudo || null);
      if (pseudo && (s.content === 'none' || s.content === 'normal')) continue;
      const out = [];
      const role = el === document.documentElement || (el === document.body && !pseudo) ? 'root' : el.tagName === 'BUTTON' && !pseudo ? 'button' : 'bg';
      if (!/, 0\)|\/ 0\)/.test(s.backgroundColor)) out.push(`background-color:${map(s.backgroundColor, role)}!important`);
      if (/gradient/.test(s.backgroundImage)) out.push(`background-image:${map(s.backgroundImage, 'grad')}!important`);
      if (s.boxShadow !== 'none') out.push(`box-shadow:${map(s.boxShadow, 'shadow')}!important`);
      if (s.textShadow !== 'none') out.push(`text-shadow:${map(s.textShadow, 'shadow')}!important`);
      out.push(`color:${map(s.color, 'text')}!important`);
      for (const side of ['top', 'right', 'bottom', 'left']) if (parseFloat(s[`border-${side}-width`])) out.push(`border-${side}-color:${map(s.getPropertyValue(`border-${side}-color`), 'border')}!important`);
      if (parseFloat(s.outlineWidth) && s.outlineStyle !== 'none') out.push(`outline-color:${map(s.outlineColor, 'outline')}!important`);
      if (!pseudo && el.namespaceURI.endsWith('svg')) { if (s.fill !== 'none') out.push(`fill:${map(s.fill, 'svg')}!important`); if (s.stroke !== 'none') out.push(`stroke:${map(s.stroke, 'svg')}!important`); }
      rules.push(`[data-dk="${i}"]${pseudo}{${out.join(';')}}`);
    }
  });
  const style = document.createElement('style'); style.id = 'dk-style'; style.textContent = rules.join('\n'); document.head.append(style);
};
