'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { loadConfig } = require('../src/config');

const AZURE = {
  AZURE_OPENAI_ENDPOINT: 'https://x.openai.azure.com',
  AZURE_OPENAI_KEY: 'k',
  AZURE_OPENAI_DEPLOYMENT: 'd',
  AZURE_OPENAI_API_VERSION: 'v',
};

test('with nothing set, every optional part is off and nothing is wrong', () => {
  const config = loadConfig({});
  assert.equal(config.port, 3000);
  assert.equal(config.llm, null);
  assert.equal(config.avatar, null);
  assert.deepEqual(config.problems, []);
  assert.equal(path.basename(config.menuFile), 'menu.json');
});

test('picks the model provider whose settings are present', () => {
  assert.equal(loadConfig(AZURE).llm.provider, 'azure-openai');
  const openai = loadConfig({ OPENAI_API_KEY: 'sk-test' });
  assert.equal(openai.llm.provider, 'openai');
  assert.equal(openai.llm.options.apiKey, 'sk-test');
  assert.equal(openai.llm.options.model, 'gpt-4o-mini');
  assert.equal(openai.llm.options.baseUrl, 'https://api.openai.com/v1');
});

test('LLM_PROVIDER chooses between providers that are both set up', () => {
  const env = { ...AZURE, OPENAI_API_KEY: 'sk-test', OPENAI_MODEL: 'my-model' };
  assert.equal(loadConfig(env).llm.provider, 'azure-openai');
  const chosen = loadConfig({ ...env, LLM_PROVIDER: 'openai' });
  assert.equal(chosen.llm.provider, 'openai');
  assert.equal(chosen.llm.options.model, 'my-model');
});

test('reports a chosen provider with missing settings instead of silently switching', () => {
  const config = loadConfig({ LLM_PROVIDER: 'azure-openai', AZURE_OPENAI_KEY: 'k', OPENAI_API_KEY: 'sk-test' });
  assert.equal(config.llm, null);
  assert.equal(config.problems.length, 1);
  assert.match(config.problems[0], /azure-openai/);
  assert.match(config.problems[0], /AZURE_OPENAI_ENDPOINT/);
  assert.doesNotMatch(config.problems[0], /AZURE_OPENAI_KEY/);
});

test('reports an unknown provider and lists the valid ones', () => {
  const config = loadConfig({ LLM_PROVIDER: 'gemini', AVATAR_PROVIDER: 'hologram' });
  assert.equal(config.llm, null);
  assert.equal(config.avatar, null);
  assert.match(config.problems[0], /LLM_PROVIDER.*gemini.*azure-openai, openai/);
  assert.match(config.problems[1], /AVATAR_PROVIDER.*hologram.*liveavatar/);
});

test('the avatar is on when its key is set and can be switched off', () => {
  const on = loadConfig({ LIVE_AVATAR_API_KEY: 'key' });
  assert.equal(on.avatar.provider, 'liveavatar');
  assert.equal(on.avatar.options.apiKey, 'key');
  assert.ok(on.avatar.options.defaultAvatarId);
  assert.equal(
    loadConfig({ LIVE_AVATAR_API_KEY: 'key', LIVE_AVATAR_AVATAR_ID: 'abc' }).avatar.options.defaultAvatarId,
    'abc',
  );
  assert.equal(loadConfig({ LIVE_AVATAR_API_KEY: 'key', AVATAR_PROVIDER: 'none' }).avatar, null);
});

test('the menu file and port can be changed', () => {
  const config = loadConfig({ MENU_FILE: 'knowledge/other.json', PORT: '8080' });
  assert.equal(config.port, 8080);
  assert.ok(path.isAbsolute(config.menuFile));
  assert.ok(config.menuFile.endsWith(path.join('knowledge', 'other.json')));
});
