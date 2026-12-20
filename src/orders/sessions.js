'use strict';

// One session per order: the cart, the conversation so far and whether the
// order has been placed. Sessions live in memory, so they are lost when the
// server restarts; the receipt files in orders/ are what persists.

const crypto = require('crypto');
const { Cart } = require('../agent/cart');

const ORDER_ID_PATTERN = /^[a-f0-9]{8}$/;

function isValidOrderId(id) {
  return typeof id === 'string' && ORDER_ID_PATTERN.test(id);
}

function createSessionStore({ maxSessions = 500 } = {}) {
  const sessions = new Map();

  function create() {
    let id;
    do id = crypto.randomUUID().slice(0, 8);
    while (sessions.has(id));
    const session = { id, cart: new Cart(), history: [], status: 'open' };
    sessions.set(id, session);
    // Drop the oldest sessions so a long-running server does not grow forever.
    while (sessions.size > maxSessions) sessions.delete(sessions.keys().next().value);
    return session;
  }

  function get(id) {
    return isValidOrderId(id) ? sessions.get(id) || null : null;
  }

  return { create, get };
}

module.exports = { createSessionStore, isValidOrderId };
