// Настройки: лист снизу, который открывает одна и та же кнопка на всех экранах телефона.

import { LANGS, lang, t } from './lang.js';
import { sound } from './sound/sound.js';
import { shake } from './party/shake.js';

const SWITCHES = [
  { key: 'effects', name: () => t('Звуки'), state: (on) => (on ? t('включены') : t('выключены')) },
  { key: 'music', name: () => t('Музыка'), state: (on) => (on ? t('включена') : t('выключена')) },
];

const SHAKE = [{ key: 'shake', name: () => t('Встряхнуть телефон'), state: (on) => (on ? t('включено') : t('выключено')) }];

const sheet = document.getElementById('settings');
let remote = null; // управление телевизором с телефона ведущего: () => ({ on, locked, turn(что, да или нет), lang, speak(язык) })
let mute = false; // на джойстике музыки нет, она играет на телевизоре
let drawn = ''; // что известно о телевизоре на нарисованном листе
let refused = false; // телефон не дал следить за движением
let list = ''; // чей список языков раскрыт: 'here' — этого телефона, 'tv' — телевизора

const switches = (now, where, some) => `
  <div class="choice wide" role="group" data-where="${where}">
    ${some.map(({ key, name, state }) => `<button class="key" data-switch="${key}" aria-pressed="${Boolean(now[key])}"><b>${name()}</b><span>${state(now[key])}</span></button>`).join('')}
  </div>`;

/** Язык и список остальных; у каждого название на нём самом, чтобы нашёл и тот, кто других не знает. */
const voices = (where, chosen, label) => `
  <div class="voice"><span>${label}</span>
    <button class="key" data-list="${where}" aria-expanded="${list === where}"><b>${LANGS.find(({ id }) => id === chosen).name}</b><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9.5l6 6 6-6"/></svg></button>
  </div>
  ${list !== where ? '' : `<div class="choice langs" role="group" aria-label="${label}">
    ${LANGS.map(({ id, name }) => `<button class="key" lang="${id}" data-voice="${where}" aria-pressed="${id === chosen}"><b>${name}</b></button>`).join('')}
  </div>`}`;

function draw() {
  const tv = remote && remote();
  drawn = JSON.stringify(tv);
  sheet.innerHTML = `
    <h2>${t('Настройки')}</h2>
    ${voices('here', lang.id, t('Язык'))}
    ${tv && tv.lang ? voices('tv', tv.lang, t('Язык телевизора')) : ''}
    ${mute && shake.able ? `<h3>${t('Бросок')}</h3>${switches({ shake: shake.on }, 'here', SHAKE)}` : ''}
    ${refused ? `<p class="small">${t('Телефон не разрешил игре следить за движением')}</p>` : ''}
    <h3>${mute ? t('Звук на этом телефоне') : t('Звук')}</h3>
    ${switches(sound.on, 'here', SWITCHES.slice(0, mute ? 1 : 2))}
    ${/iPhone|iPad/.test(navigator.userAgent) ? `<p class="small">${t('Включено, а не слышно? Проверь рычажок «Без звука» сбоку айфона')}</p>` : ''}
    ${tv ? `<h3>${t('Звук на телевизоре')}</h3>${switches(tv.on, 'tv', SWITCHES)}` : ''}
    ${tv && tv.locked ? `<p class="small">${t('Нажми ОК на пульте: без этого телевизор не даёт игре звучать')}</p>` : ''}
    <div class="actions"><button class="key white" data-close autofocus><b>${t('Готово')}</b></button></div>`;
}

sheet.addEventListener('click', async (event) => {
  const button = event.target.closest('button');
  if (event.target === sheet || (button && button.hasAttribute('data-close'))) sheet.close();
  if (!button) return;
  const { list: other, voice } = button.dataset;
  if (other) {
    list = list === other ? '' : other;
    draw();
    sheet.querySelector(`[data-list="${other}"]`).focus({ preventScroll: true });
  } else if (voice) {
    list = '';
    if (voice === 'tv') remote().speak(button.lang);
    else lang.choose(button.lang);
    draw();
    sheet.querySelector(`[data-list="${voice}"]`).focus({ preventScroll: true });
  }
  if (!button.dataset.switch) return;
  const key = button.dataset.switch, value = button.getAttribute('aria-pressed') !== 'true';
  const { where } = button.parentElement.dataset;
  if (key === 'shake') refused = !(await shake.turn(value));
  else if (where === 'tv') remote().turn(key, value);
  else sound.turn(key, value);
  draw();
  sheet.querySelector(`[data-where="${where}"] [data-switch="${key}"]`).focus({ preventScroll: true });
});

export const settings = {
  /** pad — это джойстик; tv — см. remote наверху, только для ведущего. */
  open({ pad = false, tv = null } = {}) {
    mute = pad;
    remote = tv;
    refused = false;
    list = '';
    draw();
    sheet.showModal();
    sheet.scrollTop = 0;
  },

  close() {
    if (sheet.open) sheet.close();
  },

  /** Телевизор прислал новое: обновить открытый лист. Зря не трогаем: вдруг как раз нажимают кнопку. */
  refresh() {
    if (sheet.open && remote && JSON.stringify(remote()) !== drawn) draw();
  },
};

lang.watch(() => sheet.open && draw());
