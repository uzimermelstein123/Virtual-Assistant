'use strict';

// Avatar providers, server side. An avatar provider's `create(options)`
// returns:
//
//   name                      also the name of its browser module in public/js/avatars/
//   startSession(avatarId)    -> whatever its browser module needs to connect
//   stopSession(sessionId)
//
// With no avatar provider the page uses the browser's own voice
// (public/js/avatars/browser-voice.js).
//
// To add one: write the server module here, its browser module in
// public/js/avatars/, and add both to their tables. Select it with
// AVATAR_PROVIDER in .env.

const avatarProviders = {
  liveavatar: require('./liveavatar'),
};

module.exports = { avatarProviders };
