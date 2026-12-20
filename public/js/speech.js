// Speech in and out using the browser: continuous speech recognition for the
// customer, and the browser's own voice as a fallback when no avatar is
// connected.

/**
 * @param {object} options
 * @param {(transcript: string) => void} options.onTranscript  called for each finished phrase
 * @param {(listening: boolean) => void} options.onState
 * @param {(message: string) => void} options.onError
 */
export function createListener({ onTranscript, onState, onError }) {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  let recognition = null;
  let listening = false;

  function start() {
    if (!SpeechRecognition) {
      onError('Speech recognition is not supported in this browser. Use Chrome or Edge.');
      return;
    }
    recognition = new SpeechRecognition();
    recognition.lang = 'en-US';
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      listening = true;
      onState(true);
    };
    recognition.onresult = (event) => {
      const result = event.results[event.results.length - 1];
      const transcript = result.isFinal ? result[0].transcript.trim() : '';
      if (transcript) onTranscript(transcript);
    };
    recognition.onerror = (event) => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') listening = false;
      if (event.error !== 'no-speech') onError(`Speech error: ${event.error}`);
    };
    recognition.onend = () => {
      // The browser stops recognition after a pause; keep going until told to stop.
      if (listening) {
        recognition.start();
      } else {
        recognition = null;
        onState(false);
      }
    };
    recognition.start();
  }

  function stop() {
    listening = false;
    recognition?.stop();
  }

  return {
    start,
    stop,
    get listening() {
      return listening;
    },
  };
}

export function speakWithBrowserVoice(text) {
  if (!window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
}
