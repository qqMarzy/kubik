// Мини-игра «Найди пару»: на телевизоре карта с картинками, в телефоне — своя. У любых двух карт
// совпадает ровно одна картинка. Кто первым её нажал, забирает карту.

import { SIDE, makeDeck } from '../layouts.js';
import { ICONS } from '../icons.js';
import { ranking, shuffle } from '../plan.js';
import { t } from '../../lang.js';

const EACH = 3; // карт в каждом заходе
const PATIENCE = 14000; // мс: столько ищем, потом карта уходит
const BLOCK = 2000; // мс нельзя нажимать после ошибки
const DOUBT = 260; // мс ждём, не придёт ли весть от того, кто нажал ещё раньше
const SHOW = 1250; // мс видно, какая картинка совпала
const POUR = 700; // мс между картинками, когда они появляются по одной

// Заходы: чем дальше, тем труднее. Середина перемешана, а последние карты — вдвойне.
const PLAIN = { id: 'plain', title: () => t('Найди такую же') };
const TRICKS = [
  { id: 'spin', title: () => t('Карта крутится!') },
  { id: 'dark', title: () => t('Только силуэты!') },
  { id: 'pour', title: () => t('Картинки по одной!') },
];
const DOUBLE = { id: 'double', title: () => t('Очки вдвойне!'), worth: 2 };

const common = (one, other) => one.find((icon) => other.includes(icon));

