// Марафон на телевизоре: мини-игры и перебивки идут одна за другой в случайном порядке, очки
// копятся, а в конце — пьедестал. Сами мини-игры — в папке games, здесь только их череда.

import { HUES } from './hues.js';
import { MINIS, SHORTS, findMini } from './list.js';
import { another, makePlan, points, standing } from './plan.js';
import { createShow, rankIn } from './show.js';
import { format, plural, t } from '../lang.js';
import { fx } from '../fx.js';

/** changed() — разослать телефонам новое состояние; tell(телефон, записка) — шепнуть одному. */
export function createMarathonTv({ view, calm, root, changed, tell }) {
  const show = createShow({ view, calm, root, changed, tell });

  let party = null; // { ids, names, hues, plan, passed, round, totals, wins }
  let life = 0; // меняется, когда череда начинается заново: старая дальше не идёт
  let people = []; // кто в комнате и на связи ли
  let places = [];
  let gains = [];

  const last = () => party.round === party.plan.length - 1;

  // ---------- Плитки игроков ----------

  function seatPlayers() {
    show.seat(party.ids.map((id, i) => ({ id, name: party.names[i], hue: party.hues[i] })));
    showFolk();
  }

  /** Кто на связи и у кого сколько очков. */
  const showFolk = () => show.label((i) => format(party.totals[i]));

  // ---------- Череда ----------

  async function run() {
    const me = ++life;
    while (me === life && party.round < party.plan.length) {
      const result = await playOne(me);
      if (!result || me !== life) return;
      places = result;
      await showBoard(findMini(party.plan[party.round]));
      if (me !== life) return;
      party.round++;
      changed();
    }
    if (me === life) show.podium(party.totals, (total) => plural('{n} очко|{n} очка|{n} очков', total));
  }

  /**
   * Показать мини-игру и вернуть места; null — череду начали заново. Мини-игра сломалась — берём вместо
   * неё другую, как по кнопке «Другая игра», но не больше tries раз: дальше дело уже не в ней.
   */
  async function playOne(me, tries = 3) {
    const def = findMini(party.plan[party.round]);
    showFolk();
    try {
      return (await show.introduce(def, { kind: kindOf(def) })) && me === life ? await show.play() : null;
    } catch (error) {
      if (me === life && tries === 1) throw error;
      console.error(error);
      if (me !== life) return null;
      replace();
      return playOne(me, tries - 1);
    }
  }

  /** Что написать над названием игры: которая она по счёту. */
  function kindOf(def) {
    if (def.short) return t('Перебивка');
    if (last()) return t('Последняя игра: очки вдвойне!');
    const minis = (list) => list.filter((id) => !findMini(id).short).length;
    return t('Мини-игра {n} из {all}', { n: minis(party.plan.slice(0, party.round + 1)), all: minis(party.plan) });
  }

  /** Кто какое место занял, а потом — у кого теперь сколько очков. */
  function showBoard(def) {
    const was = party.totals.slice();
    gains = places.map((place) => points(place, def.short, last()));
    party.totals = was.map((total, i) => total + gains[i]);
    places.forEach((place, i) => place === 1 && party.wins[i]++);
    return show.board({ title: def.title(), sum: t('Общий счёт'), places, gains, was, totals: party.totals, loud: def.short ? 300 : 700 });
  }

  // ---------- Вход, выход и телефоны ----------

  function begin(ids, names, count) {
    party = {
      ids, names, hues: ids.map((id, i) => HUES[i % HUES.length]), count,
      plan: makePlan(count, MINIS.map(({ id }) => id), SHORTS.map(({ id }) => id)),
      passed: [], round: 0, totals: ids.map(() => 0), wins: ids.map(() => 0),
    };
  }

  const rank = (i) => rankIn(party.totals, i);

  return {
    /** Новый марафон или, если есть saved, продолжение с той же игры. */
    start({ players, options, saved }) {
      view.draw({ dice: [] });
      if (saved) party = JSON.parse(JSON.stringify(saved.party));
      else begin(players.map((one) => one.id), players.map((one) => one.name), options.rounds);
      party.plan = party.plan.map((id) => (findMini(id) ? id : MINIS[0].id)); // такой мини-игры больше нет
      party.passed = party.passed || [];
      seatPlayers();
      return run();
    },

    people(list) {
      people = list;
      show.people(list);
      if (party) showFolk();
    },

    act(person, what, leads) {
      const i = party ? party.ids.indexOf(person.id) : -1;
      if (i < 0) return;
      if (what.do === 'other' && show.stage === 'intro' && leads && what.at === show.step) swap();
      else if (what.do === 'go' && leads) show.go(what.at);
      else if (what.do === 'again' && show.stage === 'over' && leads) {
        begin(party.ids, party.ids.map((one, k) => (people.find((who) => who.id === one) || { name: party.names[k] }).name), party.count);
        seatPlayers();
        run();
      } else if (what.do === 'fire' && show.stage === 'over' && rank(i) === 1) show.salute(person, what);
      else show.act(person, what);
    },

    keys: show.keys,

    state() {
      if (!party) return null;
      const board = show.stage === 'board', def = findMini(party.plan[Math.min(party.round, party.plan.length - 1)]);
      return Object.assign(show.state(), {
        phase: show.stage === 'over' ? 'over' : 'play',
        id: def.id, ids: party.ids, names: party.names, hues: party.hues, totals: party.totals,
        places: board ? places : [], gains: board ? gains : [],
      });
    },

    save: () => ({ party }),

    relabel() {
      if (!party) return;
      showFolk();
      show.relabel();
    },

    seat: (id) => (party ? show.folk.children[party.ids.indexOf(id)] : null),
    /** Помидоры летят в того, кто впереди. */
    target: () => (party ? party.ids[standing(party.totals)[0]] : ''),

    layout: () => party && show.layout(),

    async stop(home) {
      life++;
      show.stop();
      fx.clear();
      party = null;
      view.draw({ dice: [] });
      return { q: null, aim: home };
    },
  };

  /** Ведущий не хочет эту игру. */
  function swap() {
    replace();
    run();
  }

  /** Берём другую игру такого же вида. */
  function replace() {
    const kind = findMini(party.plan[party.round]).short ? SHORTS : MINIS;
    another(party.plan, party.round, kind.map(({ id }) => id), party.passed);
  }
}
