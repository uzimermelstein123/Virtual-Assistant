'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { llmProviders, LlmError } = require('../src/agent/llm');

// Every model provider must pass the same contract: given its options it
// returns a function from chat messages to the reply text. To check a new
// provider, add a row here.
const cases = [
  {
    provider: 'azure-openai',
    options: {
      endpoint: 'https://example.openai.azure.com/',
      apiKey: 'secret',
      deployment: 'gpt',
      apiVersion: '2024-06-01',
    },
    expect(sent) {
      assert.equal(
        sent.url,
        'https://example.openai.azure.com/openai/deployments/gpt/chat/completions?api-version=2024-06-01',
      );
      assert.equal(sent.headers['api-key'], 'secret');
      assert.equal(sent.body.model, undefined);
    },
  },
  {
    provider: 'openai',
    options: { apiKey: 'sk-secret', baseUrl: 'https://api.openai.com/v1/', model: 'gpt-4o-mini' },
    expect(sent) {
      assert.equal(sent.url, 'https://api.openai.com/v1/chat/completions');
      assert.equal(sent.headers.Authorization, 'Bearer sk-secret');
      assert.equal(sent.body.model, 'gpt-4o-mini');
    },
  },
];

const messages = [
  { role: 'system', content: 'be brief' },
  { role: 'user', content: 'hi' },
];

test('the contract list covers every registered provider', () => {
  assert.deepEqual(cases.map((c) => c.provider).sort(), Object.keys(llmProviders).sort());
});

for (const { provider, options, expect } of cases) {
  test(`${provider}: sends the messages and returns the reply text`, async () => {
    let sent;
    const fetchImpl = async (url, init) => {
      sent = { url, headers: init.headers, body: JSON.parse(init.body) };
      return { ok: true, json: async () => ({ choices: [{ message: { content: 'hello' } }] }) };
    };
    const chat = llmProviders[provider].create({ ...options, fetchImpl });
    assert.equal(await chat(messages), 'hello');
    assert.deepEqual(sent.body.messages, messages);
    expect(sent);
  });

  test(`${provider}: turns failures into LlmError`, async () => {
    const make = (fetchImpl) => llmProviders[provider].create({ ...options, fetchImpl });
    await assert.rejects(
      make(async () => ({ ok: false, status: 401, text: async () => 'denied' }))(messages),
      (err) => err instanceof LlmError && /401/.test(err.message),
    );
    await assert.rejects(
      make(async () => {
        throw new Error('offline');
      })(messages),
      (err) => err instanceof LlmError && /offline/.test(err.message),
    );
    await assert.rejects(make(async () => ({ ok: true, json: async () => ({ choices: [] }) }))(messages), LlmError);
  });
}
