'use strict';

// Receipts: the text shown in the "Your Order" panel, also saved to
// orders/order_<id>.txt so there is a record of every order.

const fs = require('fs');
const path = require('path');
const { isValidOrderId } = require('./sessions');

const RULE = '─'.repeat(40);
const money = (amount) => `$${amount.toFixed(2)}`;

function formatReceipt({ id, status, items, subtotal, tax, total }, taxRate, now = new Date()) {
  const date = now.toLocaleString('en-US', { timeZone: 'America/New_York' });
  const lines = items.length
    ? items.map((item) => {
        const label = [`${item.qty}x`, item.size || '', item.item, item.mods.length ? `(${item.mods.join(', ')})` : '']
          .filter(Boolean)
          .join(' ');
        return `  ${`${label} `.padEnd(30, '.')} ${money(item.lineTotal)}`;
      })
    : ['  (no items yet)'];

  return [
    `ORDER #${id}${status === 'placed' ? '  (PLACED)' : ''}`,
    `Date: ${date}`,
    '',
    'ITEMS',
    RULE,
    ...lines,
    '',
    RULE,
    `  Subtotal: ${money(subtotal)}`,
    `  Tax (${+(taxRate * 100).toFixed(2)}%): ${money(tax)}`,
    `  TOTAL:    ${money(total)}`,
    RULE,
  ].join('\n');
}

function createReceiptStore(dir) {
  fs.mkdirSync(dir, { recursive: true });
  return {
    /** Save a receipt. The id is checked so it can never name a file outside the folder. */
    save(id, text) {
      if (!isValidOrderId(id)) throw new Error('Invalid order id');
      fs.writeFileSync(path.join(dir, `order_${id}.txt`), text, 'utf8');
    },
  };
}

module.exports = { formatReceipt, createReceiptStore };
