// The page: connects the buttons and panels to the parts.
//   api.js      -> the server (menu, orders, agent)
//   avatars/    -> whichever avatar the server is set up for
//   speech.js   -> the microphone

import { api } from './api.js';
import { createAvatar, createBrowserVoice } from './avatars/index.js';
import { createListener } from './speech.js';

const $ = (selector) => document.querySelector(selector);
const statusEl = $('#status');
const connectBtn = $('#connectBtn');
const disconnectBtn = $('#disconnectBtn');
const connectionStatusEl = $('#connectionStatus');
const talkBtn = $('#talkBtn');
const recordBtn = $('#recordBtn');
const videoEl = $('#mediaElement');
const avatarPlaceholder = $('#avatarPlaceholder');
const taskInput = $('#taskInput');
const clearCartBtn = $('#clearCartBtn');
const menuDisplay = $('#menuDisplay');
const orderDisplay = $('#orderDisplay');

let orderId = null;

function log(message) {
  const line = document.createElement('div');
  line.textContent = message;
  statusEl.append(line);
  statusEl.scrollTop = statusEl.scrollHeight;
}

function showOrder(order) {
  orderId = order.id;
  orderDisplay.textContent = order.items.length ? order.text : 'No items yet';
}

// ── Avatar ───────────────────────────────────────────────────────────────────

const AVATAR_LABELS = {
  disconnected: 'Disconnected',
  connecting: 'Connecting…',
  connected: 'Connected',
  speaking: 'Speaking…',
};

// The avatar is chosen by the server's settings (GET /api/config). Until that
// answer arrives, and whenever a video avatar is not connected, the browser
// voice speaks instead.
const browserVoice = createBrowserVoice();
let avatar = browserVoice;

function showAvatarState(state) {
  const live = state === 'connected' || state === 'speaking';
  connectionStatusEl.textContent = AVATAR_LABELS[state];
  connectBtn.disabled = state !== 'disconnected';
  disconnectBtn.disabled = !live;
  videoEl.style.display = live ? 'block' : 'none';
  avatarPlaceholder.style.display = live ? 'none' : 'flex';
}

function useAvatar(name) {
  avatar = createAvatar(name, { videoEl, onLog: log, onState: showAvatarState });
  connectBtn.hidden = disconnectBtn.hidden = connectionStatusEl.hidden = !avatar.hasVideo;
  avatarPlaceholder.textContent = avatar.hasVideo ? 'Connect to see the avatar' : 'Voice only: no avatar is set up';
}

function say(text) {
  (avatar.connected ? avatar : browserVoice).speak(text);
}

connectBtn.addEventListener('click', async () => {
  log('Starting the avatar…');
  try {
    await avatar.connect();
    log('Avatar connected.');
  } catch (err) {
    log(`Avatar error: ${err.message}`);
  }
});

disconnectBtn.addEventListener('click', async () => {
  await avatar.disconnect();
  log('Avatar disconnected.');
});

// ── Ordering ─────────────────────────────────────────────────────────────────

async function ensureOrder() {
  if (!orderId) showOrder((await api.createOrder()).order);
  return orderId;
}

async function sendToAgent(text) {
  log(`You: ${text}`);
  try {
    let reply;
    try {
      reply = await api.sendMessage(await ensureOrder(), text);
    } catch (err) {
      // The server forgets orders when it restarts; start a new one and retry once.
      if (err.status !== 404) throw err;
      orderId = null;
      reply = await api.sendMessage(await ensureOrder(), text);
    }
    showOrder(reply.order);
    log(`OrderBuddy: ${reply.speech}`);
    say(reply.speech);
  } catch (err) {
    log(`Error: ${err.message}`);
  }
}

async function sendTypedMessage() {
  const text = taskInput.value.trim();
  if (!text) return;
  taskInput.value = '';
  await sendToAgent(text);
}

talkBtn.addEventListener('click', sendTypedMessage);
taskInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') sendTypedMessage();
});

clearCartBtn.addEventListener('click', async () => {
  try {
    if (orderId) showOrder((await api.clearOrder(orderId)).order);
  } catch {
    orderId = null;
    orderDisplay.textContent = 'No items yet';
  }
});

// ── Microphone ───────────────────────────────────────────────────────────────

const listener = createListener({
  onTranscript: sendToAgent,
  onError: log,
  onState(listening) {
    recordBtn.textContent = listening ? '⏹ Stop Listening' : 'Start Listening';
    if (listening) log('Listening. Speak naturally and pause to send.');
  },
});

recordBtn.addEventListener('click', () => {
  if (listener.listening) listener.stop();
  else listener.start();
});

// ── Start ────────────────────────────────────────────────────────────────────

videoEl.style.display = 'none';

api
  .getMenu()
  .then((menu) => (menuDisplay.textContent = menu.text))
  .catch(() => (menuDisplay.textContent = 'Failed to load menu.'));

api
  .getConfig()
  .then((config) => {
    useAvatar(config.avatar);
    if (!config.agent)
      log('No language model is set up on the server yet, so orders cannot be taken. See .env.example.');
    log(
      avatar.hasVideo
        ? 'Type an order and press Talk, or click Start Listening. Click Connect to bring up the avatar.'
        : 'Type an order and press Talk, or click Start Listening.',
    );
  })
  .catch(() => log('Could not reach the server.'));

ensureOrder().catch(() => {});
