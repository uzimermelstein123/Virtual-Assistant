'use strict';

// OpenAI, or any service with an OpenAI-compatible API (set OPENAI_BASE_URL).

const { createChatCompletions } = require('./chat-completions');
const { missingFrom } = require('../../providers');

module.exports = {
  name: 'openai',
  label: 'OpenAI',

  settings(env) {
    return {
      options: {
        apiKey: env.OPENAI_API_KEY,
        baseUrl: env.OPENAI_BASE_URL || 'https://api.openai.com/v1',
        model: env.OPENAI_MODEL || 'gpt-4o-mini',
      },
      missing: missingFrom(env, ['OPENAI_API_KEY']),
    };
  },

  create({ apiKey, baseUrl, model, fetchImpl, timeoutMs }) {
    return createChatCompletions({
      label: 'OpenAI',
      url: `${String(baseUrl).replace(/\/+$/, '')}/chat/completions`,
      headers: { Authorization: `Bearer ${apiKey}` },
      model,
      fetchImpl,
      timeoutMs,
    });
  },
};
