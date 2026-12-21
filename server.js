'use strict';

// Entry point: read the settings, build the parts, start the server.

require('dotenv').config();

const { loadConfig } = require('./src/config');
const { buildParts } = require('./src/parts');
const { createApp } = require('./src/app');

const config = loadConfig();
const parts = buildParts(config);

createApp(parts).listen(config.port, () => {
  const { knowledge, agent, avatar } = parts.summary;
  console.log(`OrderBuddy running on http://localhost:${config.port}`);
  console.log(`  Knowledge base: ${knowledge}`);
  console.log(`  Agent model:    ${agent ?? 'not configured (ordering is disabled until a model is set in .env)'}`);
  console.log(`  Avatar:         ${avatar ?? 'browser voice'}`);
  for (const problem of config.problems) console.warn(`  Problem: ${problem}`);
});
