// LiveAvatar streaming avatar, browser side. It joins the video room, shows
// the video and speaks the text it is given. It knows nothing about the menu
// or the order.

import { api } from '../api.js';

const COMMAND_TOPIC = 'agent-control';
const RESPONSE_TOPIC = 'agent-response';

/**
 * @param {object} options
 * @param {HTMLVideoElement} options.videoEl
 * @param {(state: 'disconnected'|'connecting'|'connected'|'speaking') => void} options.onState
 * @param {(message: string) => void} options.onLog
 */
export function createLiveAvatar({ videoEl, onState, onLog }) {
  let room = null;
  let sessionId = null;
  let connected = false;

  function setState(state) {
    connected = state === 'connected' || state === 'speaking';
    onState(state);
  }

  function sendCommand(event_type, extra = {}) {
    if (!room?.localParticipant) return;
    const payload = { event_id: crypto.randomUUID(), event_type, ...extra };
    const data = new TextEncoder().encode(JSON.stringify(payload));
    room.localParticipant.publishData(data, { reliable: true, topic: COMMAND_TOPIC });
  }

  function handleData(payload, _participant, _kind, topic) {
    if (topic !== RESPONSE_TOPIC) return;
    let event;
    try {
      event = JSON.parse(new TextDecoder().decode(payload));
    } catch {
      return;
    }
    switch (event.event_type) {
      case 'session.state_updated':
        onLog(`Avatar session: ${event.state}`);
        if (event.state === 'connected') setState('connected');
        break;
      case 'avatar.speak_started':
        setState('speaking');
        break;
      case 'avatar.speak_ended':
        setState('connected');
        break;
    }
  }

  async function connect() {
    // The LiveKit SDK is loaded by a script tag in index.html.
    const livekit = window.LivekitClient;
    if (!livekit) throw new Error('The video library did not load. Check your internet connection and reload.');
    const { Room, RoomEvent, Track } = livekit;

    setState('connecting');
    try {
      const session = await api.startAvatarSession();
      sessionId = session.session_id;

      room = new Room({ adaptiveStream: true, dynacast: true });
      room.on(RoomEvent.TrackSubscribed, (track) => {
        if (track.kind === Track.Kind.Video) track.attach(videoEl);
        else if (track.kind === Track.Kind.Audio) track.attach();
      });
      room.on(RoomEvent.TrackUnsubscribed, (track) => track.detach());
      room.on(RoomEvent.DataReceived, handleData);
      room.on(RoomEvent.Disconnected, () => {
        room = null;
        setState('disconnected');
      });

      await room.connect(session.livekit_url, session.livekit_client_token);
      // Some sessions never send a "connected" event, so do not wait forever.
      setTimeout(() => {
        if (room && !connected) setState('connected');
      }, 5000);
    } catch (err) {
      await disconnect();
      throw err;
    }
  }

  async function disconnect() {
    const closingRoom = room;
    const closingSession = sessionId;
    room = null;
    sessionId = null;
    closingRoom?.disconnect();
    if (closingSession) await api.stopAvatarSession(closingSession).catch(() => {});
    videoEl.srcObject = null;
    setState('disconnected');
  }

  /** Have the avatar say the text, interrupting anything it is saying now. */
  function speak(text) {
    sendCommand('avatar.interrupt');
    sendCommand('avatar.speak_text', { text });
  }

  return {
    name: 'liveavatar',
    hasVideo: true,
    connect,
    disconnect,
    speak,
    get connected() {
      return connected;
    },
  };
}
