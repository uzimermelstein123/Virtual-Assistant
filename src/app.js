'use strict';

// The web server: thin wiring between the three parts.
//   knowledge base   -> menu          (src/knowledge)
//   agent interpreter -> interpreter  (src/agent)
//   avatar           -> avatar        (src/avatar)
// Each part is passed in, so any of them can be replaced or left out.

const express = require('express');
const path = require('path');
const { formatReceipt } = require('./orders/receipts');

const MAX_MESSAGE_LENGTH = 500;

/**
 * @param {object} deps
 * @param {{current: () => object}} deps.menuSource   knowledge base
 * @param {{interpret: Function}|null} deps.interpreter  agent, or null when no model is configured
 * @param {{name: string, startSession: Function, stopSession: Function}|null} deps.avatar  or null for browser voice
 * @param {{create: Function, get: Function}} deps.sessions
 * @param {{save: Function}|null} deps.receipts
 */
function createApp({ menuSource, interpreter, avatar, sessions, receipts, log = console }) {
  const app = express();
  app.use(express.json({ limit: '20kb' }));
  app.use(express.static(path.join(__dirname, '..', 'public')));

  /** The order as the browser sees it, saved as a receipt at the same time. */
  function describeOrder(session) {
    const menu = menuSource.current();
    const order = { id: session.id, status: session.status, ...session.cart.snapshot(menu) };
    order.text = formatReceipt(order, menu.taxRate);
    try {
      receipts?.save(session.id, order.text);
    } catch (err) {
      log.error(`Could not save receipt for order ${session.id}: ${err.message}`);
    }
    return order;
  }

  function findSession(req, res) {
    const session = sessions.get(req.params.id);
    if (!session) res.status(404).json({ error: 'Order not found' });
    return session;
  }

  // What the page needs to know about how the server is set up.
  app.get('/api/config', (_req, res) => {
    res.json({ agent: Boolean(interpreter), avatar: avatar ? avatar.name : 'browser-voice' });
  });

  // ── Knowledge base ──
  app.get('/api/menu', (_req, res) => {
    const menu = menuSource.current();
    res.json({ text: menu.toBoardText(), categories: menu.categories, taxRate: menu.taxRate });
  });

  // ── Orders ──
  app.post('/api/orders', (_req, res) => {
    res.status(201).json({ order: describeOrder(sessions.create()) });
  });

  app.get('/api/orders/:id', (req, res) => {
    const session = findSession(req, res);
    if (session) res.json({ order: describeOrder(session) });
  });

  app.post('/api/orders/:id/clear', (req, res) => {
    const session = findSession(req, res);
    if (!session) return;
    session.cart.apply({ type: 'clear' }, menuSource.current());
    session.history.length = 0;
    session.status = 'open';
    res.json({ order: describeOrder(session) });
  });

  // ── Agent interpreter ──
  app.post('/api/orders/:id/messages', async (req, res) => {
    const session = findSession(req, res);
    if (!session) return;
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (!text) return res.status(400).json({ error: 'Message text is required' });
    if (text.length > MAX_MESSAGE_LENGTH) return res.status(400).json({ error: 'Message is too long' });
    if (!interpreter) {
      return res.status(503).json({ error: 'The ordering assistant is not configured. Set a language model in .env.' });
    }
    try {
      const { speech } = await interpreter.interpret(session, text, menuSource.current());
      res.json({ speech, order: describeOrder(session) });
    } catch (err) {
      log.error(`Interpreter error: ${err.message}`);
      res.status(502).json({ error: 'The ordering assistant could not answer. Please try again.' });
    }
  });

  // ── Avatar ──
  app.post('/api/avatar/sessions', async (req, res) => {
    if (!avatar) return res.status(503).json({ error: 'No avatar is configured.' });
    try {
      res.json(await avatar.startSession(req.body?.avatar_id));
    } catch (err) {
      log.error(`Avatar start error: ${err.message}`, err.detail ?? '');
      res.status(502).json({ error: err.message });
    }
  });

  app.post('/api/avatar/sessions/stop', async (req, res) => {
    if (!avatar) return res.status(503).json({ error: 'No avatar is configured.' });
    const sessionId = req.body?.session_id;
    if (!sessionId) return res.status(400).json({ error: 'session_id required' });
    try {
      res.json((await avatar.stopSession(sessionId)) ?? {});
    } catch (err) {
      log.error(`Avatar stop error: ${err.message}`);
      res.status(502).json({ error: err.message });
    }
  });

  return app;
}

module.exports = { createApp };
