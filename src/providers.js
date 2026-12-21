'use strict';

// How a swappable part is chosen. Each part (the language model, the avatar)
// has a table of providers. A provider is a small module:
//
//   name            the value used in .env to select it
//   label           a readable name for messages
//   settings(env)   -> { options, missing }   reads its own environment variables
//   create(options) -> the working object
//
// To add a provider, write one such module and add it to the part's table.
// Nothing else in the app needs to change.

/**
 * Pick a provider from the environment.
 * - If `envVar` names one, use it; report a problem if it is unknown or
 *   missing settings (never fall back silently to a different one).
 * - Otherwise use the first provider whose settings are all present.
 * @returns {{choice: {provider: string, options: object}|null, problem: string|null}}
 */
function selectProvider({ envVar, providers, env, off = [] }) {
  const names = Object.keys(providers);
  const wanted = String(env[envVar] || '')
    .trim()
    .toLowerCase();

  if (wanted) {
    if (off.includes(wanted)) return { choice: null, problem: null };
    const provider = providers[wanted];
    if (!provider) {
      return {
        choice: null,
        problem: `${envVar} is "${wanted}", which is not one of: ${[...names, ...off].join(', ')}.`,
      };
    }
    const { options, missing } = provider.settings(env);
    if (missing.length) {
      return {
        choice: null,
        problem: `${envVar} is "${wanted}" but these settings are missing: ${missing.join(', ')}.`,
      };
    }
    return { choice: { provider: wanted, options }, problem: null };
  }

  for (const name of names) {
    const { options, missing } = providers[name].settings(env);
    if (!missing.length) return { choice: { provider: name, options }, problem: null };
  }
  return { choice: null, problem: null };
}

/** Names of the required variables that are not set. */
function missingFrom(env, names) {
  return names.filter((name) => !env[name]);
}

module.exports = { selectProvider, missingFrom };
