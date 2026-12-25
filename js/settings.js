// Настройки: лист снизу, который открывает одна и та же кнопка на всех экранах телефона.

import { sound } from './sound/sound.js';

const SWITCHES = [
  { key: 'effects', name: 'Звуки', on: 'включены', off: 'выключены' },
  { key: 'music', name: 'Музыка', on: 'включена', off: 'выключена' },
];

const sheet = document.getElementById('settings');
let remote = null; // управление телевизором с телефона ведущего: () => ({ on, locked, turn(что, да или нет) })
let mute = false; // на джойстике музыки нет, она играет на телевизоре

const switches = (now, where, list) => `
  <div class="choice wide" role="group" data-where="${where}">
    ${list.map(({ key, name, on, off }) => `<button class="key" data-switch="${key}" aria-pressed="${now[key]}"><b>${name}</b><span>${now[key] ? on : off}</span></button>`).join('')}
  </div>`;

function draw() {
  const tv = remote && remote();
  sheet.innerHTML = `
    <h2>Настройки</h2>
    <h3>${mute ? 'Звук на этом телефоне' : 'Звук'}</h3>
    ${switches(sound.on, 'here', SWITCHES.slice(0, mute ? 1 : 2))}
    ${/iPhone|iPad/.test(navigator.userAgent) ? '<p class="small">Включено, а не слышно? Проверь рычажок «Без звука» сбоку айфона</p>' : ''}
    ${tv ? `<h3>Звук на телевизоре</h3>${switches(tv.on, 'tv', SWITCHES)}` : ''}
    ${tv && tv.locked ? '<p class="small">Нажми ОК на пульте: без этого телевизор не даёт игре звучать</p>' : ''}
    <div class="actions"><button class="key white" data-close autofocus><b>Готово</b></button></div>`;
}

sheet.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (event.target === sheet || (button && button.hasAttribute('data-close'))) sheet.close();
  if (!button || !button.dataset.switch) return;
  const key = button.dataset.switch, value = button.getAttribute('aria-pressed') !== 'true';
  if (button.parentElement.dataset.where === 'tv') remote().turn(key, value);
  else sound.turn(key, value);
  draw();
  sheet.querySelector(`[data-where="${button.parentElement.dataset.where}"] [data-switch="${key}"]`).focus({ preventScroll: true });
});

export const settings = {
  /** pad — это джойстик; tv — см. remote наверху, только для ведущего. */
  open({ pad = false, tv = null } = {}) {
    mute = pad;
    remote = tv;
    draw();
    sheet.showModal();
    sheet.scrollTop = 0;
  },

  close() {
    if (sheet.open) sheet.close();
  },

  /** Телевизор прислал новое: обновить открытый лист. */
  refresh() {
    if (sheet.open && remote) draw();
  },
};
