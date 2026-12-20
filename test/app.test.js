'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createApp } = require('../src/app');
const { createMenuSource } = require('../src/knowledge/menu');
const { createInterpreter } = require('../src/agent/interpreter');
const { createLiveAvatarClient } = require('../src/avatar/liveavatar');
const { createAzureChat } = require('../src/agent/llm');
const { createSessionStore } = require('../src/orders/sessions');
const { createReceiptStore } = require('../src/orders/receipts');

const quiet = { error() {} };

/** Start the app on a free port with the given parts and return a small client for it. */
async function start(t, { chat, avatar } = {}) {
  const receiptsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orders-'));
  const app = createApp({
    menuSource: createMenuSource(),
    interpreter: chat ? createInterpreter({ chat }) : null,
    avatar: avatar ?? null,
    sessions: createSessionStore(),
    receipts: createReceiptStore(receiptsDir),
    log: quiet,
  });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, url, body) => {
    const response = await fetch(base + url, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await response.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {}
    return { status: response.status, json, text };
  };
  return { call, receiptsDir };
}

const modelSaying = (reply) => async () => JSON.stringify(reply);

test('serves the page and the menu from the knowledge base', async (t) => {
  const { call } = await start(t);
  assert.equal((await call('GET', '/')).status, 200);
  const menu = await call('GET', '/api/menu');
  assert.ok(menu.json.text.includes('Quarter Pounder'));
  assert.equal(menu.json.taxRate, 0.07);
});

test('does not serve server files', async (t) => {
  const { call } = await start(t);
  for (const url of ['/server.js', '/package.json', '/.env', '/src/app.js', '/knowledge/menu.json']) {
    assert.equal((await call('GET', url)).status, 404, url);
  }
});

test('takes an order end to end and saves the receipt', async (t) => {
  const { call, receiptsDir } = await start(t, {
    chat: modelSaying({ speech: 'Got it.', actions: [{ type: 'add', item: 'cheeseburger', qty: 2 }] }),
  });
  const created = await call('POST', '/api/orders');
  assert.equal(created.status, 201);
  const { id } = created.json.order;
  assert.match(id, /^[a-f0-9]{8}$/);

  const reply = await call('POST', `/api/orders/${id}/messages`, { text: 'two cheeseburgers' });
  assert.equal(reply.status, 200);
  assert.equal(reply.json.speech, 'Got it.');
  assert.equal(reply.json.order.total, 6.4);
  assert.ok(reply.json.order.text.includes('TOTAL:    $6.40'));
  assert.equal(fs.readFileSync(path.join(receiptsDir, `order_${id}.txt`), 'utf8'), reply.json.order.text);

  assert.equal((await call('GET', `/api/orders/${id}`)).json.order.items.length, 1);
  const cleared = await call('POST', `/api/orders/${id}/clear`);
  assert.deepEqual(cleared.json.order.items, []);
});

test('rejects bad requests', async (t) => {
  const { call } = await start(t, { chat: modelSaying({ speech: 'ok', actions: [] }) });
  const { id } = (await call('POST', '/api/orders')).json.order;
  assert.equal((await call('POST', `/api/orders/${id}/messages`, { text: '   ' })).status, 400);
  assert.equal((await call('POST', `/api/orders/${id}/messages`, { text: 'x'.repeat(501) })).status, 400);
  assert.equal((await call('POST', '/api/orders/deadbeef/messages', { text: 'hi' })).status, 404);
  assert.equal((await call('GET', '/api/orders/..%2F..%2F.env')).status, 404);
  assert.equal((await call('POST', '/api/orders/..%2F..%2Fx/clear')).status, 404);
});

