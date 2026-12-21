'use strict';

// Language model providers. The interpreter only needs `chat`: a function
// from a list of messages ({role, content}) to the reply text. Any provider
// that can do that can be used.
//
// To add one: write a module like openai.js, add it to this table, and add a
// row for it in test/llm.test.js. Select it with LLM_PROVIDER in .env.

const { LlmError } = require('./chat-completions');

const llmProviders = {
  'azure-openai': require('./azure-openai'),
  openai: require('./openai'),
};

module.exports = { llmProviders, LlmError };
