import {createTwitch,validChannel} from './twitch.mjs';

const $ = id => document.getElementById(id);
const base = {channel:'',command:'!join',lives:3};
let config = base;
try { config = {...base,...JSON.parse(localStorage.getItem('wheel-v2-twitch-config'))}; } catch {}
const isCommand = v => /^![\p{L}\p{N}_-]{1,23}$/u.test(v);
if (!isCommand(config.command)) config = {...config,command:base.command};
if (!Number.isInteger(config.lives) || config.lives < 1 || config.lives > 9999) config = {...config,lives:3};
let ready = false, registration = false;
const renderRegistration = () => {
  $('join-label').textContent = config.command;
  $('join-state').textContent = registration ? '· запись открыта' : '· запись закрыта';
  $('join-toggle').textContent = registration ? 'Закрыть запись' : 'Открыть запись';
  $('join-toggle').disabled = !ready || !window.wheelStream.canRegister();
  $('join-toggle').setAttribute('aria-pressed',String(registration));
};
const twitch = createTwitch({
  onStatus(text, {state,login}) {
    ready = state === 'connected';
    if (!ready) registration = false;
    $('twitch-card').dataset.live = String(ready);
    $('twitch-badge').textContent = ready ? 'Подключён' : state === 'error' ? 'Нет связи' : state === 'idle' ? 'Не подключён' : 'Подключение…';
    $('twitch-state').textContent = ready && login ? 'Канал: ' + login : text;
    $('twitch-dialog-status').textContent = text;
    $('twitch-disconnect').hidden = !['connected','connecting','retrying'].includes(state);
    $('twitch-connect').textContent = ready ? 'Сохранить настройки' : 'Подключить';
    $('twitch-connect').disabled = ['authorizing','connecting','retrying'].includes(state);
    renderRegistration();
  },
  onMessage(message) {
    if (!ready || !registration || !window.wheelStream.canRegister()) return;
    if (message.text.trim().toLocaleLowerCase() !== config.command.toLocaleLowerCase()) return;
    window.wheelStream.addFromChat(message,config.lives);
  }
});
$('join-command').value = config.command;
$('join-lives').value = config.lives;
$('twitch-channel').value = validChannel(config.channel) ? config.channel : '';
$('join-toggle').onclick = () => {
  if (ready && window.wheelStream.canRegister()) registration = !registration;
  renderRegistration();
};
document.addEventListener('wheel:spin', () => {
  registration = false;
  queueMicrotask(renderRegistration);
});
document.addEventListener('wheel:reset', () => {
  registration = false;
  queueMicrotask(renderRegistration);
});
$('undo').addEventListener('click',renderRegistration);
for (const id of ['restart-form','delete-form']) $(id).addEventListener('submit', () => {
  registration = false;
  queueMicrotask(renderRegistration);
});
$('twitch-config').addEventListener('submit', async e => {
  e.preventDefault();
  const channel = $('twitch-channel').value.trim().toLowerCase().replace(/^@/,''), command = $('join-command').value.trim(), lives = $('join-lives').valueAsNumber;
  if (!isCommand(command)) {
    $('twitch-dialog-status').textContent = 'Пример команды: !join или !игра. Без пробелов.';
    return;
  }
  if (!validChannel(channel)) {
    $('twitch-dialog-status').textContent = 'Укажи название Twitch-канала без ссылки.';
    $('twitch-channel').focus();
    return;
  }
  if (!Number.isInteger(lives) || lives < 1 || lives > 9999) return;
  const previous = config.channel;
  config = {channel,command,lives};
  try { localStorage.setItem('wheel-v2-twitch-config',JSON.stringify(config)); } catch {}
  renderRegistration();
  if (ready && previous === channel) { $('twitch-config').closest('dialog').close(); return; }
  if (ready) twitch.disconnect();
  twitch.connect(channel);
});
$('twitch-disconnect').onclick = () => twitch.disconnect();
renderRegistration();

