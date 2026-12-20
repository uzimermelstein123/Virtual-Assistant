'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { loadMenu, createMenu, createMenuSource } = require('../src/knowledge/menu');

const menu = loadMenu();

test('finds items by name, alias, case and plural', () => {
  assert.equal(menu.findItem('Cheeseburger').name, 'cheeseburger');
  assert.equal(menu.findItem('  big   MAC ').name, 'big mac');
  assert.equal(menu.findItem('cheeseburgers').name, 'cheeseburger');
  assert.equal(menu.findItem('fry').name, 'fries');
  assert.equal(menu.findItem('pizza'), null);
  assert.equal(menu.findItem(''), null);
});

test('prices come from the menu file', () => {
  assert.equal(menu.priceCents('cheeseburger'), 299);
  assert.equal(menu.priceCents('fries', 'large'), 279);
  assert.equal(menu.priceCents('fries', 'md'), 249);
  assert.equal(menu.priceCents('fries'), null, 'a sized item has no price without a size');
  assert.equal(menu.priceCents('fries', 'huge'), null);
  assert.equal(menu.priceCents('pizza'), null);
});

test('normalizes sizes and modifiers', () => {
  assert.equal(menu.normalizeSize('Large'), 'lg');
  assert.equal(menu.normalizeSize('sm'), 'sm');
  assert.equal(menu.normalizeSize('giant'), null);
  assert.equal(menu.normalizeModifier('No Onions'), 'no onions');
  assert.equal(menu.normalizeModifier('no lettuce'), null);
});

test('the board and the prompt list every item', () => {
  const board = menu.toBoardText();
  const prompt = menu.toPromptText();
  for (const item of menu.items) {
    assert.ok(board.includes(item.displayName), `board is missing ${item.name}`);
    assert.ok(prompt.includes(item.name), `prompt is missing ${item.name}`);
  }
  assert.ok(board.includes('Tax: 7%'));
});

test('rejects malformed menu data', () => {
  const base = { taxRate: 0.07, sizes: [{ id: 'sm', name: 'small' }] };
  assert.throws(() => createMenu({ ...base, categories: [{ id: 'x', name: 'X', items: [{ name: 'a' }] }] }), /price/);
  assert.throws(
    () => createMenu({ ...base, categories: [{ id: 'x', name: 'X', items: [{ name: 'a', prices: { xl: 1 } }] }] }),
    /unknown size/,
  );
  assert.throws(() => createMenu({ taxRate: 7, sizes: [], categories: [] }), /taxRate/);
});

test('a menu source picks up edits and survives a broken edit', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'menu-')), 'menu.json');
  const data = {
    taxRate: 0.1,
    sizes: [{ id: 'sm', name: 'small' }],
    categories: [{ id: 'c', name: 'C', items: [{ name: 'taco', price: 1 }] }],
  };
  const write = (content, time) => {
    fs.writeFileSync(file, content);
    fs.utimesSync(file, time, time);
  };
  write(JSON.stringify(data), 1000);
  const errors = [];
  const source = createMenuSource(file, { onError: (message) => errors.push(message) });
  assert.equal(source.current().priceCents('taco'), 100);

  data.categories[0].items[0].price = 2.5;
  write(JSON.stringify(data), 2000);
  assert.equal(source.current().priceCents('taco'), 250);

  write('{ not json', 3000);
  assert.equal(source.current().priceCents('taco'), 250, 'keeps the last good menu');
  assert.equal(errors.length, 1);
});
