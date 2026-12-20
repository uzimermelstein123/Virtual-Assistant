'use strict';

const { createChatCompletions } = require('./chat-completions');
const { missingFrom } = require('../../providers');

const REQUIRED = ['AZURE_OPENAI_ENDPOINT', 'AZURE_OPENAI_KEY', 'AZURE_OPENAI_DEPLOYMENT', 'AZURE_OPENAI_API_VERSION'];

module.exports = {
  name: 'azure-openai',
  label: 'Azure OpenAI',

  settings(env) {
    return {
      options: {
        endpoint: env.AZURE_OPENAI_ENDPOINT,
        apiKey: env.AZURE_OPENAI_KEY,
        deployment: env.AZURE_OPENAI_DEPLOYMENT,
        apiVersion: env.AZURE_OPENAI_API_VERSION,
      },
      missing: missingFrom(env, REQUIRED),
    };
  },

  create({ endpoint, apiKey, deployment, apiVersion, fetchImpl, timeoutMs }) {
    const url =
      `${String(endpoint).replace(/\/+$/, '')}/openai/deployments/${encodeURIComponent(deployment)}` +
      `/chat/completions?api-version=${encodeURIComponent(apiVersion)}`;
    return createChatCompletions({ label: 'Azure OpenAI', url, headers: { 'api-key': apiKey }, fetchImpl, timeoutMs });
  },
};
