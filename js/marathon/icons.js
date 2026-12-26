// Картинки для «Найди пару»: тридцать одна, все разные и по форме, и по цвету. Лежат на тёмной
// плитке, поэтому светлые здесь светятся, а совсем тёмных нет.

export const fill = (color) => `fill="var(--${color})"`;
export const line = (color, wide = 6) => `fill="none" stroke="var(--${color})" stroke-width="${wide}" stroke-linecap="round" stroke-linejoin="round"`;
export const shape = (d, color, more = '') => `<path d="${d}" ${fill(color)}${more}/>`;
/** Вещь с тёмной нижней гранью, как у плиток. */
export const solid = (d, color, deep = 5) => `${shape(d, `${color}-side`, ` transform="translate(0 ${deep})"`)}${shape(d, color)}`;
export const spot = (x, y, r, color) => `<circle cx="${x}" cy="${y}" r="${r}" ${fill(color)}/>`;
export const shine = (d, wide = 6) => `<path d="${d}" ${line('flash', wide)} opacity="0.5"/>`;
const eye = (x, y, r = 5) => spot(x, y, r, 'pip') + spot(x + r * 0.3, y - r * 0.35, r * 0.35, 'flash');

const ART = [
  // Яблоко
  `${solid('M50 28C42 18 10 17 10 48c0 24 17 40 29 40 6 0 8-3 11-3s5 3 11 3c12 0 29-16 29-40 0-31-32-30-40-20z', 'red')}<path d="M50 28C49 18 52 12 56 7" ${line('orange-side')}/>${shape('M57 20C59 7 73 2 86 5c-2 13-15 20-29 15z', 'green')}${shine('M23 46q2-11 11-13')}`,
  // Лимон
  `${solid('M9 57c-6-3-6-11 0-15C16 22 32 12 51 12s34 10 40 28c7 4 7 13 0 17-6 18-21 28-40 28S15 75 9 57z', 'yellow')}${shape('M52 14C53 3 65-2 78 1c-1 11-13 18-26 13z', 'green')}${spot(40, 62, 2.6, 'yellow-side')}${spot(56, 70, 2.6, 'yellow-side')}${spot(66, 56, 2.6, 'yellow-side')}${shine('M24 42q5-13 17-16')}`,
  // Вишни
  `<path d="M29 58C30 38 40 20 62 8M70 60C70 40 68 22 62 8" ${line('green-side', 5)}/>${shape('M62 9c8-9 23-8 32 1-9 9-24 9-32-1z', 'green')}${spot(28, 74, 21, 'red-side')}${spot(28, 71, 21, 'red')}${spot(71, 78, 19, 'red-side')}${spot(71, 75, 19, 'red')}${shine('M17 69q1-8 8-9', 5)}${shine('M61 73q1-7 7-8', 5)}`,
  // Арбуз
  `${solid('M4 26a46 54 0 0 0 92 0z', 'green')}${shape('M11 26a39 45 0 0 0 78 0z', 'die')}${shape('M17 26a33 38 0 0 0 66 0z', 'red')}<g ${fill('pip')}><ellipse cx="35" cy="37" rx="3" ry="4.6"/><ellipse cx="65" cy="37" rx="3" ry="4.6"/><ellipse cx="50" cy="50" rx="3" ry="4.6"/><ellipse cx="50" cy="33" rx="3" ry="4.6"/></g>`,
  // Морковка
  `<path d="M50 34C46 22 40 14 29 10M50 34V5M50 34c4-12 10-20 21-24" ${line('green', 8)}/>${shape('M27 38c11-12 35-12 46 0 6 10-13 47-23 60C40 85 21 48 27 38z', 'orange')}${shape('M60 31c6 1 10 4 13 7 6 10-13 47-23 60 0-12 14-40 10-67z', 'orange-side')}<path d="M32 50h13M38 65h10M44 78h7" ${line('orange-side', 4)}/>`,
  // Мухомор
  `${solid('M36 52h28l4 32q0 6-7 6H39q-7 0-7-6z', 'die')}${solid('M6 52C4 24 24 5 50 5s46 19 44 47c0 7-88 7-88 0z', 'red')}${spot(33, 25, 8, 'flash')}${spot(60, 18, 6, 'flash')}${spot(75, 38, 8, 'flash')}${spot(50, 41, 6.5, 'flash')}${spot(21, 44, 5, 'flash')}`,
  // Кактус
  `<path d="M20 30v10q0 13 14 13h32q14 0 14-14V24" ${line('green', 14)}/><rect x="37" y="6" width="26" height="66" rx="13" ${fill('green')}/><path d="M50 20v7M50 38v7M44 30v5M56 30v5" ${line('green-side', 4)}/>${spot(50, 7, 6, 'pink')}${solid('M27 68h46l-5 21q-1 4-6 4H38q-5 0-6-4z', 'orange', 3)}<rect x="21" y="61" width="58" height="13" rx="5" ${fill('orange')}/><path d="M29 77h42" ${line('orange-side', 4)}/>`,
  // Цветок
  `<path d="M50 50v45" ${line('green-side', 7)}/>${shape('M50 88C36 90 24 82 22 68c15-1 27 7 28 20zM50 82c13 0 23-8 25-20-14 0-25 8-25 20z', 'green')}<g ${fill('pink')}>${[0, 1, 2, 3, 4, 5].map((i) => `<circle cx="${(50 + 20 * Math.sin((i * Math.PI) / 3)).toFixed(1)}" cy="${(34 - 20 * Math.cos((i * Math.PI) / 3)).toFixed(1)}" r="13.5"/>`).join('')}</g>${spot(50, 34, 12, 'yellow')}${spot(46, 32, 2, 'yellow-side')}${spot(54, 32, 2, 'yellow-side')}${spot(50, 39, 2, 'yellow-side')}`,
  // Мороженое
  `${shape('M25 46h50L53 95q-3 4-6 0z', 'orange')}<path d="M34 56l25 22M47 52l17 15M66 56L41 78M53 52L36 67" ${line('orange-side', 3.5)}/>${shape('M19 50C11 22 30 10 50 10s39 12 31 40q-7 9-15 1-8 9-16 0-8 9-16 0-8 8-15-1z', 'pink')}${spot(50, 9, 8, 'red')}${shine('M30 36q2-11 11-14')}`,
  // Пончик
  `<g fill-rule="evenodd">${shape('M50 13a42 42 0 1 0 .01 0zM50 41a14 14 0 1 1-.01 0z', 'orange-side')}${shape('M50 7a42 42 0 1 0 .01 0zM50 35a14 14 0 1 1-.01 0z', 'orange')}${shape('M50 11c22 0 38 14 38 36 0 9-7 13-13 9-3 9-12 11-17 5-5 9-15 8-19 0-6 6-14 3-15-5-7 2-12-2-12-9 0-22 16-36 38-36zM50 35a14 14 0 1 1-.01 0z', 'pink')}</g><path d="M28 30l6 4" ${line('yellow', 5)}/><path d="M50 18v7" ${line('teal', 5)}/><path d="M72 28l-6 5" ${line('flash', 5)}/><path d="M24 46h6" ${line('teal', 5)}/><path d="M73 45l6 3" ${line('yellow', 5)}/>`,
  // Кружка
  `<path d="M72 42h7q12 0 12 13T77 69h-9" ${line('blue-side', 9)}/>${solid('M10 34h64v36q0 17-17 17H27q-17 0-17-17z', 'blue')}<ellipse cx="42" cy="34" rx="32" ry="8" ${fill('die')}/><ellipse cx="42" cy="35" rx="25" ry="5" ${fill('orange-side')}/><path d="M32 19c-7-6 5-9-1-16M52 19c-7-6 5-9-1-16" ${line('flash', 5)} opacity="0.7"/>${shine('M20 51v14', 5)}`,
  // Рыбка
  `${shape('M28 52 5 26v52z', 'blue-side')}${solid('M16 52c12-26 38-33 60-25 13 5 19 15 22 25-5 10-13 20-27 24-22 6-43 0-55-24z', 'blue')}${shape('M50 27c-3-11 7-14 19-14-3 7-1 11 4 15z', 'blue-side')}<path d="M54 40q10 11 0 24" ${line('blue-side', 5)}/>${eye(80, 45, 5.5)}`,
  // Кот
  `${shape('M10 50V9l31 20zM90 50V9L59 29z', 'orange-side')}${shape('M17 38V20l13 9zM83 38V20l-13 9z', 'pink')}${solid('M50 21c29 0 43 14 43 34S75 90 50 90 7 75 7 55s14-34 43-34z', 'orange')}<path d="M50 23v14M37 25l3 11M63 25l-3 11" ${line('orange-side', 5)}/>${eye(32, 54, 6)}${eye(68, 54, 6)}${shape('M44 63h12l-6 7z', 'pink')}<path d="M50 70q-6 8-13 3M50 70q6 8 13 3" ${line('pip', 4)}/>`,
  // Привидение
  `${solid('M13 85V46C13 21 29 4 50 4s37 17 37 42v39c0 8-8 8-12 2-4 7-9 7-13 0-4 7-8 7-12 0-4 7-8 7-12 0-4 7-9 7-13 0-4 6-12 6-12-2z', 'die')}<ellipse cx="38" cy="40" rx="5.5" ry="8" ${fill('pip')}/><ellipse cx="63" cy="40" rx="5.5" ry="8" ${fill('pip')}/><ellipse cx="50.500" cy="58" rx="6" ry="7" ${fill('pip')}/>${spot(27, 53, 5, 'pink')}${spot(74, 53, 5, 'pink')}`,
  // Божья коровка
  `<path d="M38 14 30 4M62 14l8-10" ${line('die-side', 4)}/>${spot(50, 24, 19, 'pip')}${spot(42, 17, 4.5, 'flash')}${spot(58, 17, 4.5, 'flash')}${spot(50, 60, 36, 'red-side')}${spot(50, 56, 36, 'red')}<path d="M50 22v69" ${line('pip', 5)}/>${spot(33, 44, 6.5, 'pip')}${spot(67, 44, 6.5, 'pip')}${spot(29, 65, 6, 'pip')}${spot(71, 65, 6, 'pip')}${spot(40, 79, 5, 'pip')}${spot(60, 79, 5, 'pip')}`,
  // Улитка
  `<path d="M80 40l-6-20M86 40l8-19" ${line('yellow', 5)}/>${spot(74, 19, 4.5, 'yellow')}${spot(94, 20, 4.5, 'yellow')}${shape('M9 91c-9 0-9-13 2-14h38c19 0 18-15 21-31 2-12 21-12 22 1 2 27-13 44-40 44z', 'yellow')}${spot(40, 52, 33, 'pink-side')}${spot(40, 48, 33, 'pink')}<path d="M41 49c4-6 13-2 12 6-1 11-17 14-24 4-8-13 2-29 18-28 9 1 15 6 18 13" ${line('pink-side', 6)}/>`,
  // Утка
  `${solid('M6 55c11 6 23 4 30-2 5-5 4-10 1-17C31 18 43 5 58 7c15 2 21 15 16 28-2 7 0 9 5 13 13 10 14 26 5 35-7 6-15 7-27 7H41C20 90 5 75 6 55z', 'yellow')}${shape('M38 61c11-9 27-8 35 2-5 16-15 20-23 18-9-2-13-10-12-20z', 'yellow-side')}${shape('M73 19c12-1 20 3 22 10-6 7-14 8-22 6z', 'orange')}${eye(61, 23, 5)}`,
  // Зонт
  `<path d="M50 10v70q0 12 10 12t10-10" ${line('die-side', 6)}/>${solid('M5 51C8 25 26 9 50 9s42 16 45 42q-8-8-15 0-7-8-15 0-8-8-15 0-7-8-15 0-8-8-15 0-7-8-15 0z', 'teal', 4)}${shape('M35 51C36 32 42 17 50 9c8 8 14 23 15 42q-8-8-15 0-7-8-15 0z', 'flash')}${spot(50, 7, 4, 'die-side')}`,
  // Сапог
  `${solid('M26 12h34v36c0 9 28 9 32 24 3 9 0 13-5 13H31q-5 0-5-5z', 'green')}<rect x="22" y="6" width="42" height="14" rx="6" ${fill('green-side')}/><path d="M26 77h64" ${line('green-side', 7)}/>${shine('M36 31v26')}`,
  // Колпак волшебника
  `<ellipse cx="50" cy="82" rx="47" ry="13" ${fill('pink-side')}/><ellipse cx="50" cy="78" rx="47" ry="13" ${fill('pink')}/>${shape('M22 78 47 9q3-8 10-3 14 6 17 18-8-4-12-2l16 56q-28 12-56 0z', 'pink')}<path d="M24 73q26 12 52 0" ${line('pink-side', 9)}/>${shape('M50 30l3.500 7.500 8 1-6 5.500 1.500 8-7-4-7 4 1.500-8-6-5.500 8-1z', 'yellow')}${spot(38, 58, 3.5, 'yellow')}${spot(62, 60, 3.5, 'yellow')}`,
  // Ключ
  `<path d="M44 50l40 40M70 78l11-11M80 88l11-11" ${line('yellow-side', 12)}/><circle cx="31" cy="37" r="21" ${line('yellow-side', 13)}/><path d="M44 46l40 40M70 74l11-11M80 84l11-11" ${line('yellow', 12)}/><circle cx="31" cy="32" r="21" ${line('yellow', 13)}/>`,
  // Якорь
  `<g transform="translate(0 5)"><path d="M50 26v60M30 37h40M12 56q3 32 38 32t38-32" ${line('blue-side', 11)}/></g><path d="M50 26v60M30 37h40M12 56q3 32 38 32t38-32" ${line('blue', 11)}/><circle cx="50" cy="15" r="9" ${line('blue', 8)}/>${shape('M2 62 13 43l15 17zM98 62 87 43 72 60z', 'blue')}`,
  // Ракета
  `${shape('M36 76q14 38 28 0z', 'yellow')}${shape('M42 76q8 24 16 0z', 'red')}${shape('M31 48 10 73q-2 6 4 6h20zM69 48l21 25q2 6-4 6H66z', 'red-side')}${shape('M50 1c17 12 24 30 24 48 0 13-3 23-7 31H33c-4-8-7-18-7-31C26 31 33 13 50 1z', 'die')}${shape('M50 1c10 7 17 16 21 27H29C33 17 40 8 50 1z', 'red')}${spot(50, 48, 12, 'die-side')}${spot(50, 48, 8, 'blue')}`,
  // Воздушный шарик
  `<path d="M50 76c-10 8 10 12 0 22" ${line('die-side', 4)}/>${shape('M43 80h14l-7-11z', 'red-side')}<ellipse cx="50" cy="41" rx="33" ry="37" ${fill('red-side')}/><ellipse cx="50" cy="38" rx="33" ry="36" ${fill('red')}/>${shine('M28 34q3-14 13-18', 7)}`,
  // Кораблик
  `<path d="M50 6v60" ${line('die-side', 6)}/>${shape('M45 8v50H9q24-18 36-50z', 'die')}${shape('M56 18v40h32Q66 46 56 18z', 'teal')}${solid('M5 65h90L85 85q-3 6-10 6H25q-7 0-10-6z', 'orange', 4)}${spot(34, 77, 4, 'flash')}${spot(50, 77, 4, 'flash')}${spot(66, 77, 4, 'flash')}`,
  // Машинка
  `${shape('M19 46l9-20q3-8 12-8h21q8 0 12 7l12 21z', 'teal')}${shape('M29 43l6-13q2-4 6-4h6v17zM54 26h6q4 0 7 4l7 13H54z', 'flash')}${solid('M15 42h70q11 0 11 12v12q0 7-7 7H11q-7 0-7-7V54q0-12 11-12z', 'teal', 5)}${spot(27, 76, 14, 'pip')}${spot(27, 76, 6, 'die-side')}${spot(74, 76, 14, 'pip')}${spot(74, 76, 6, 'die-side')}${spot(90, 54, 5, 'yellow')}`,
  // Домик
  `<rect x="66" y="10" width="13" height="26" rx="3" ${fill('red-side')}/>${solid('M17 42h66v45q0 4-4 4H21q-4 0-4-4z', 'die', 4)}${solid('M46 9q4-4 8 0l41 36q3 7-4 7H9q-7 0-4-7z', 'red', 4)}<path d="M41 91V70q0-7 9-7t9 7v21z" ${fill('teal')}/>${spot(50, 32, 7, 'yellow')}`,
  // Луна
  `${solid('M63 5C36 7 13 27 13 52s21 40 46 40c14 0 25-6 31-15-34 4-52-13-52-36 0-16 9-28 25-36z', 'yellow', 4)}${shape('M76 24l3.500 8 8.500 1-6.500 6 2 8.500-7.500-4.500-7.500 4.500 2-8.500-6.500-6 8.500-1z', 'flash')}${spot(30, 48, 4, 'yellow-side')}${spot(41, 72, 5, 'yellow-side')}${spot(29, 64, 2.6, 'yellow-side')}`,
  // Туча с молнией
  `${solid('M25 58C10 58 2 48 4 37c2-10 12-15 21-13C30 10 44 4 57 8c11 3 18 12 19 22 12-1 21 7 20 17-1 8-8 11-18 11z', 'die', 6)}${shape('M53 45 29 73h16l-8 25 32-35H52l11-18z', 'yellow')}`,
  // Сердце
  `${solid('M50 86C18 64 3 49 6 29 9 8 38 3 50 24 62 3 91 8 94 29c3 20-12 35-44 57z', 'red')}${shine('M20 34q1-11 12-13', 7)}`,
  // Магнит
  `${solid('M13 86V42a37 37 0 0 1 74 0v44H63V42a13 13 0 0 0-26 0v44z', 'red')}${solid('M13 66h24v20H13zM63 66h24v20H63z', 'die')}${shine('M24 40q3-15 15-20', 6)}`,
];

export const ICONS = ART.map((inside) => `<svg viewBox="0 0 100 100" aria-hidden="true">${inside}</svg>`);
