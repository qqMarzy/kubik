// Лудо на телефоне-джойстике. Наверху — то же поле, что на телевизоре: фишки на нём ходят
// вместе с настоящими, а в свой ход здесь выбирают, какой пойти. Под полем — кубик: в свой ход
// он прилетает в телефон, его можно потрясти и смахнуть вверх, на стол.

import { createHandful } from '../dice/handful.js';
import { fx } from '../fx.js';
import { center, pop, quake, squeeze } from '../motion.js';
import { sound } from '../sound/sound.js';
import { createFist } from '../party/fist.js';
import { shake } from '../party/shake.js';
import { fillKey, fillNote } from '../farkle/words.js';
import { createBoard } from './board.js';
import { fieldFor } from './field.js';
import { housed, rank, winner } from './game.js';
import { chancePhrase, pegs } from './words.js';
import { format, t, translate } from '../lang.js';

const PATIENCE = 2500; // столько ждём, что телевизор ответит на нажатие, потом показываем, как у него
const SALUTE = 160; // мс между залпами победителя
const BIG = 1.3; // во столько раз кубик крупнее, когда он у тебя в руке

const random = (a, b) => a + Math.random() * (b - a);

/**
 * root — место на экране; act(нажатие) — отправить телевизору; cheers — ряд кнопок с
 * реакциями; headline(текст, важно) — строка наверху экрана.
 */