test('explains when the agent or the avatar is not configured', async (t) => {
  const { call } = await start(t);
  assert.deepEqual((await call('GET', '/api/health')).json, { ok: true, agent: false, avatar: false });
  const { id } = (await call('POST', '/api/orders')).json.order;
  const message = await call('POST', `/api/orders/${id}/messages`, { text: 'hi' });
  assert.equal(message.status, 503);
  assert.match(message.json.error, /Azure OpenAI/);
  assert.equal((await call('POST', '/api/avatar/sessions', {})).status, 503);
});

test('reports a model failure without changing the order', async (t) => {
  const { call } = await start(t, {
    chat: async () => {
      throw new Error('boom');
    },
  });
  const { id } = (await call('POST', '/api/orders')).json.order;
  assert.equal((await call('POST', `/api/orders/${id}/messages`, { text: 'hi' })).status, 502);
  assert.deepEqual((await call('GET', `/api/orders/${id}`)).json.order.items, []);
});

test('the avatar client starts and stops LiveAvatar sessions', async (t) => {
  const requests = [];
  const fetchImpl = async (url, options) => {
    requests.push({ url, headers: options.headers, body: options.body && JSON.parse(options.body) });
    const data = url.endsWith('/token')
      ? { data: { session_token: 'tok', session_id: 'sess-1' } }
      : url.endsWith('/start')
        ? { data: { livekit_url: 'wss://room', livekit_client_token: 'client-tok' } }
        : { stopped: true };
    return { ok: true, json: async () => data };
  };
  const avatar = createLiveAvatarClient({ apiKey: 'key', defaultAvatarId: 'default-avatar', fetchImpl });
  const { call } = await start(t, { avatar });

  const started = await call('POST', '/api/avatar/sessions', {});
  assert.deepEqual(started.json, {
    livekit_url: 'wss://room',
    livekit_client_token: 'client-tok',
    session_id: 'sess-1',
  });
  assert.equal(requests[0].headers['X-API-KEY'], 'key');
  assert.equal(requests[0].body.avatar_id, 'default-avatar');
  assert.equal(requests[1].headers.Authorization, 'Bearer tok');

  assert.equal((await call('POST', '/api/avatar/sessions/stop', {})).status, 400);
  assert.deepEqual((await call('POST', '/api/avatar/sessions/stop', { session_id: 'sess-1' })).json, { stopped: true });
  assert.deepEqual(requests[2].body, { session_id: 'sess-1', reason: 'USER_CLOSED' });
});

test('the avatar client reports a refused session', async (t) => {
  const fetchImpl = async () => ({ ok: false, json: async () => ({ message: 'bad key' }) });
  const { call } = await start(t, { avatar: createLiveAvatarClient({ apiKey: 'bad', fetchImpl }) });
  const started = await call('POST', '/api/avatar/sessions', {});
  assert.equal(started.status, 502);
  assert.match(started.json.error, /Failed to create session token/);
});

test('the Azure client sends the expected request and reads the reply', async () => {
  let sent;
  const chat = createAzureChat({
    endpoint: 'https://example.openai.azure.com/',
    apiKey: 'secret',
    deployment: 'gpt',
    apiVersion: '2024-06-01',
    fetchImpl: async (url, options) => {
      sent = { url, headers: options.headers, body: JSON.parse(options.body) };
      return { ok: true, json: async () => ({ choices: [{ message: { content: 'hello' } }] }) };
    },
  });
  assert.equal(await chat([{ role: 'user', content: 'hi' }]), 'hello');
  assert.equal(
    sent.url,
    'https://example.openai.azure.com/openai/deployments/gpt/chat/completions?api-version=2024-06-01',
  );
  assert.equal(sent.headers['api-key'], 'secret');
  assert.deepEqual(sent.body.messages, [{ role: 'user', content: 'hi' }]);

  const failing = createAzureChat({
    endpoint: 'https://x',
    apiKey: 'k',
    deployment: 'd',
    apiVersion: 'v',
    fetchImpl: async () => ({ ok: false, status: 401, text: async () => 'denied' }),
  });
  await assert.rejects(failing([]), /Azure OpenAI returned 401/);
});
