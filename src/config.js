'use strict';

// Settings read from the environment (see .env.example). Keys are never
// written in code.

const DEFAULT_AVATAR_ID = '513fd1b7-7ef9-466d-9af2-344e51eeb833';

function loadConfig(env = process.env) {
  const llm = {
    endpoint: env.AZURE_OPENAI_ENDPOINT,
    apiKey: env.AZURE_OPENAI_KEY,
    deployment: env.AZURE_OPENAI_DEPLOYMENT,
    apiVersion: env.AZURE_OPENAI_API_VERSION,
  };
  const avatar = {
    apiKey: env.LIVE_AVATAR_API_KEY,
    defaultAvatarId: env.LIVE_AVATAR_AVATAR_ID || DEFAULT_AVATAR_ID,
  };
  return {
    port: Number(env.PORT) || 3000,
    llm: Object.values(llm).every(Boolean) ? llm : null,
    avatar: avatar.apiKey ? avatar : null,
  };
}

module.exports = { loadConfig };
