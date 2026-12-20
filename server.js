'use strict';

// Entry point: reads the settings, builds the three parts and starts the server.

require('dotenv').config();
const path = require('path');

const { loadConfig } = require('./src/config');
const { createApp } = require('./src/app');
const { createMenuSource } = require('./src/knowledge/menu');
const { createInterpreter } = require('./src/agent/interpreter');
const { createAzureChat } = require('./src/agent/llm');
const { createLiveAvatarClient } = require('./src/avatar/liveavatar');
const { createSessionStore } = require('./src/orders/sessions');
const { createReceiptStore } = require('./src/orders/receipts');

const config = loadConfig();

const app = createApp({
  menuSource: createMenuSource(),
  interpreter: config.llm ? createInterpreter({ chat: createAzureChat(config.llm) }) : null,
  avatar: config.avatar ? createLiveAvatarClient(config.avatar) : null,
  sessions: createSessionStore(),
  receipts: createReceiptStore(path.join(__dirname, 'orders')),
});

app.listen(config.port, () => {
  console.log(`OrderBuddy running on http://localhost:${config.port}`);
  if (!config.llm)
    console.warn(
      'Azure OpenAI is not configured: ordering is disabled until the AZURE_OPENAI_* values are set in .env.',
    );
  if (!config.avatar)
    console.warn(
      'LiveAvatar is not configured: replies use the browser voice until LIVE_AVATAR_API_KEY is set in .env.',
    );
});
