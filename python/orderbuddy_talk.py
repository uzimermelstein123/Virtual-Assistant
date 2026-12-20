# orderbuddy_talk.py — OrderBuddy voice ordering in the terminal.
#
# This file only wires the parts together:
#   microphone -> realtime_stt (speech to text)
#              -> agent.OrderAgent (understands the order, keeps the cart)
#              -> tts.speak (voice reply)
#
# Run:  python orderbuddy_talk.py            (needs OPENAI_API_KEY and a microphone)
#       python orderbuddy_talk.py --text     (type instead of speaking; no microphone needed)

import argparse
import queue
import sys
import threading
import time

from agent import GREETING, OrderAgent
from llm import VOICE
from tts import speak


def parse_args():
    ap = argparse.ArgumentParser(description="OrderBuddy (fast-food) — low-latency voice")
    ap.add_argument("--stt-model", dest="stt_model", default="small")
    ap.add_argument("--device", default="auto")
    ap.add_argument("--lang", default=None)
    ap.add_argument("--input-device", type=int, default=None)
    ap.add_argument("--output-device", type=int, default=None)
    ap.add_argument("--voice", default=VOICE)
    ap.add_argument("--text", action="store_true", help="type your order instead of using the microphone")
    return ap.parse_args()


def run_text(agent: OrderAgent, say):
    """Keyboard mode: handy for trying the agent without audio hardware."""
    say(GREETING)
    while True:
        try:
            user_text = input("🗣️  You: ").strip()
        except (EOFError, KeyboardInterrupt):
            break
        if not user_text:
            continue
        reply = agent.handle(user_text)
        say(reply.text)
        if reply.done:
            break


def run_voice(agent: OrderAgent, say, args):
    import sounddevice as sd
    from realtime_stt import SAMPLE_RATE, FRAME_SIZE, CHANNELS, collect_utterances, Transcriber

    stream_q: "queue.Queue" = queue.Queue()
    stop = threading.Event()

    def audio_callback(indata, frames, time_info, status):
        if status:
            print(f"[Audio status] {status}")
        stream_q.put(indata.copy().flatten())

    print("🎙️  Microphone on — speak, then pause briefly. Ctrl+C to quit.")
    with sd.InputStream(
        samplerate=SAMPLE_RATE, channels=CHANNELS, dtype="float32",
        blocksize=FRAME_SIZE, callback=audio_callback, device=args.input_device,
    ):
        transcriber = Transcriber(model_name=args.stt_model, device=args.device, language=args.lang)
        transcriber.start()

        # Cut the microphone audio into utterances and hand them to speech-to-text
        def collector_worker():
            for utter in collect_utterances(stream_q, stop):
                transcriber.submit(utter)

        t_collector = threading.Thread(target=collector_worker, daemon=True)
        t_collector.start()

        try:
            say(GREETING)
            while not stop.is_set():
                user_text = (transcriber.get_text_nowait() or "").strip()
                if not user_text:
                    time.sleep(0.03)
                    continue
                print(f"\n🗣️  You: {user_text}")
                reply = agent.handle(user_text)
                say(reply.text)
                if reply.done:
                    break
        except KeyboardInterrupt:
            pass
        finally:
            stop.set()
            stream_q.put(None)
            transcriber.stop()
            t_collector.join(timeout=2.0)


def main():
    args = parse_args()
    agent = OrderAgent()

    def say(text: str):
        print(f"🤖 OrderBuddy: {text}")
        speak(text, voice=args.voice, output_device=args.output_device)

    if args.text:
        run_text(agent, say)
    else:
        run_voice(agent, say, args)
    print("✅ Exited cleanly.")


if __name__ == "__main__":
    # Small timer improvement on Windows
    if sys.platform.startswith("win"):
        try:
            import ctypes
            ctypes.windll.winmm.timeBeginPeriod(1)
        except Exception:
            pass
    main()
