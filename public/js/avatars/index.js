// Avatar implementations for the browser. Every avatar has the same shape,
// so the page does not care which one it is talking to:
//
//   name         matches the server's provider name (GET /api/config)
//   hasVideo     whether it shows video and needs Connect / Disconnect
//   connected    true when it is ready to speak
//   connect()    start it
//   disconnect() stop it
//   speak(text)  say the text
//
// To add one: write a module like liveavatar.js and add it to this table.

import { createLiveAvatar } from './liveavatar.js';
import { createBrowserVoice } from './browser-voice.js';

const avatars = {
  liveavatar: createLiveAvatar,
  'browser-voice': createBrowserVoice,
};

/** Create the avatar the server is set up for; unknown names fall back to the browser voice. */
export function createAvatar(name, deps) {
  return (avatars[name] || createBrowserVoice)(deps);
}

export { createBrowserVoice };
