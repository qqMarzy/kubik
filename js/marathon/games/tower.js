// Перебивка «Башня»: кран подаёт что попало, касание роняет это на башню. Чья выше?

import { createPress } from '../keys.js';
import { ranking } from '../plan.js';
import { format, t } from '../../lang.js';

const TIME = 28; // секунд
const HANG = 62; // на какой высоте висит груз, в сотых долях высоты экрана
const FALL = 150; // ускорение падения, там же, за секунду за секунду
const NEXT = 420; // мс до следующего груза

const box = (w, h, inside) => `<svg viewBox="0 0 ${w * 10} ${h * 10}" aria-hidden="true">${inside}</svg>`;

// Чем строим: ширина, высота и какая часть верха ровная (на арбуз много не поставишь).
const THINGS = [
  { w: 11, h: 9, flat: 1, art: box(11, 9, '<rect width="110" height="90" rx="9" fill="var(--orange-side)"/><rect width="110" height="82" rx="9" fill="var(--orange)"/><path d="M8 28h94M8 55h94M14 6l82 70" stroke="var(--orange-side)" stroke-width="6"/><rect x="4" y="4" width="102" height="74" rx="6" fill="none" stroke="var(--orange-side)" stroke-width="6"/>') },
  { w: 11, h: 9.4, flat: 0.5, art: box(11, 9.4, '<ellipse cx="55" cy="49" rx="55" ry="45" fill="var(--green-side)"/><ellipse cx="55" cy="45" rx="55" ry="45" fill="var(--green)"/><path d="M55 1c-9 26-9 62 0 88M26 9c-14 24-14 50 0 72M84 9c14 24 14 50 0 72" fill="none" stroke="var(--green-side)" stroke-width="8" stroke-linecap="round"/>') },
  { w: 17, h: 8.6, flat: 0.96, art: box(17, 8.6, '<rect x="14" y="0" width="142" height="62" rx="16" fill="var(--tomato)"/><rect x="0" y="22" width="34" height="58" rx="14" fill="var(--tomato-side)"/><rect x="136" y="22" width="34" height="58" rx="14" fill="var(--tomato-side)"/><rect x="28" y="38" width="114" height="36" rx="9" fill="var(--tomato)"/><path d="M85 40v32" stroke="var(--tomato-side)" stroke-width="5"/><path d="M20 80v6M150 80v6" stroke="var(--pip)" stroke-width="9"/>') },
  { w: 11, h: 9.2, flat: 0.72, art: box(11, 9.2, '<rect x="2" y="44" width="106" height="46" rx="9" fill="var(--snow-side)"/><rect x="2" y="42" width="106" height="40" rx="9" fill="var(--snow)"/><rect x="16" y="16" width="78" height="34" rx="9" fill="var(--pink)"/><path d="M2 54q13 14 26 0t27 0 27 0 26 0V44H2z" fill="var(--pink)"/><path d="M55 2v16" stroke="var(--yellow)" stroke-width="6" stroke-linecap="round"/><circle cx="55" cy="4" r="4" fill="var(--citron)"/>') },
  { w: 12, h: 9.4, flat: 0.95, art: box(12, 9.4, '<rect width="120" height="86" rx="11" fill="var(--pip)"/><rect x="9" y="9" width="78" height="66" rx="9" fill="var(--teal)"/><path d="M16 60l22-22 16 14 14-10 14 18v10H16z" fill="var(--teal-side)"/><circle cx="103" cy="24" r="6" fill="var(--ink)"/><circle cx="103" cy="44" r="6" fill="var(--ink)"/><path d="M20 86v8M100 86v8" stroke="var(--board-side)" stroke-width="8"/>') },
  { w: 13, h: 5.6, flat: 1, art: box(13, 5.6, '<rect x="6" y="0" width="118" height="18" rx="4" fill="var(--blue)"/><rect x="0" y="19" width="122" height="18" rx="4" fill="var(--yellow)"/><rect x="10" y="38" width="118" height="18" rx="4" fill="var(--tomato)"/><path d="M20 4v10M14 23v10M24 42v10" stroke="var(--flash)" stroke-width="6" opacity="0.6"/>') },
  { w: 12, h: 8.8, flat: 0.9, art: box(12, 8.8, '<path d="M44 14V6a6 6 0 0 1 6-6h20a6 6 0 0 1 6 6v8" fill="none" stroke="var(--teal-side)" stroke-width="8"/><rect y="12" width="120" height="76" rx="13" fill="var(--teal-side)"/><rect y="12" width="120" height="68" rx="13" fill="var(--teal)"/><path d="M26 12v68M94 12v68" stroke="var(--teal-side)" stroke-width="8"/><rect x="52" y="38" width="16" height="13" rx="3" fill="var(--citron)"/>') },
  { w: 10, h: 10, flat: 1, art: box(10, 10, '<rect width="100" height="100" rx="20" fill="var(--die-side)"/><rect width="100" height="93" rx="20" fill="var(--die)"/><g fill="var(--pip)"><circle cx="28" cy="26" r="9"/><circle cx="72" cy="26" r="9"/><circle cx="50" cy="47" r="9"/><circle cx="28" cy="68" r="9"/><circle cx="72" cy="68" r="9"/></g>') },
];

