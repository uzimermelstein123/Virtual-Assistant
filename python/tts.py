# tts.py — voice output: speaks a reply through the speakers.
#
# This is the Python pipeline's counterpart of the avatar in the web app: it
# receives text and nothing else.
#   - If ffplay exists: stream audio straight into it (starts almost immediately).
#   - Otherwise: generate a WAV file, then play it with sounddevice.

import shutil
import subprocess

from llm import TTS_MODEL, VOICE, get_client


def _ffplay_available() -> bool:
    try:
        return bool(shutil.which("ffplay"))
    except Exception:
        return False


def speak(text: str, voice: str = VOICE, out_path: str = "reply.wav", output_device: int | None = None):
    text = (text or "").strip()
    client = get_client()
    if not text or client is None:
        return

    # --- Fast path: stream bytes to ffplay stdin ---
    if _ffplay_available():
        try:
            p = subprocess.Popen(
                ["ffplay", "-nodisp", "-autoexit", "-loglevel", "quiet", "-"],
                stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL
            )
            try:
                with client.audio.speech.with_streaming_response.create(
                    model=TTS_MODEL, voice=voice, input=text
                ) as resp:
                    for chunk in resp.iter_bytes(chunk_size=4096):
                        if p.stdin:
                            p.stdin.write(chunk)
                if p.stdin:
                    p.stdin.close()
                p.wait(timeout=60)
                return
            except AttributeError:
                # SDK/gateway without streaming; close process and fall back
                if p.stdin:
                    p.stdin.close()
                p.terminate()
        except Exception as e:
            print(f"[TTS stream->ffplay fallback] {e}")

    # --- Fallback: non-streaming TTS, then play via sounddevice ---
    try:
        import sounddevice as sd
        import soundfile as sf

        audio = client.audio.speech.create(
            model=TTS_MODEL, voice=voice, input=text, format="wav"
        )
        data = audio.read()
        with open(out_path, "wb") as f:
            f.write(data)
        wav, sr = sf.read(out_path, dtype="float32")
        sd.play(wav, sr, device=output_device)
        sd.wait()
        print(f"[TTS] played (sounddevice) | {text}")
    except Exception as e:
        print(f"[TTS fallback error] {e} | text='{text[:60]}…'")
