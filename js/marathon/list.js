// Все мини-игры марафона. Каждая — один файл в папке games: { id, title, rule, how, tv, pad }.
// Как добавить свою — в README.

import { brave } from './games/brave.js';
import { clock } from './games/clock.js';
import { crowd } from './games/crowd.js';
import { cups } from './games/cups.js';
import { curling } from './games/curling.js';
import { duel } from './games/duel.js';
import { hilo } from './games/hilo.js';
import { light } from './games/light.js';
import { only } from './games/only.js';
import { race } from './games/race.js';
import { same } from './games/same.js';
import { tap } from './games/tap.js';
import { tower } from './games/tower.js';
import { artist } from './games/artist.js';
import { auction } from './games/auction.js';
import { bluff } from './games/bluff.js';
import { chapaev } from './games/chapaev.js';
import { dump } from './games/dump.js';
import { hockey } from './games/hockey.js';
import { ladders } from './games/ladders.js';
import { lava } from './games/lava.js';
import { lotto } from './games/lotto.js';
import { paint } from './games/paint.js';
import { pairs } from './games/pairs.js';
import { quarter } from './games/quarter.js';
import { rope } from './games/rope.js';
import { sea } from './games/sea.js';
import { snakes } from './games/snakes.js';
import { treasure } from './games/treasure.js';

export const SHORTS = [tap, light, curling, brave, only, hilo, race, tower, clock, duel, crowd, cups, same]; // перебивки
export const MINIS = [paint, lava, snakes, treasure, chapaev, hockey, rope, auction, lotto, sea, artist, bluff, quarter, dump, pairs, ladders];

export const findMini = (id) => SHORTS.concat(MINIS).find((one) => one.id === id);
