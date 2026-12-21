// Speech input: continuous speech recognition in the browser. To use a
// different speech-to-text service, write another module with the same
// createListener({ onTranscript, onState, onError }) -> { start, stop, listening }
// and import it in app.js instead.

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