export const pairs = {
  id: 'pairs',
  title: () => t('Найди пару'),
  rule: () => t('У карты на экране и карты в телефоне всегда совпадает ровно одна картинка. Кто первым её нажмёт, тот и забирает карту'),
  how: () => t('Найди картинку, которая есть и на телевизоре, и здесь, и нажми на неё. Ошибёшься — карта замрёт'),
  more: () => [t('Карты идут по три, и у каждой тройки своя хитрость. Последние три стоят вдвое больше.')],

  tv(scene) {
    const { players } = scene;
    const names = shuffle(ICONS.map((art, k) => k)); // какая картинка под каким номером: каждый раз иначе
    const deck = shuffle(makeDeck()).map((card) => shuffle(card.map((k) => names[k])));
    const waves = [PLAIN].concat(shuffle(TRICKS), DOUBLE), all = waves.length * EACH;
    const hands = players.map(() => deck.pop());
    const title = scene.add('<p class="wave"><b></b><span></span></p>');
    const table = scene.add('<div class="deal"></div>');
    const piles = scene.aloft(() => '<span class="won"></span>').map((el) => el.firstElementChild);
    const score = players.map(() => 0), blocked = players.map(() => 0), picks = players.map(() => 0);
    const said = players.map(() => []); // чем кончились нажатия: [номер, 'win' | 'slow' | 'wrong']
    let round = -1;
    let card = null; // карта на столе: { icons, el, pics, opened }
    let right = []; // кто уже нажал верно: [время, игрок, номер нажатия]
    let stage = 'wait'; // 'find' — ищем, 'show' — показываем, что совпало
    let taker = -1;
    let stopSkip = () => {};

    const wave = () => waves[Math.min(waves.length - 1, Math.floor(Math.max(0, round) / EACH))];
    const caption = () => {
      title.children[0].textContent = wave().title();
      title.children[1].textContent = t('Карта {n} из {all}', { n: Math.max(1, round + 1), all });
    };
    const reply = (i, id, how) => {
      picks[i]++;
      said[i] = said[i].concat([[id, how]]).slice(-4);
      scene.tell(i, own(i)); // это быстрее, но доходит не всегда
    };
    const own = (i) => ({ n: picks[i], round, card: hands[i], said: said[i], was: stage === 'show' && card ? common(hands[i], card.icons) : -1 });

    /** Картинки по кругу и одна в середине, все чуть разные и повёрнуты как попало. */
    function build(icons) {
      const start = scene.random(0, 6.28), turn = scene.random(0, 6.28);
      return `<div class="pairs-card ${wave().id}"><div>${icons.map((icon, k) => {
        const a = start + (k * 2 * Math.PI) / SIDE, far = k === SIDE ? 0 : 32.5, size = k === SIDE ? scene.random(26, 30) : scene.random(23, 29);
        return `<i style="left:${(50 + far * Math.cos(a)).toFixed(1)}%;top:${(50 + far * Math.sin(a)).toFixed(1)}%;width:${size.toFixed(1)}%;margin:${(-size / 2).toFixed(1)}%"><em style="transform:rotate(${(((turn + k * 2.4) % 6.28) * 57.3 - 180).toFixed(0)}deg)">${ICONS[icon]}</em></i>`;
      }).join('')}</div>${wave().worth ? '<b>×2</b>' : ''}</div>`;
    }

    /** Больше карт не будет. */
    const spent = () => round + 1 >= all || !deck.length;

    function next() {
      if (spent()) {
        end();
        return;
      }
      round++;
      const fresh = round % EACH === 0 && round > 0;
      caption();
      if (fresh) {
        scene.pop(title);
        scene.sound.next();
      }
      const icons = deck.pop(), el = scene.add(build(icons), table);
      card = { icons, el, pics: Array.from(el.firstElementChild.children), opened: Date.now() };
      right = [];
      taker = -1;
      stage = 'find';
      scene.sound.card(0);
      if (!scene.calm) el.animate([{ transform: 'translateY(-130%) rotate(-40deg)' }, { transform: 'translateY(0) rotate(0)' }], { duration: 340, easing: 'cubic-bezier(0.2, 0.9, 0.4, 1)' });
      const pour = wave().id === 'pour';
      if (pour) {
        shuffle(card.pics).forEach((pic, k) => {
          pic.style.opacity = 0;
          scene.after(500 + POUR * k, () => {
            pic.style.opacity = 1;
            scene.pop(pic.firstElementChild.firstElementChild);
            if (stage === 'find') scene.sound.tick(0.5, k % 4);
          });
        });
      }
      stopSkip = scene.after(PATIENCE + (pour ? POUR * icons.length : 0), () => settle());
      scene.changed();
    }

    /** Карту забирает тот, кто нажал раньше всех, или никто. */
    function settle() {
      if (stage !== 'find') return;
      stopSkip();
      stage = 'show';
      right.sort((a, b) => a[0] - b[0]);
      const { el, icons, pics } = card, won = right.length > 0;
      taker = won ? right[0][1] : -1;
      right.forEach(([, i, id], k) => reply(i, id, k ? 'slow' : 'win'));
      if (won) {
        const icon = common(hands[taker], icons), worth = wave().worth || 1, { name } = players[taker];
        pics.forEach((pic, k) => {
          pic.style.opacity = '';
          pic.className = icons[k] === icon ? 'hit' : 'dim';
        });
        title.children[0].textContent = t('Карту берёт {name}', { name });
        score[taker] += worth;
        scene.seat(taker, score[taker], 'lead');
        scene.sound.coin(scene.pan(scene.center(piles[taker].getBoundingClientRect()).x), Math.min(3, worth));
        scene.after(SHOW - 420, () => take(el, taker, worth));
      } else el.classList.add('gone');
      scene.changed();
      const mine = taker, old = icons;
      scene.after(SHOW, () => {
        if (mine >= 0) hands[mine] = old;
        el.remove();
        players.forEach(({ i }) => scene.seat(i, undefined, Date.now() < blocked[i] ? 'out' : ''));
        next();
      });
    }

    /** Карта летит на стопку победителя. */
    function take(el, i, worth) {
      const from = scene.center(el.getBoundingClientRect()), to = scene.center(piles[i].getBoundingClientRect()), size = (12 * scene.u) / el.offsetWidth;
      el.animate([{ transform: 'translate(0, 0) scale(1)' }, { transform: `translate(${(to.x - from.x).toFixed(0)}px, ${(to.y - from.y).toFixed(0)}px) scale(${size.toFixed(3)})` }], { duration: scene.calm ? 1 : 400, easing: 'cubic-bezier(0.5, 0, 0.7, 1)', fill: 'forwards' });
      scene.after(390, () => {
        for (let k = 0; k < worth; k++) scene.add('<i></i>', piles[i]);
        scene.sound.card(scene.pan(to.x));
      });
    }

    function end() {
      stage = 'over';
      card = null;
      scene.changed();
      const places = ranking(score, score.some(Boolean));
      places.forEach((place, i) => scene.seat(i, undefined, place === 1 ? 'lead' : ''));
      scene.after(1300, () => scene.finish(places));
    }

    caption();
    return {
      start() {
        players.forEach(({ i }) => scene.seat(i, 0));
        scene.changed();
        scene.after(900, next);
      },
      act(i, { do: what, icon, id, round: when, time }) {
        if (what !== 'pick' || when !== round || Date.now() < blocked[i]) return;
        if (stage === 'show' && icon === common(hands[i], card.icons) && i !== taker) {
          reply(i, id, 'slow'); // нажал верно, но карту уже забрали
          scene.changed();
        }
        if (stage !== 'find' || right.some(([, who]) => who === i)) return;
        if (icon !== common(hands[i], card.icons)) {
          blocked[i] = Date.now() + BLOCK - 300;
          reply(i, id, 'wrong');
          scene.seat(i, undefined, 'out');
          scene.after(BLOCK, () => stage === 'find' && scene.seat(i, undefined, ''));
          scene.changed();
          return;
        }
        right.push([scene.clamp(Number(time) || Date.now(), card.opened, Date.now()), i, id]);
        if (right.length === 1) scene.after(players.length > 1 ? DOUBT : 0, settle);
      },
      state: () => ({ stage, round, taker, last: spent() }),
      own,
      relabel: caption,
    };
  },

  pad(key) {
    key.root.innerHTML = `<div class="grid pairs">${'<button class="key"><i></i></button>'.repeat(SIDE + 1)}</div>`;
    const [grid] = key.root.children, keys = Array.from(grid.children);
    const base = Math.round(key.now()) % 1e8; // страницу могли открыть заново: номера не должны повториться
    let pressed = 0; // сколько раз нажали
    let sent = 0; // номер нажатия, на которое ещё не ответили
    let card = [];
    let round = -1;
    let seen = -1;
    let frozen = 0;
    let words = 0; // до какого времени висит важная надпись
    let last = false; // эта карта последняя…
    let over = false; // …и её уже забрали

    const free = () => !over && Date.now() >= Math.max(frozen, words);
    const soon = () => (last ? '' : t('Сейчас будет новая'));

    keys.forEach((button, k) => {
      const pick = () => {
        if (sent || Date.now() < frozen || round < 0 || card[k] === undefined) return;
        const id = (sent = base + ++pressed);
        button.classList.add('held');
        key.act({ do: 'pick', icon: card[k], id, round });
        setTimeout(() => sent === id && calm(), 1600); // ответа нет: карту забрали раньше или весть потерялась
      };
      button.addEventListener('pointerdown', (event) => !event.button && pick());
      button.addEventListener('click', (event) => event.detail === 0 && pick());
    });

    function calm() {
      sent = 0;
      keys.forEach((button) => button.classList.remove('held'));
    }

    function answer(how) {
      calm();
      if (how === 'win') {
        words = Date.now() + 1200;
        key.sound.gain(400, 0);
        key.buzz([40, 50, 90]);
        key.say(t('Карта твоя!'), soon());
      } else if (how === 'slow') {
        words = Date.now() + 1000;
        key.buzz(30);
        key.say(t('Кто-то успел раньше'), soon());
      } else {
        frozen = Date.now() + BLOCK;
        grid.classList.add('frozen');
        key.buzz([60, 40, 60]);
        key.sound.wrong();
        key.say(t('Не та картинка!'), t('Подожди немного'));
        setTimeout(() => {
          grid.classList.remove('frozen');
          if (free()) key.say(t('Найди такую же'), t('Одна из них есть и на телевизоре'));
        }, BLOCK);
      }
    }

    function deal(next) {
      if (String(card) === String(next)) return;
      const first = !card.length;
      card = next;
      keys.forEach((button, k) => {
        button.firstElementChild.innerHTML = ICONS[card[k]];
        if (!first && !key.calm) button.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: 220, delay: 30 * k, fill: 'backwards' });
      });
    }

    function take(own) {
      if (!own || !own.card || own.n < seen || own.round < round) return;
      seen = own.n;
      own.said.forEach(([id, how]) => id === sent && answer(how));
      if (own.round !== round) calm();
      round = own.round;
      deal(own.card);
      keys.forEach((button, k) => button.classList.toggle('was', own.was === card[k])); // вот она где была
    }

    return {
      show(mini, own) {
        take(own);
        if (!mini) return;
        last = Boolean(mini.last);
        over = mini.stage === 'over';
        if (over) key.rest(t('Карт больше нет!'), t('Смотри на телевизор'));
        if (!free()) return;
        if (mini.stage === 'show') key.say(mini.taker >= 0 ? t('Карту берёт {name}', { name: key.names[mini.taker] }) : t('Никто не нашёл'), soon());
        else key.say(t('Найди такую же'), t('Одна из них есть и на телевизоре'));
      },
      tell: take,
    };
  },
};
