// Город: сорок клеток по кругу, восемь районов и что сколько стоит. Названия — в words.js,
// картинки — в signs.js, а что на клетке происходит — в game.js.

export const LIFT = 13, FOUNTAIN = 20, TRAP = 33; // лифт, фонтан и клетка, с которой отправляют в лифт
export const FLOORS = 5; // четыре дома, пятый — отель

/** Районы: места по порядку, сколько каждое стоит и почём в районе дом. */
export const DISTRICTS = [
  { places: ['fruit', 'greens'], prices: [60, 80], floor: 50 },
  { places: ['donuts', 'icecream', 'coffee'], prices: [100, 100, 120], floor: 60 },
  { places: ['flowers', 'cactus', 'mushrooms'], prices: [140, 140, 160], floor: 80 },
  { places: ['fish', 'ducks', 'cats'], prices: [180, 180, 200], floor: 100 },
  { places: ['boots', 'umbrellas', 'hats'], prices: [220, 220, 240], floor: 120 },
  { places: ['ghosts', 'love', 'balloons'], prices: [260, 260, 280], floor: 150 },
  { places: ['pier', 'boats', 'lighthouse'], prices: [300, 300, 320], floor: 180 },
  { places: ['moon', 'rocket'], prices: [360, 400], floor: 200 },
];

const RIDE = 200, WORKS = 150; // сколько стоят транспорт и станция
const RIDES = [30, 60, 120, 240]; // плата, если у хозяина один транспорт, два, три и все четыре
const WATTS = [5, 12]; // станция: столько за каждое очко на кубиках, если она одна и если их две

/** Плата: base — без домов, дальше с одним домом, двумя… Чем дороже место, тем дороже в нём гостить. */
function rents(price) {
  const top = price * 5, ten = (n) => Math.round(n / 10) * 10;
  return [Math.round((price * (0.06 + price / 6000)) / 5) * 5, ten(top * 0.09), ten(top * 0.27), ten(top * 0.62), ten(top * 0.82), top];
}

/** Дорога по порядку: цифра — район, остальное — особые клетки. */
const ROUTE = ['start', 0, 0, 'what', 1, 1, 1, 'taxi', 'tax', 2, 2, 2, 'what', 'lift', 'tram', 'what', 'power', 3, 3, 3,
  'fountain', 4, 4, 4, 5, 5, 5, 'train', 'what', 6, 6, 6, 'water', 'trap', 'plane', 'what', 'jewels', 'what', 7, 7];

const TAXES = { tax: 150, jewels: 100 };

/**
 * Клетки: { kind, id, price, … }. kind: 'shop' — место в районе, 'ride' — транспорт, 'works' — станция:
 * их можно купить; 'start', 'lift', 'fountain', 'trap', 'tax' и 'what' — нельзя.
 */
export const CELLS = ROUTE.map((what, i) => {
  if (typeof what === 'number') {
    const { places, prices, floor } = DISTRICTS[what], k = i - ROUTE.indexOf(what), price = prices[k];
    return { kind: 'shop', id: places[k], district: what, price, floor, rents: rents(price) };
  }
  if (['taxi', 'tram', 'train', 'plane'].includes(what)) return { kind: 'ride', id: what, price: RIDE };
  if (what === 'power' || what === 'water') return { kind: 'works', id: what, price: WORKS };
  if (what in TAXES) return { kind: 'tax', id: what, sum: TAXES[what] };
  return { kind: what, id: what };
});

const all = CELLS.map((one, i) => i);

/** Клетки, у которых бывает хозяин, и какие из них вместе: районы, весь транспорт, обе станции. */
export const LOTS = all.filter((i) => CELLS[i].price);
export const SETS = DISTRICTS.map((one, d) => all.filter((i) => CELLS[i].district === d)).concat([all.filter((i) => CELLS[i].kind === 'ride'), all.filter((i) => CELLS[i].kind === 'works')]);
export const setOf = (cell) => SETS.find((list) => list.includes(cell));

export { RIDES, WATTS };
