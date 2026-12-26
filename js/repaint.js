// Краски для браузера Samsung, см. css/repaint.css: на каждый цвет из :root — фильтр,
// который закрашивает им всё, что нарисовано, какого бы цвета оно ни было. Цвет в нём
// задан числами, их тёмный режим не замечает.

const NS = 'http://www.w3.org/2000/svg';

/** Все цвета из :root в css/style.css: [имя, 'rrggbb']. */
function palette() {
  const found = [];
  Array.from(document.styleSheets).forEach((sheet) => {
    if (!/\/style\.css/.test(sheet.href)) return;
    Array.from(sheet.cssRules).filter(({ selectorText }) => selectorText === ':root').forEach(({ cssText }) => {
      cssText.replace(/--([\w-]+):\s*#([\da-f]{6})\b/gi, (_, name, hex) => found.push([name, hex]));
    });
  });
  return found;
}

export function mixPaints() {
  if (!document.documentElement.classList.contains('repaint')) return;
  const matrix = (hex, alpha) => [0, 2, 4].map((i) => `0 0 0 0 ${(parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(4)}`).concat(alpha).join(' ');
  const filter = (id, area, values) => `<filter id="${id}" ${area} color-interpolation-filters="sRGB"><feColorMatrix values="${values}"/></filter>`;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.style.cssText = 'position: absolute; width: 0; height: 0';
  svg.innerHTML = palette().map(([name, hex]) =>
    // paint — закрасить нарисованное, line — то же для линий (у прямой нет высоты, и её
    // место надо назвать самим), fill — залить всё место целиком
    filter(`paint-${name}`, 'x="-0.2" y="-0.2" width="1.4" height="1.4"', matrix(hex, '0 0 0 1 0')) +
    filter(`line-${name}`, 'filterUnits="userSpaceOnUse" x="-10" y="-10" width="120" height="120"', matrix(hex, '0 0 0 1 0')) +
    filter(`fill-${name}`, 'x="0" y="0" width="1" height="1"', matrix(hex, '0 0 0 0 1'))
  ).join('');
  document.body.append(svg);
}
