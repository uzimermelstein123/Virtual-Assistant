'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { Cart } = require('../src/agent/cart');
const { loadMenu } = require('../src/knowledge/menu');

const menu = loadMenu();

function cartWith(...actions) {
  const cart = new Cart();
  for (const action of actions) cart.apply(action, menu);
  return cart;
}

test('adds items with menu prices and computes totals', () => {
  const cart = cartWith({ type: 'add', item: 'Cheeseburger', qty: 2 }, { type: 'add', item: 'fries', size: 'large' });
  const order = cart.snapshot(menu);
  assert.deepEqual(
    order.items.map((i) => [i.qty, i.size, i.item, i.unitPrice, i.lineTotal]),
    [
      [2, null, 'cheeseburger', 2.99, 5.98],
      [1, 'lg', 'fries', 2.79, 2.79],
    ],
  );
  assert.equal(order.subtotal, 8.77);
  assert.equal(order.tax, 0.61);
  assert.equal(order.total, 9.38);
});

test('ignores any price the caller supplies', () => {
  const cart = cartWith({ type: 'add', item: 'big mac', price: 0.01, unitPrice: 0.01 });
  assert.equal(cart.snapshot(menu).total, 5.87);
});

test('merges identical lines and keeps different ones apart', () => {
  const cart = cartWith(
    { type: 'add', item: 'hamburger' },
    { type: 'add', item: 'hamburger', qty: 2 },
    { type: 'add', item: 'hamburger', mods: ['no onions'] },
  );
  assert.deepEqual(
    cart.lines.map((l) => [l.qty, l.mods]),
    [
      [3, []],
      [1, ['no onions']],
    ],
  );
});

test('refuses unknown items, missing sizes and bad quantities', () => {
  const cart = new Cart();
  assert.match(cart.apply({ type: 'add', item: 'pizza' }, menu).problems[0], /isn't on the menu/);
  assert.match(cart.apply({ type: 'add', item: 'fries' }, menu).problems[0], /What size.*small, medium or large/);
  assert.match(cart.apply({ type: 'add', item: 'soda', size: 'giant' }, menu).problems[0], /What size/);
  assert.equal(cart.apply({ type: 'add', item: 'hamburger', qty: -2 }, menu).applied, false);
  assert.equal(cart.apply({ type: 'add', item: 'hamburger', qty: 1.5 }, menu).applied, false);
  assert.equal(cart.apply({ type: 'add', item: 'hamburger', qty: 1000 }, menu).applied, false);
  assert.equal(cart.isEmpty, true);
});

test('adds the item but reports a modifier that is not offered', () => {
  const cart = new Cart();
  const result = cart.apply({ type: 'add', item: 'cheeseburger', mods: ['No Onions', 'no lettuce'] }, menu);
  assert.equal(result.applied, true);
  assert.deepEqual(cart.lines[0].mods, ['no onions']);
  assert.match(result.problems[0], /can't do "no lettuce"/);
});

test('updates quantity, size, item and modifiers by line number', () => {
  const cart = cartWith(
    { type: 'add', item: 'cheeseburger', mods: ['no onions'] },
    { type: 'add', item: 'fries', size: 'sm' },
  );
  cart.apply({ type: 'update', line: 2, size: 'large', qty: 3 }, menu);
  assert.deepEqual([cart.lines[1].size, cart.lines[1].qty, cart.lines[1].unitCents], ['lg', 3, 279]);

  cart.apply({ type: 'update', line: 1, addMods: ['extra pickles'], removeMods: ['no onions'] }, menu);
  assert.deepEqual(cart.lines[0].mods, ['extra pickles']);

  cart.apply({ type: 'update', line: 1, item: 'big mac' }, menu);
  assert.deepEqual([cart.lines[0].item, cart.lines[0].unitCents], ['big mac', 549]);
});

test('a refused update leaves the line unchanged', () => {
  const cart = cartWith({ type: 'add', item: 'cheeseburger', qty: 2 });
  const before = JSON.stringify(cart.lines);
  assert.equal(cart.apply({ type: 'update', line: 1, item: 'fries', qty: 5 }, menu).applied, false);
  assert.equal(cart.apply({ type: 'update', line: 1, item: 'pizza' }, menu).applied, false);
  assert.equal(cart.apply({ type: 'update', line: 7, qty: 1 }, menu).applied, false);
  assert.equal(JSON.stringify(cart.lines), before);
});

test('removes lines, treats quantity zero as removal, and clears', () => {
  const cart = cartWith(
    { type: 'add', item: 'hamburger' },
    { type: 'add', item: 'big mac' },
    { type: 'add', item: 'soda', size: 'md' },
  );
  cart.apply({ type: 'remove', line: 2 }, menu);
  assert.deepEqual(
    cart.lines.map((l) => l.item),
    ['hamburger', 'soda'],
  );
  cart.apply({ type: 'update', line: 1, qty: 0 }, menu);
  assert.deepEqual(
    cart.lines.map((l) => l.item),
    ['soda'],
  );
  assert.equal(cart.apply({ type: 'remove', line: 5 }, menu).applied, false);
  cart.apply({ type: 'clear' }, menu);
  assert.equal(cart.isEmpty, true);
});

test('describes the order for speech and for the model', () => {
  const cart = cartWith(
    { type: 'add', item: 'cheeseburger', qty: 2, mods: ['no onions'] },
    { type: 'add', item: 'fries', size: 'lg' },
  );
  assert.equal(cart.toPromptText(), '1. 2x cheeseburger (no onions)\n2. 1x lg fries');
  assert.equal(
    cart.readback(menu),
    'You have 2 cheeseburgers with no onions and 1 large fries. Your total is $9.38 with tax.',
  );
  assert.match(cart.checkoutSpeech(menu), /subtotal is \$8\.77, tax is \$0\.61, and your total is \$9\.38/);
  assert.equal(new Cart().readback(menu), 'Your order is empty so far.');
});
