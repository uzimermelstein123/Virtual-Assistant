'use strict';

// Composition root: the one place where the parts are built and connected.
// Everything else receives its collaborators and never constructs them, which
// is what makes each part replaceable.

const path = require('path');
const { PROJECT_ROOT } = require('./config');
const { createMenuSource } = require('./knowledge/menu');
const { createInterpreter } = require('./agent/interpreter');
const { llmProviders } = require('./agent/llm');
const { avatarProviders } = require('./avatar');
const { createSessionStore } = require('./orders/sessions');
const { createReceiptStore } = require('./orders/receipts');

function buildParts(config, { ordersDir = path.join(PROJECT_ROOT, 'orders') } = {}) {
  // Knowledge base
  const menuSource = createMenuSource(config.menuFile);

  // Agent interpreter, given whichever language model was chosen
  const interpreter = config.llm
    ? createInterpreter({ chat: llmProviders[config.llm.provider].create(config.llm.options) })
    : null;

  // Avatar
  const avatar = config.avatar ? avatarProviders[config.avatar.provider].create(config.avatar.options) : null;

  return {
    menuSource,
    interpreter,
    avatar,
    sessions: createSessionStore(),
    receipts: createReceiptStore(ordersDir),
    /** What was chosen for each part, for the startup message. */
    summary: {
      knowledge: describeFile(config.menuFile),
      agent: config.llm?.provider ?? null,
      avatar: config.avatar?.provider ?? null,
    },
  };
}

/** A path relative to the project when the file is inside it, otherwise the full path. */
function describeFile(file) {
  const relative = path.relative(PROJECT_ROOT, file);
  return relative.startsWith('..') ? file : relative.split(path.sep).join('/');
}

module.exports = { buildParts };
