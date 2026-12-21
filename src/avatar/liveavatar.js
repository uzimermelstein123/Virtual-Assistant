'use strict';

// LiveAvatar streaming avatar, server side. It opens and closes avatar
// sessions and hands the browser what it needs to join the video room. It
// knows nothing about the menu or the order: the avatar only ever receives
// text to speak (see public/js/avatars/liveavatar.js for the browser side).

const { missingFrom } = require('../providers');

const DEFAULT_BASE_URL = 'https://api.liveavatar.com';
const DEFAULT_AVATAR_ID = '513fd1b7-7ef9-466d-9af2-344e51eeb833';

class AvatarError extends Error {
  constructor(message, detail) {
    super(message);
    this.detail = detail;
  }
}

function createLiveAvatarClient({ apiKey, defaultAvatarId, baseUrl = DEFAULT_BASE_URL, fetchImpl = fetch }) {
  async function post(path, headers, body) {
    let response;
    try {
      response = await fetchImpl(`${baseUrl}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (err) {
      throw new AvatarError(`Could not reach LiveAvatar: ${err.message}`);
    }
    const data = await response.json().catch(() => null);
    return { ok: response.ok, data };
  }

  /** Start a session and return the details the browser needs to join it. */
  async function startSession(avatarId) {
    const token = await post(
      '/v1/sessions/token',
      { 'X-API-KEY': apiKey },
      { mode: 'FULL', avatar_id: avatarId || defaultAvatarId, avatar_persona: {} },
    );
    if (!token.ok || !token.data?.data?.session_token) {
      throw new AvatarError('Failed to create session token', token.data);
    }
    const { session_token, session_id } = token.data.data;

    const started = await post('/v1/sessions/start', { Authorization: `Bearer ${session_token}` });
    if (!started.ok || !started.data?.data?.livekit_url) {
      throw new AvatarError('Failed to start session', started.data);
    }
    const { livekit_url, livekit_client_token } = started.data.data;
    return { livekit_url, livekit_client_token, session_id };
  }

  async function stopSession(sessionId) {
    const stopped = await post(
      '/v1/sessions/stop',
      { 'X-API-KEY': apiKey },
      { session_id: sessionId, reason: 'USER_CLOSED' },
    );
    return stopped.data;
  }

  return { name: 'liveavatar', startSession, stopSession };
}

module.exports = {
  name: 'liveavatar',
  label: 'LiveAvatar',

  settings(env) {
    return {
      options: { apiKey: env.LIVE_AVATAR_API_KEY, defaultAvatarId: env.LIVE_AVATAR_AVATAR_ID || DEFAULT_AVATAR_ID },
      missing: missingFrom(env, ['LIVE_AVATAR_API_KEY']),
    };
  },

  create: createLiveAvatarClient,
  AvatarError,
};