export const tower = {
  id: 'tower',
  short: true,
  title: () => t('Башня'),
  rule: () => t('Кран качается, касание роняет груз. Построй башню выше всех, но следи, чтобы она не рухнула'),
  how: () => t('Нажми, когда груз окажется над башней'),
  more: () => [t('Груз лёг криво — верх башни осыпается. Труднее всего ставить на арбуз.')],

  tv(scene) {
    const { players, n } = scene;
    const wide = Math.min(38, 168 / n); // ширина участка
    const size = Math.min(1.25, wide / 27); // на тесных участках всё мельче
    const site = scene.add('<div class="site"></div>');
    const plots = players.map((one) => {
      const el = scene.add(`<div class="parcel hue-${one.hue}"><div class="pile"><i class="base"></i></div><div class="crane"><i></i></div><b></b></div>`, site);
      el.style.width = `calc(var(--u) * ${wide})`;
      const [pile, crane, label] = el.children;
      return { el, pile, crane, label, stack: [], load: null, phase: scene.random(0, 6), speed: scene.random(1.7, 1.95), view: 0, shown: 0, falling: [] };
    });
    let running = false;

    const heightOf = ({ stack }) => stack.reduce((sum, thing) => sum + thing.h, 0);
    const swing = (plot, time) => Math.sin(plot.phase + (time / 1000) * plot.speed) * (wide / 2 - 5.5 * size);

    function piece(plot, thing) {
      const el = scene.add(`<div class="thing">${thing.art}</div>`, plot.pile);
      el.style.width = `calc(var(--u) * ${thing.w})`;
      el.style.height = `calc(var(--u) * ${thing.h})`;
      return el;
    }

    /** x и y — середина низа, в сотых долях высоты экрана от середины основания. */
    const place = (thing, x, y, turn = 0) => (thing.el.style.transform = `translate(${((x - thing.w / 2) * scene.u).toFixed(1)}px, ${(-y * scene.u).toFixed(1)}px) rotate(${turn.toFixed(2)}rad)`);

    function hang(plot) {
      const kind = scene.pick(THINGS.filter((one) => !plot.load || one.art !== plot.load.art));
      plot.load = { art: kind.art, w: kind.w * size, h: kind.h * size, flat: kind.flat, el: null };
      plot.load.el = piece(plot, plot.load);
    }

    function drop(i, time) {
      const plot = plots[i], { load } = plot;
      if (!running || !load || load.fall !== undefined) return;
      load.x = swing(plot, time); // там, где груз был в миг нажатия
      load.y = HANG - load.h + plot.view;
      load.fall = 0;
      scene.sound.whoosh(0.06, scene.pan(plot.el.getBoundingClientRect().left + (wide / 2) * scene.u));
    }

    /** Устоит ли башня: середина тяжести всего, что выше, должна быть над опорой. */
    function weakest(stack) {
      let mass = 0, moment = 0;
      for (let k = stack.length - 1; k >= 0; k--) {
        const thing = stack[k], under = k ? stack[k - 1] : null;
        mass += thing.w * thing.h;
        moment += thing.x * thing.w * thing.h;
        const middle = under ? under.x : 0, half = under ? (under.w * under.flat) / 2 : 7 * size;
        const lean = moment / mass - middle;
        if (Math.abs(lean) > half) return { k, side: Math.sign(lean) };
      }
      return null;
    }

    function tumble(plot, thing, side) {
      thing.vx = side * scene.random(7, 15);
      thing.vy = scene.random(4, 16);
      thing.turn = 0;
      thing.spin = side * scene.random(1.6, 4);
      plot.falling.push(thing);
    }

    function land(plot, i) {
      const thing = plot.load, y = heightOf(plot), under = plot.stack[plot.stack.length - 1];
      const pan = scene.pan(plot.el.getBoundingClientRect().left + (wide / 2) * scene.u);
      thing.y = y;
      const middle = under ? under.x : 0, half = under ? under.w / 2 : 8 * size;
      plot.load = null;
      if (Math.abs(thing.x - middle) > half + thing.w * 0.36) {
        tumble(plot, thing, Math.sign(thing.x - middle));
        scene.sound.fall(pan);
      } else {
        plot.stack.push(thing);
        place(thing, thing.x, y);
        const weak = weakest(plot.stack);
        if (weak) {
          const gone = plot.stack.splice(weak.k);
          let at = heightOf(plot);
          gone.forEach((one) => {
            one.y = at;
            at += one.h;
            tumble(plot, one, weak.side);
          });
          scene.sound.eat(pan);
          scene.tell(i, { hit: 1 });
        } else {
          scene.sound.thud(0.55, pan);
          if (!scene.calm) thing.el.children[0].animate([{ transform: 'scale(1.1, 0.86)' }, { transform: 'scale(0.96, 1.06)' }, { transform: 'none' }], 240);
        }
      }
      scene.seat(i, t('{n} м', { n: format(Math.round(heightOf(plot) * 10) / 100) }));
      scene.after(NEXT, () => running && hang(plot));
    }

    return {
      start() {
        running = true;
        plots.forEach(hang);
        players.forEach(({ i }) => scene.seat(i, t('{n} м', { n: 0 })));
        scene.timer(TIME, () => {
          running = false;
          plots.forEach((plot) => plot.load && plot.load.fall === undefined && plot.load.el.remove());
          scene.after(900, () => {
            const heights = plots.map((plot) => Math.round(heightOf(plot) * 10));
            const top = Math.max(...heights);
            heights.forEach((height, i) => {
              if (height !== top || !top) return;
              scene.seat(i, undefined, 'lead');
              const rect = plots[i].el.getBoundingClientRect();
              scene.fx.pop(rect.left + rect.width / 2, rect.top + 20 * scene.u, { count: 36 });
            });
            scene.sound.gain(500, 0);
            scene.after(1000, () => scene.finish(ranking(heights.map((height) => height || null))));
          });
        });
      },
      act(i, { do: what, time }) {
        if (what === 'drop') drop(i, time);
      },
      frame(passed) {
        const now = Date.now(), { u } = scene;
        plots.forEach((plot, i) => {
          const { load } = plot, tall = heightOf(plot);
          // Башня подросла — смотрим выше.
          plot.view += (Math.max(0, tall - 34) - plot.view) * Math.min(1, passed * 4);
          plot.pile.style.transform = `translate(0, ${(plot.view * u).toFixed(1)}px)`;
          const x = load && load.fall === undefined ? swing(plot, now) : swing(plot, now) * 0.96;
          plot.crane.style.transform = `translate(${(x * u).toFixed(1)}px, 0)`;
          plot.crane.classList.toggle('free', !load || load.fall !== undefined);
          if (load && load.fall === undefined) place(load, x, HANG - load.h + plot.view, Math.cos(plot.phase + (now / 1000) * plot.speed) * 0.07);
          else if (load) {
            load.fall += FALL * passed;
            load.y -= load.fall * passed;
            if (load.y <= tall) land(plot, i);
            else place(load, load.x, load.y);
          }
          plot.falling = plot.falling.filter((thing) => {
            thing.vy -= FALL * 0.6 * passed;
            thing.x += thing.vx * passed;
            thing.y += thing.vy * passed;
            thing.turn += thing.spin * passed;
            place(thing, thing.x, thing.y, thing.turn);
            if (thing.y - plot.view > -30) return true;
            thing.el.remove();
            return false;
          });
        });
      },
      state: () => ({ running }),
    };
  },

  pad(key) {
    const press = createPress(key.root, {
      label: t('Отпускай!'),
      down() {
        key.act({ do: 'drop' });
        key.buzz(20);
      },
    });
    return {
      show() {
        key.say(t('Башня'), t('Смотри на телевизор'));
        press.label(t('Отпускай!'));
      },
      tell: ({ hit }) => hit && key.buzz([60, 30, 60, 30, 140]),
    };
  },
};
