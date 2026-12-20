// The simplest "avatar": no video, just the browser's own voice. It is used
// when the server has no avatar provider, and as the stand-in while a video
// avatar is not connected.

export function createBrowserVoice() {
  return {
    name: 'browser-voice',
    hasVideo: false,
    connected: true,
    async connect() {},
    async disconnect() {
      window.speechSynthesis?.cancel();
    },
    speak(text) {
      if (!window.speechSynthesis) return;
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
    },
  };
}
