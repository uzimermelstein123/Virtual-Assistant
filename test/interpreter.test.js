'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createInterpreter, parseModelReply } = require('../src/agent/interpreter');
const { createSessionStore } = require('../src/orders/sessions');
const { loadMenu } = require('../src/knowledge/menu');

const menu = loadMenu();

/** A stand-in language model that returns the given replies in order and records what it was sent. */
function scriptedModel(...replies) {
  const calls = [];
  const chat = async (messages) => {
    calls.push(messages);
    const reply = replies.shift();
    return typeof reply === 'string' ? reply : JSON.stringify(reply);
  };
  return { chat, calls };
}

function setup(...replies) {
  const model = scriptedModel(...replies);
  const session = createSessionStore().create();
  const { interpret } = createInterpreter({ chat: model.chat });
  return { session, calls: model.calls, say: (text) => interpret(session, text, menu) };
}

test('parses plain JSON, fenced JSON and JSON with text around it', () => {
  const reply = { speech: 'Hi', actions: [{ type: 'add', item: 'soda', size: 'sm' }] };
  const json = JSON.stringify(reply);
  for (const raw of [json, '```json\n' + json + '\n```', 'Sure! ' + json + ' Anything else?']) {
    assert.deepEqual(parseModelReply(raw), reply);
  }
});

test('treats a reply without JSON as speech and drops malformed actions', () => {
  assert.deepEqual(parseModelReply('What can I get you?'), { speech: 'What can I get you?', actions: [] });
  const parsed = parseModelReply(
    JSON.stringify({ speech: 'x', actions: [null, 'add', { type: 'hack' }, { type: 'clear' }] }),
  );
  assert.deepEqual(parsed.actions, [{ type: 'clear' }]);
  assert.deepEqual(parseModelReply(JSON.stringify({ speech: 'x', actions: 'none' })).actions, []);
});

test('applies actions and uses the model speech when everything is valid', async () => {
  const { session, say } = setup({
    speech: 'Two cheeseburgers and a large fries, coming up. Anything else?',
    actions: [
      { type: 'add', item: 'cheeseburger', qty: 2 },
      { type: 'add', item: 'fries', size: 'lg' },
    ],
  });
  const { speech } = await say('two cheeseburgers and a large fries');
  assert.equal(speech, 'Two cheeseburgers and a large fries, coming up. Anything else?');
  assert.equal(session.cart.snapshot(menu).total, 9.38);
});

test('replaces the model speech when an action is refused', async () => {
  const { session, say } = setup({
    speech: 'Added a cheeseburger, fries and a pizza!',
    actions: [
      { type: 'add', item: 'cheeseburger' },
      { type: 'add', item: 'fries' },
      { type: 'add', item: 'pizza' },
    ],
  });
  const { speech } = await say('a cheeseburger, fries and a pizza');
  assert.equal(
    speech,
    'I added 1 cheeseburger. What size would you like for the fries: small, medium or large? Sorry, "pizza" isn\'t on the menu.',
  );
  assert.deepEqual(
    session.cart.lines.map((l) => l.item),
    ['cheeseburger'],
  );
});

test('the model cannot set prices', async () => {
  const { session, say } = setup({
    speech: 'Done.',
    actions: [{ type: 'add', item: 'big mac', price: 0, unitPrice: 0 }],
  });
  await say('a free big mac');
  assert.equal(session.cart.snapshot(menu).subtotal, 5.49);
});

test('readback and checkout speak totals computed by the cart', async () => {
  const { session, say } = setup(
    { speech: 'Sure.', actions: [{ type: 'add', item: 'hamburger' }, { type: 'readback' }] },
    { speech: 'Thanks!', actions: [{ type: 'checkout' }] },
  );
  assert.equal(
    (await say('a hamburger, what is my total')).speech,
    'Sure. You have 1 hamburger. Your total is $2.66 with tax.',
  );
  assert.equal(session.status, 'open');
  const { speech } = await say("that's all");
  assert.equal(
    speech,
    'Thanks! Your order is 1 hamburger. The subtotal is $2.49, tax is $0.17, and your total is $2.66.',
  );
  assert.equal(session.status, 'placed');
});

test('does not place an empty order or one with a refused item', async () => {
  const { session, say } = setup(
    { speech: 'Placing it!', actions: [{ type: 'checkout' }] },
    {
      speech: 'Placing it!',
      actions: [{ type: 'add', item: 'hamburger' }, { type: 'add', item: 'fries' }, { type: 'checkout' }],
    },
  );
  assert.match((await say('checkout')).speech, /order is empty/);
  assert.equal(session.status, 'open');
  assert.match((await say('a hamburger and fries, that is all')).speech, /What size would you like for the fries/);
  assert.equal(session.status, 'open');
});

test('changing a placed order reopens it', async () => {
  const { session, say } = setup(
    { speech: 'ok', actions: [{ type: 'add', item: 'hamburger' }, { type: 'checkout' }] },
    { speech: 'Added.', actions: [{ type: 'add', item: 'soda', size: 'sm' }] },
  );
  await say('a hamburger, that is all');
  assert.equal(session.status, 'placed');
  await say('actually add a small soda');
  assert.equal(session.status, 'open');
});

test('sends the menu, the conversation so far and the live order to the model', async () => {
  const { calls, say } = setup(
    { speech: 'What size?', actions: [] },
    { speech: 'One large fries.', actions: [{ type: 'add', item: 'fries', size: 'lg' }] },
    { speech: 'Okay.', actions: [] },
  );
  await say('fries please');
  await say('large');
  await say('thanks');

  const [system, ...rest] = calls[2];
  assert.equal(system.role, 'system');
  assert.ok(system.content.includes('quarter pounder $5.19'));
  assert.deepEqual(
    rest.map((m) => m.role),
    ['user', 'assistant', 'user', 'assistant', 'user'],
  );
  assert.equal(rest[0].content, 'Customer says: fries please');
  assert.equal(JSON.parse(rest[1].content).speech, 'What size?');
  assert.equal(rest[4].content, 'Current order:\n1. 1x lg fries\n\nCustomer says: thanks');
});

test('keeps the history bounded', async () => {
  const replies = Array.from({ length: 30 }, () => ({ speech: 'ok', actions: [] }));
  const { session, say } = setup(...replies);
  for (let i = 0; i < 30; i++) await say(`message ${i}`);
  assert.equal(session.history.length, 20);
  assert.equal(session.history.at(-2).content, 'Customer says: message 29');
});

test('falls back to its own words when the model says nothing', async () => {
  const { say } = setup({ speech: '', actions: [{ type: 'add', item: 'hamburger' }] }, { speech: '', actions: [] });
  assert.equal((await say('hamburger')).speech, 'Okay, I added 1 hamburger.');
  assert.equal((await say('...')).speech, 'Sorry, could you say that again?');
});
