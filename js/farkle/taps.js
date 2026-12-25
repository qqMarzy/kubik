// Невидимые кнопки точно над лежащими кубиками: на холсте нажимать нечего.

/** box — элемент, внутри которого лежат кнопки; hand — горсть кубиков. */
export function createTaps({ view, hand, box }) {
  const layer = document.createElement('div');
  box.append(layer);
  let shown = ''; // что уже разложено
  let handler = null;

  return {
    clear() {
      layer.textContent = '';
      shown = '';
    },

    /** dice — над какими кубиками: { die, value, on }; onTap(номер в этом списке). */
    place(dice, onTap) {
      handler = onTap;
      const edge = box.getBoundingClientRect();
      const spots = dice.map(({ die }) => {
        const { x, z } = hand.look(die);
        const spot = view.toScreen(x, 0.62, z);
        return { x: Math.round(spot.x - edge.left), y: Math.round(spot.y - edge.top), size: Math.round(Math.max(spot.size * 1.22, 44)) };
      });
      // Ничего не изменилось — не трогаем: вдруг на кнопке как раз лежит палец.
      const next = JSON.stringify([dice, spots]);
      if (next === shown) return;
      shown = next;
      const active = Array.from(layer.children).indexOf(document.activeElement);
      layer.textContent = '';
      dice.forEach(({ value, on }, i) => {
        const { x, y, size } = spots[i];
        const button = document.createElement('button');
        button.className = 'tap';
        button.style.cssText = `left:${x}px;top:${y}px;width:${size}px;height:${size}px`;
        button.setAttribute('aria-label', `Кубик ${value}`);
        button.setAttribute('aria-pressed', on);
        button.addEventListener('click', () => handler(i));
        layer.append(button);
      });
      // Кнопки созданы заново, но фокус остаётся на том же кубике.
      if (active >= 0 && layer.children[active]) layer.children[active].focus({ preventScroll: true });
    },
  };
}
