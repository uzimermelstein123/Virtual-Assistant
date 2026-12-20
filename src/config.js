'use strict';

// Settings read from the environment (see .env.example). This is the only
// place that decides which provider each part uses. Keys are never written
// in code.

const path = require('path');
const { selectProvider } = require('./providers');
const { llmProviders } = require('./agent/llm');
const { avatarProviders } = require('./avatar');

const PROJECT_ROOT = path.join(__dirname, '..');

/**
 * @returns {{
 *   port: number,
 *   menuFile: string,
 *   llm: {provider: string, options: object}|null,
 *   avatar: {provider: string, options: object}|null,
 *   problems: string[]
 * }}
 */
function loadConfig(env = process.env) {
  const llm = selectProvider({ envVar: 'LLM_PROVIDER', providers: llmProviders, env });
  const avatar = selectProvider({ envVar: 'AVATAR_PROVIDER', providers: avatarProviders, env, off: ['none'] });
  return {
    port: Number(env.PORT) || 3000,
    menuFile: path.resolve(PROJECT_ROOT, env.MENU_FILE || path.join('knowledge', 'menu.json')),
    llm: llm.choice,
    avatar: avatar.choice,
    problems: [llm.problem, avatar.problem].filter(Boolean),
  };
}

module.exports = { loadConfig, PROJECT_ROOT };
