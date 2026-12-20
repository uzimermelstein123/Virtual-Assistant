'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { buildParts } = require('../src/parts');
const { loadConfig } = require('../src/config');

const ordersDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'orders-'));

test('builds only the knowledge base when nothing else is configured', () => {
  const parts = buildParts(loadConfig({}), { ordersDir: ordersDir() });
  assert.ok(parts.menuSource.current().findItem('hamburger'));
  assert.equal(parts.interpreter, null);
  assert.equal(parts.avatar, null);
  assert.deepEqual(parts.summary, { knowledge: 'knowledge/menu.json', agent: null, avatar: null });
});

test('builds the chosen model and avatar providers', () => {
  const config = loadConfig({ OPENAI_API_KEY: 'sk-test', LIVE_AVATAR_API_KEY: 'key' });
  const parts = buildParts(config, { ordersDir: ordersDir() });
  assert.equal(typeof parts.interpreter.interpret, 'function');
  assert.equal(typeof parts.avatar.startSession, 'function');
  assert.equal(parts.avatar.name, 'liveavatar');
  assert.deepEqual(parts.summary, { knowledge: 'knowledge/menu.json', agent: 'openai', avatar: 'liveavatar' });
});

test('swapping the menu file swaps the whole knowledge base', async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'menu-')), 'tacos.json');
  fs.writeFileSync(
    file,
    JSON.stringify({
      restaurant: 'Taco Stand',
      taxRate: 0.1,
      sizes: [{ id: 'reg', name: 'regular' }],
      categories: [{ id: 'tacos', name: 'Tacos', items: [{ name: 'fish taco', price: 4 }] }],
      modifiers: ['no cilantro'],
    }),
  );
  const parts = buildParts(loadConfig({ MENU_FILE: file }), { ordersDir: ordersDir() });
  const menu = parts.menuSource.current();
  assert.equal(menu.restaurant, 'Taco Stand');
  assert.equal(menu.findItem('hamburger'), null);

  // The agent needs no changes to work with a different menu.
  const { createInterpreter } = require('../src/agent/interpreter');
  let prompt;
  const { interpret } = createInterpreter({
    chat: async (messages) => {
      prompt = messages[0].content;
      return JSON.stringify({
        speech: 'ok',
        actions: [{ type: 'add', item: 'fish taco', qty: 2, mods: ['no cilantro'] }, { type: 'readback' }],
      });
    },
  });
  const session = parts.sessions.create();
  const { speech } = await interpret(session, 'two fish tacos no cilantro', menu);
  assert.match(prompt, /You are Taco Stand/);
  assert.match(prompt, /fish taco \$4\.00/);
  assert.equal(speech, 'ok You have 2 fish tacos with no cilantro. Your total is $8.80 with tax.');
});