export function createLudoPad({ view, calm, root, act, cheers, headline }) {
  root.innerHTML = `
    <div class="words"><h2></h2><p></p></div>
    <div class="ground"><button class="call" aria-hidden="true" tabindex="-1"></button></div>
    <div class="tray">
      <div class="seat tile me"><b class="name"></b><span class="pegs"></span></div>
      <button class="call" data-t-label aria-label="Бросить кубик" hidden></button>
    </div>
    <div class="deeds"></div>
    <footer class="panel">
      <p class="tally"></p>
      <div class="actions">
        <button class="key white"><b></b><span></span></button>
        <button class="key citron"><b></b><span></span></button>
      </div>
    </footer>`;
  translate(root);
  const [words, field, tray, deeds, panel] = root.children;
  const [title, note] = words.children;
  const [mine, call] = tray.children, choice = field.children[0];
  const tally = panel.children[0];
  const [rollKey, extraKey] = panel.querySelectorAll('.key');
  const board = createBoard({ view, calm, root });
  const hand = createHandful(view, 1, { calm, crew: board.crew });

  let now = null; // последнее от телевизора: { play, me, host, people, waiting }
  let scene = ''; // 'wait', 'hand', 'air', 'pick', 'seen' или 'over'
  let sent = null; // нажатие, на которое ещё нет ответа: { step, time }
  let flight = 0; // меняется с каждой новой сценой: старые анимации дальше не идут
  let landing = false; // кубик ещё летит
  let shown = 0; // какой по счёту ход уже показан на поле
  let walks = Promise.resolve(); // ходы показываем строго по очереди
  let pending = 0; // сколько ходов ещё не показано
  let thrown = ''; // какой бросок уже лежит под полем
  let aim = null;
  let volley = 0; // когда был последний залп и какой он по счёту
  let shots = 0;

  const place = () => now.play.ids.indexOf(now.me.id);

  // ---------- Где что лежит ----------

  function layout() {
    const rect = field.getBoundingClientRect(), under = tray.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    if (now) board.lay(now.play.players.length);
    const unit = Math.min((under.height || 114) / 1.9, rect.width / 6, 60); // в конце партии места под кубик нет
    aim = board.fit(rect, { unit, tilt: 64, far: 30 });
    root.style.setProperty('--die-width', `${unit}px`);
  }

  /** Середина места под полем; size — какого размера там кубик. На узком экране он чуть правее: слева плитка. */
  function spot(size = 1) {
    const { x, y } = center(tray.getBoundingClientRect()), edge = mine.getBoundingClientRect().right + aim.unit * BIG * 0.8;
    return Object.assign({ size, angle: 0 }, view.spotAt(Math.max(x, edge), y, size / 2));
  }

  /** За верхним краем экрана — там, где телевизор. */
  const beyond = () => view.spotAt(aim.x, -120).z;

  // ---------- Кубик ----------

  /** Кубик падает сверху, от телевизора. */
  function arrive(value, size, how = {}) {
    hand.put(0, { x: random(-1, 1), z: beyond(), value, angle: random(-60, 60) });
    return hand.fly(0, Object.assign(spot(size), { value, angle: random(-9, 9) }), Object.assign({ time: 0.5, height: 1.6, twirl: 1 }, how));
  }

  /** И улетает обратно вверх. */
  function depart() {
    sound.whoosh(0.12);
    return hand.fly(0, { x: random(-0.6, 0.6), z: beyond() - 2, size: 1.2 }, { time: 0.36, height: 1.4, twirl: 1 });
  }

  // ---------- Поле ----------

  /** Новое положение на поле: последний ход показываем, а если пропустили больше — просто расставляем. */
  function follow(play) {
    const { last, players } = play, n = last ? last.n : 0;
    if (n === shown + 1 && !document.hidden) {
      pending++;
      walks = walks.then(async () => {
        if (!now) return;
        // Чужие ходы слышно с телевизора: здесь звучат только свои.
        const mine = last.who === place(), hurt = Boolean(last.eaten) && last.eaten[0] === place();
        await board.walk(players, last, {
          step: (k, of) => mine && sound.step(k, of),
          hit(at) {
            if (mine || hurt) sound.eat();
            fx.pop(at.x, at.y, { count: 16, power: 0.4, life: 1 });
            say(t('Ам!'), t('{name}: фишка на старт', { name: players[last.eaten[0]].name }));
            if (navigator.vibrate && (mine || hurt)) navigator.vibrate(mine ? 40 : [70, 50, 130]);
            if (hurt) quake(root);
          },
          home(at) {
            if (mine) sound.gain(400, 0);
            fx.pop(at.x, at.y, { count: 20, power: 0.45 });
          },
        });
        pending--;
        if (now && !pending) board.place(now.play.players);
      });
    } else if (n !== shown || !pending) {
      const again = !n && shown; // новая партия: фишки снова сыплются на поле
      walks = walks.then(() => {
        if (!now) return;
        board.place(players);
        if (again) board.crew.drop();
      });
    }
    shown = n;
  }

  // ---------- Сцены ----------

  function sceneOf({ phase, turn, busy }) {
    if (phase === 'over') return busy ? 'seen' : 'over';
    if (turn !== place()) return 'wait';
    if (phase === 'ready') return busy ? 'wait' : 'hand';
    if (phase === 'fly') return 'air';
    return phase === 'choose' && !busy ? 'pick' : 'seen';
  }

  /** Пришло состояние от телевизора. */
  function render(next) {
    const first = !now;
    now = next;
    const { play, waiting } = next;
    if (first) {
      shown = play.last ? play.last.n : 0;
      layout(); // теперь известно, сколько игроков и какая доска
      board.place(play.players);
    } else follow(play);
    // Телевизор ещё не ответил на наше нажатие: здесь уже новее, чем у него.
    if (sent && play.step === sent.step && (waiting || Date.now() - sent.time < PATIENCE)) return;
    sent = null;
    const following = sceneOf(play);
    if (following !== scene) enter(following);
    else {
      if (scene === 'wait' || scene === 'seen') watch();
      show();
    }
  }

  async function enter(next) {
    const me = ++flight, before = scene;
    scene = next;
    landing = false;
    fist.open();
    hand.show(true);
    board.offer();
    if (next === 'hand') {
      landing = true;
      hand.dim(0, false);
      if (navigator.vibrate) navigator.vibrate(60);
      if (before !== 'seen' && before !== 'air') sound.next();
      show();
      pop(title);
      thrown = '';
      if (before === 'seen' || before === 'air') await hand.fly(0, spot(BIG), { time: 0.32, height: 0.8 });
      else await arrive(1 + Math.floor(random(0, 6)), BIG);
    } else if (next === 'pick' || next === 'seen' || next === 'wait') {
      watch();
      if (next === 'pick') {
        const { players, turn, moves } = now.play;
        await walks;
        if (me !== flight) return;
        board.offer(players, turn, moves.map(([piece, to]) => ({ piece, to })));
        pop(title);
      }
    } else if (next === 'over') {
      thrown = '';
      if (before) depart();
      await walks;
      if (me !== flight) return;
      show();
      if (winner(now.play) === place()) celebrate(me);
    }
    if (me !== flight) return;
    landing = false;
    show();
  }

  /** Кубик под полем повторяет то, что лежит на телевизоре. */
  function watch() {
    const { turn, phase, roll, tries, hold, last } = now.play;
    const next = [turn, tries, last ? last.n : 0, phase === 'fly' ? 'fly' : roll, phase === 'ready' && hold].join();
    if (thrown === next) return;
    const known = thrown !== '';
    thrown = next;
    const dim = phase === 'ready' && !hold;
    hand.dim(0, dim);
    if (roll && phase !== 'fly') {
      // Свой кубик возвращается с телевизора, а чужой так и лежал под полем.
      if (!known || hand.look(0).z < view.spotAt(aim.x, 0).z) arrive(roll, 1);
      else hand.fly(0, Object.assign(spot(), { value: roll, angle: random(-9, 9) }), { time: 0.42, height: 1.5, twirl: 1 });
      if (roll === 6) sound.six();
    } else if (phase === 'fly' || hold) hand.shake([0], [spot(0.9)]);
    else if (known) {
      if (hand.shaking(0)) hand.drop([0]);
      hand.fly(0, spot(0.9), { time: 0.3, height: 0.2 });
    } else arrive(1 + Math.floor(random(0, 6)), 0.9);
  }

  async function celebrate(me) {
    fx.rain(3.5, 40);
    if (navigator.vibrate) navigator.vibrate([60, 60, 60, 60, 200]);
    pop(title, 420);
    for (let lap = 0; me === flight && !calm; lap++) {
      await board.dance(place());
      await new Promise((done) => setTimeout(done, lap < 4 ? 900 : 5000));
    }
  }

  // ---------- Надписи и кнопки ----------

  function say(big, small = '') {
    if (title.textContent !== big) {
      title.textContent = big;
      squeeze(title);
    }
    note.textContent = small;
  }

  function show() {
    if (!now) return;
    const { play, host, people } = now;
    const me = place(), my = play.players[me];
    if (!my) return;
    const { players, phase, turn, ids, hold, moves } = play;
    const over = scene === 'over', best = winner(play), won = over && best === me;
    root.dataset.scene = scene;
    root.classList.toggle('won', won);
    headline(t('Лудо'));

    mine.className = `seat tile me ${fieldFor(players.length).colors[my.corner]}${turn === me && !over ? ' turn' : ''}`;
    if (mine.children[0].textContent !== my.name) {
      mine.children[0].textContent = my.name;
      squeeze(mine.children[0]);
    }
    mine.children[1].innerHTML = pegs(housed(play, me), my.pieces.length);
    call.hidden = landing || Boolean(sent) || scene !== 'hand';
    choice.hidden = !(scene === 'pick' || won);

    fillNote(tally, []);
    fillKey(rollKey, '');
    fillKey(extraKey, '');
    const chatting = scene === 'wait' || (over && !won);
    if (chatting && cheers.parentNode !== panel) panel.insertBefore(cheers, panel.lastElementChild);
    cheers.hidden = !chatting;

    if (scene === 'hand') {
      const chance = chancePhrase(play);
      if (!fist.held) say(play.again ? chance : t('Твой ход!'), (!play.again && chance) || (shake.on ? t('Встряхни телефон или смахни кубик') : t('Смахни кубик вверх')));
      fillKey(rollKey, t('Бросить'), '', !landing && !sent);
    } else if (scene === 'air') say(t('Смотри на телевизор'));
    else if (scene === 'pick') say(t('Выбери фишку'), moves.some(([, to]) => to === 0) ? t('Можно вывести новую') : '');
    else if (scene === 'seen') say(phase === 'stuck' ? t('Ходить нечем') : t('Выпало {n}', { n: format(play.roll) }));
    else if (over) {
      if (won) say(t('Победа!'), t('Касайся экрана: на телевизоре салют'));
      else say(t('{n}-е место', { n: rank(play, me) }), t('Первое место: {name}', { name: players[best].name }));
      showDeeds(my);
      if (host === now.me.id) {
        fillKey(rollKey, t('Ещё раз'));
        fillKey(extraKey, t('Сменить игроков'));
      } else {
        const leader = people.find((one) => one.id === host);
        if (leader) fillNote(tally, [t('Дальше решает {name}', { name: leader.name })]);
      }
    } else if (scene === 'wait') {
      const on = Boolean((people.find((one) => one.id === ids[turn]) || {}).on);
      const after = (me - turn + players.length) % players.length === 1;
      const lost = !on && turn !== me;
      const happening = {
        ready: hold ? t('Трясёт кубик…') : chancePhrase(play) || (after ? t('Следующий ход твой') : t('Берёт кубик')),
        fly: t('Бросает кубик'),
        choose: t('Выбирает фишку'),
        stuck: t('Ходить нечем'),
        walk: after && !play.again ? t('Следующий ход твой') : '',
      };
      say(turn === me ? t('Твой ход!') : t('Ходит {name}', { name: players[turn].name }), lost ? t('Не в сети, ждём') : happening[phase]);
      if (lost && !play.busy) fillKey(rollKey, t('Передать ход дальше'), '', !sent);
    }
    brink();
  }

  /** Тень кубика кончается у края того, что под ним: кнопки или реакций. Пусто — ложится, как есть. */
  function brink() {
    if (!aim) return;
    const { left, top } = panel.getBoundingClientRect(), empty = cheers.hidden && rollKey.hidden;
    const keys = empty ? null : { left, top: top + parseFloat(getComputedStyle(panel).paddingTop) };
    if (JSON.stringify(aim.keys || null) === JSON.stringify(keys)) return;
    aim = Object.assign({}, aim, { keys });
    view.aim(aim);
    hand.redraw();
  }

  /** Чем запомнится эта партия тебе. */
  function showDeeds({ pieces, ate, lost, sixes }) {
    const done = housed(now.play, place()), cells = [[ate, t('съедено фишек')], [lost, t('потеряно фишек')], [sixes, t('выпало шестёрок')]];
    if (done < pieces.length) cells.unshift([`${done}/${pieces.length}`, t('фишек дома')]);
    deeds.innerHTML = cells.map(() => '<p><b></b><span></span></p>').join('');
    cells.forEach(([value, label], i) => {
      deeds.children[i].children[0].textContent = value;
      deeds.children[i].children[1].textContent = label;
    });
  }

  // ---------- Нажатия ----------

  const send = (what) => {
    sent = { step: now.play.step, time: Date.now() };
    act(Object.assign({ at: now.play.step }, what));
  };

  function rollDie() {
    if (sent || landing || scene !== 'hand') return;
    fist.open();
    send({ do: 'roll' });
    flight++;
    scene = 'air';
    thrown = 'air';
    depart();
    show();
  }

  function pick(x, y) {
    if (sent || scene !== 'pick') return;
    const piece = board.pick(x, y);
    if (piece < 0) return;
    send({ do: 'go', piece });
    flight++;
    scene = 'seen';
    board.offer();
    sound.key();
    show();
  }

  /** Победитель запускает салют: у себя и на телевизоре. */
  function salute({ clientX: x, clientY: y }) {
    if (Date.now() - volley < SALUTE) return;
    volley = Date.now();
    fx.pop(x, y, { count: 18, power: 0.5, life: 1.2 });
    sound.mark(true, 1 + (shots++ % 8));
    act({ do: 'fire', x: x / innerWidth, y: y / innerHeight, light: 1 });
  }

  rollKey.addEventListener('click', () => {
    if (scene === 'over') act({ do: 'again' });
    else if (scene === 'wait') send({ do: 'pass' });
    else rollDie();
  });
  extraKey.addEventListener('click', () => scene === 'over' && act({ do: 'lobby' }));
  choice.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button) return;
    if (scene === 'over') salute(event);
    else pick(event.clientX, event.clientY);
  });

  const fist = createFist({
    view, hand, call, act, say,
    low: () => panel.getBoundingClientRect().top + 8,
    words: { fly: () => t('Отпустишь — полетит'), stay: () => t('Отпустишь — останется'), stop: () => t('Остановишься — полетит') },
    may: () => !sent && !landing && scene === 'hand',
    take: () => ({ dice: [0], spots: [spot(BIG)] }),
    roll: rollDie,
    back() {
      hand.fly(0, spot(BIG), { time: 0.3, height: 0.3 });
      show();
    },
  });

  return {
    render,

    /** Телефон заговорил на другом языке. */
    relabel: show,

    /** Экран открыли. */
    start: () => shake.listen(fist.motion),

    layout() {
      const { size, value } = hand.look(0), turned = hand.moving ? { value } : { q: hand.turn(0) };
      layout();
      if (!aim || !now) return;
      if (scene !== 'over' && scene !== 'air') hand.put(0, Object.assign(spot(size), turned));
      show();
    },

    /** Экран закрывают: холст отдаём чистым. */
    stop() {
      shake.listen(null);
      flight++;
      scene = thrown = '';
      sent = now = null;
      fist.open();
      board.offer();
      board.place([]);
      hand.show(false);
      fx.clear();
      view.draw({ dice: [] });
    },
  };
}
