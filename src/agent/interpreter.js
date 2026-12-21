'use strict';

// Agent interpreter: turns what the customer said into changes to the order
// and a spoken reply. It asks the language model for structured actions,
// applies them through the cart (which validates against the knowledge base),
// and builds the final speech. It knows nothing about HTTP or the avatar.

const { buildSystemPrompt, buildUserMessage } = require('./prompt');

const MAX_HISTORY_MESSAGES = 20;
const ACTION_TYPES = new Set(['add', 'update', 'remove', 'clear', 'readback', 'checkout']);

/**
 * Read the model's reply. Models sometimes wrap JSON in code fences or add a
 * sentence around it, so this accepts those. A reply with no JSON at all is
 * treated as plain speech with no actions.
 */
function parseModelReply(raw) {
  const text = String(raw ?? '').trim();
  const candidates = [text, text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')];
  const first = text.indexOf('{');
  const last = text.lastIndexOf('}');
  if (first !== -1 && last > first) candidates.push(text.slice(first, last + 1));

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const actions = Array.isArray(parsed.actions) ? parsed.actions : [];
        return {
          speech: typeof parsed.speech === 'string' ? parsed.speech.trim() : '',
          actions: actions.filter((a) => a && typeof a === 'object' && ACTION_TYPES.has(a.type)),
        };
      }
    } catch {
      // try the next candidate
    }
  }
  return { speech: text, actions: [] };
}

/**
 * @param {object} deps
 * @param {(messages: {role: string, content: string}[]) => Promise<string>} deps.chat
 *   Sends messages to a language model and resolves with its reply text.
 */
function createInterpreter({ chat }) {
  /**
   * Handle one customer turn.
   * @param {object} session  { cart, history, status } and is updated in place
   * @param {string} text     what the customer said
   * @param {object} menu     the knowledge base
   * @returns {Promise<{speech: string, actions: object[]}>}
   */
  async function interpret(session, text, menu) {
    const messages = [
      { role: 'system', content: buildSystemPrompt(menu) },
      ...session.history,
      { role: 'user', content: buildUserMessage(session.cart, text) },
    ];
    const reply = parseModelReply(await chat(messages));

    const summaries = [];
    const problems = [];
    let changed = false;

    for (const action of reply.actions) {
      if (action.type === 'readback' || action.type === 'checkout') continue;
      const result = session.cart.apply(action, menu);
      if (result.applied) {
        changed = true;
        summaries.push(result.summary);
      }
      problems.push(...result.problems);
    }
    // A change after the order was placed reopens it.
    if (changed) session.status = 'open';

    // Readback and checkout run last so they describe the final order.
    let closing = '';
    if (reply.actions.some((a) => a.type === 'checkout')) {
      if (session.cart.isEmpty) {
        problems.push('Your order is empty, so there is nothing to place yet.');
      } else if (!problems.length) {
        session.status = 'placed';
        closing = session.cart.checkoutSpeech(menu);
      }
    } else if (reply.actions.some((a) => a.type === 'readback')) {
      closing = session.cart.readback(menu);
    }

    // The model wrote its speech before the actions were checked. If any of
    // them was refused, that speech may be wrong, so say what really happened.
    let speech = reply.speech;
    if (problems.length) {
      speech = (summaries.length ? `I ${joinClauses(summaries)}. ` : '') + problems.join(' ');
    }
    speech = [speech, closing].filter(Boolean).join(' ');
    if (!speech) speech = summaries.length ? `Okay, I ${joinClauses(summaries)}.` : 'Sorry, could you say that again?';

    session.history.push(
      { role: 'user', content: `Customer says: ${text}` },
      { role: 'assistant', content: JSON.stringify({ speech, actions: reply.actions }) },
    );
    if (session.history.length > MAX_HISTORY_MESSAGES) {
      session.history.splice(0, session.history.length - MAX_HISTORY_MESSAGES);
    }

    return { speech, actions: reply.actions };
  }

  return { interpret };
}

function joinClauses(parts) {
  if (parts.length <= 1) return parts.join('');
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

module.exports = { createInterpreter, parseModelReply };
