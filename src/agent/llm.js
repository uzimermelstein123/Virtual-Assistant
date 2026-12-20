'use strict';

// The connection to the language model (Azure OpenAI chat completions).
// The interpreter only needs a function from messages to reply text, so a
// different provider can be swapped in here without touching anything else.

class LlmError extends Error {}

function createAzureChat({ endpoint, apiKey, deployment, apiVersion, fetchImpl = fetch, timeoutMs = 30000 }) {
  const url =
    `${String(endpoint).replace(/\/+$/, '')}/openai/deployments/${encodeURIComponent(deployment)}` +
    `/chat/completions?api-version=${encodeURIComponent(apiVersion)}`;

  return async function chat(messages) {
    let response;
    try {
      response = await fetchImpl(url, {
        method: 'POST',
        headers: { 'api-key': apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages, temperature: 0.4 }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      throw new LlmError(`Could not reach Azure OpenAI: ${err.message}`);
    }
    if (!response.ok) {
      throw new LlmError(`Azure OpenAI returned ${response.status}: ${(await response.text()).slice(0, 300)}`);
    }
    const data = await response.json();
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== 'string') throw new LlmError('Azure OpenAI returned no message content');
    return content;
  };
}

module.exports = { createAzureChat, LlmError };
