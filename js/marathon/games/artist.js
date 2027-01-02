// Мини-игра «Художник»: один рисует пальцем на телефоне, линия сразу растёт на телевизоре, остальные угадывают.

import { createChoice } from '../keys.js';
import { createInk, dot, FULL, LIFT, WIPE } from '../ink.js';
import { MANY, noun } from '../nouns.js';
import { fit, ranking, shuffle } from '../plan.js';
import { format, lang, t } from '../../lang.js';

const OPTIONS = 6;
const PRIZE = [100, 40]; // очков за догадку: сразу и в последний миг
const FAME = 50; // очков художнику за каждого, кто угадал
const TAIL = 48; // сколько последних точек посылать каждый раз: потеряется записка — следующая её восполнит

export const artist = {
  id: 'artist',
  title: () => t('Художник'),
  rule: () => t('Один рисует, остальные угадывают. Чем быстрее угадаешь, тем больше очков. А художнику — {n} за каждого, кто угадал', { n: FAME }),
  how: () => t('Рисовать будут все по очереди. Рисуй пальцем прямо на телефоне, а угадывай кнопкой'),
  more: () => [t('Ответить можно только один раз: сразу — {top} очков, в последний миг — {low}.', { top: PRIZE[0], low: PRIZE[1] })],
  letters: true, // рычаги шлют не только числа: рисунок сжат в строку

  tv(scene) {
    const { players, n } = scene;
    const DRAW = fit(n, 22, 22, 16); // секунд на рисунок: в большой компании их много, и ждать своей очереди дольше
    const box = scene.add('<div class="easel"><p></p><div class="paper"><canvas width="760" height="760"></canvas></div><strong></strong></div>');
    const [note, paper, answer] = box.children, [canvas] = paper.children;
    const color = getComputedStyle(document.documentElement).getPropertyValue('--pip').trim();
    const ink = createInk(canvas, color, 0.022);
    // Вдвоём рисуют по два раза, а то игра кончится, не начавшись.
    const order = n < 3 ? shuffle(players.map(({ i }) => i)) : shuffle(players.map(({ i }) => i));
    if (n < 3) order.push(...order.slice());
    const words = shuffle(Array.from({ length: MANY }, (_, id) => id));
    const score = players.map(() => 0);
    let turn = -1;
    let stage = 'wait';
    let options = [];
    let word = 0;
    let guess = []; // null — думает, 0 — мимо, больше нуля — очки
    let have = 0; // сколько точек уже пришло
    let queue = []; // пришли, но ещё не нарисованы

    const who = () => order[turn];
    const active = (i) => i !== who() && players[i].on;

    function draw() {
      turn++;
      word = words[turn];
      options = shuffle([word].concat(shuffle(words.filter((id) => id !== word)).slice(0, OPTIONS - 1)));
      guess = players.map(() => null);
      have = 0;
      queue = [];
      ink.add(WIPE);
      box.className = 'easel';
      answer.textContent = '';
      note.textContent = t('Рисует {name}', { name: players[who()].name });
      players.forEach(({ i }) => scene.seat(i, i === who() ? t('Рисует') : format(score[i]), i === who() ? 'done' : ''));
      stage = 'draw';
      scene.pop(paper, 260);
      scene.sound.next();
      scene.timer(DRAW, reveal);
      scene.changed();
      absent();
    }

    /** Художника нет на связи: ждать рисунка незачем. */
    function absent() {
      const at = turn;
      if (stage === 'draw' && !players[who()].on) scene.after(1500, () => stage === 'draw' && turn === at && !players[who()].on && reveal());
    }

    async function reveal() {
      if (stage !== 'draw') return;
      stage = 'show';
      scene.calmFuse();
      scene.changed();
      const right = guess.filter((one) => one > 0).length, me = who();
      answer.textContent = noun(word, lang.id);
      box.classList.add('told');
      score[me] += right * FAME;
      scene.seat(me, right ? `+${format(right * FAME)}` : '0', right ? 'lead' : 'out');
      if (right) scene.sound.gain(right * 200, 0);
      else scene.sound.wrong();
      await scene.wait(2100);
      players.forEach(({ i }) => scene.seat(i, format(score[i]), ''));
      if (turn < order.length - 1) draw();
      else scene.finish(ranking(score, score.some(Boolean)));
    }

    return {
      start: draw,
      /** Точки рисунка: сколько их всего и последние из них. */
      keys(i, [at, total, tail]) {
        if (stage !== 'draw' || at !== turn || i !== who() || typeof tail !== 'string') return;
        const signs = tail.match(/.{4}/g) || [], first = total - signs.length;
        for (let k = Math.max(have, first); k < total; k++) queue.push(signs[k - first]);
        have = Math.max(have, total);
      },
      act(i, { do: what, id }) {
        if (what !== 'guess' || stage !== 'draw' || !active(i) || guess[i] !== null || !options.includes(id)) return;
        if (id === word) {
          guess[i] = Math.round((PRIZE[1] + (PRIZE[0] - PRIZE[1]) * Math.min(1, scene.left / (DRAW - 2))) / 5) * 5;
          score[i] += guess[i];
          scene.seat(i, `+${guess[i]}`, 'done');
          scene.sound.coin(0, guess.filter((one) => one > 0).length - 1);
        } else {
          guess[i] = 0;
          scene.seat(i, t('Мимо!'), 'out');
          scene.sound.wrong();
        }
        scene.changed();
        if (players.every((one) => !active(one.i) || guess[one.i] !== null)) scene.after(500, reveal);
      },
      frame(passed) {
        // Записки приходят рывками, а линия пусть растёт ровно.
        const many = Math.ceil(queue.length * Math.min(1, passed * 9));
        queue.splice(0, many).forEach(ink.add);
      },
      people: absent,
      state: () => ({ turn, turns: order.length, artist: turn < 0 ? -1 : who(), stage, options, answer: stage === 'show' ? word : -1, guess, score }),
      own: (i) => (stage === 'draw' && i === who() ? { word } : {}),
    };
  },

  pad(key) {
    let turn = -1;
    let choice = null;
    let picked = -1;

    /** Лист для рисования. */
    function easel(word) {
      key.root.innerHTML = `<div class="paper"><canvas width="680" height="680"></canvas></div><button class="key white bidkey"><b>${t('Стереть')}</b></button>`;
      const [paper, wipe] = key.root.children, [canvas] = paper.children;
      const ink = createInk(canvas, getComputedStyle(document.documentElement).getPropertyValue('--pip').trim(), 0.022);
      const signs = [], at = turn;
      let finger = null, last = [0, 0];
      const push = (...list) => {
        list.forEach((sign) => {
          signs.push(sign);
          ink.add(sign);
        });
        key.keys([at, signs.length, signs.slice(-TAIL).join('')]);
      };
      const spot = (event) => {
        const area = canvas.getBoundingClientRect();
        return [(event.clientX - area.left) / area.width, (event.clientY - area.top) / area.height];
      };
      paper.addEventListener('pointerdown', (event) => {
        if (finger !== null) return;
        finger = event.pointerId;
        if (paper.setPointerCapture) {
          try {
            paper.setPointerCapture(finger);
          } catch (e) {
            // Палец уже убрали.
          }
        }
        last = spot(event);
        push(dot(...last));
      });
      paper.addEventListener('pointermove', (event) => {
        if (event.pointerId !== finger) return;
        const list = event.getCoalescedEvents ? event.getCoalescedEvents() : [], fresh = [];
        (list.length ? list : [event]).forEach((one) => {
          const next = spot(one);
          if (Math.hypot(next[0] - last[0], next[1] - last[1]) * FULL < 3.5) return;
          last = next;
          fresh.push(dot(...next));
        });
        if (fresh.length) push(...fresh);
      });
      ['pointerup', 'pointercancel'].forEach((name) => paper.addEventListener(name, (event) => {
        if (event.pointerId !== finger) return;
        finger = null;
        push(LIFT);
      }));
      wipe.addEventListener('click', () => push(WIPE));
      key.say(noun(word, lang.id), t('Нарисуй это. Остальные угадывают'));
    }

    function guess({ options, artist: who }) {
      key.root.textContent = '';
      choice = createChoice(key.root, options.map((id) => ({ id, html: `<b>${noun(id, lang.id)}</b>` })), {
        kind: 'nouns',
        on(id) {
          if (picked >= 0) return;
          picked = id;
          key.act({ do: 'guess', id });
          choice.show(picked, () => true);
        },
      });
      key.say(t('Что рисует {name}?', { name: key.names[who] }), t('Можно ответить только один раз'));
    }

    return {
      show(mini, own) {
        if (!mini || mini.turn < 0) return;
        const mine = mini.artist === key.i;
        if (mini.turn !== turn) {
          if (mini.stage !== 'draw' || (mine && own.word === undefined)) return;
          turn = mini.turn;
          picked = -1;
          choice = null;
          key.keys(null);
          key.wake();
          key.buzz(mine ? [40, 60, 40] : 30);
          if (mine) easel(own.word);
          else guess(mini);
        }
        if (mini.stage === 'show') {
          const got = mini.guess[key.i], right = mini.guess.filter((one) => one > 0).length;
          if (mine) key.rest(right ? `+${format(right * FAME)}` : t('Никто не угадал'), t('Твой счёт: {n}', { n: format(mini.score[key.i]) }));
          else key.rest(got > 0 ? `+${got}` : noun(mini.answer, lang.id), t('Твой счёт: {n}', { n: format(mini.score[key.i]) }));
        } else if (!mine && mini.guess[key.i] !== null) {
          choice.show(picked, () => true);
          key.say(mini.guess[key.i] > 0 ? t('Точно!') : t('Мимо!'), t('Ждём остальных'));
        }
      },
    };
  },
};
