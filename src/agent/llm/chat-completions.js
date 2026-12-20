'use strict';

// The "chat completions" request shared by OpenAI-style APIs. Providers that
// speak it differ only in URL, headers and whether the model goes in the body.

class LlmError extends Error {}

function createChatCompletions({ label, url, headers, model, fetchImpl = fetch, timeoutMs = 30000 }) {
  return async function chat(messages) {
    let response;
    try {
      response = await fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ ...(model ? { model } : {}), messages, temperature: 0.4 }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      throw new LlmError(`Could not reach ${label}: ${err.message}`);
    }
    if (!response.ok) {
      throw new LlmError(`${label} returned ${response.status}: ${(await response.text()).slice(0, 300)}`);
    }
    const data = await response.json();
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== 'string') throw new LlmError(`${label} returned no message content`);
    return content;
  };
}

module.exports = { createChatCompletions, LlmError };
