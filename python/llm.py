# llm.py — connection to the language model (OpenAI-compatible API).
#
# Settings come from the environment:
#   OB_API_KEY or OPENAI_API_KEY   the key (required for the model and for speech)
#   OB_API_BASE                    API base URL, default https://api.openai.com/v1
#   OB_MODEL                       chat model, default gpt-4o-mini
#   OB_TTS_MODEL, OB_VOICE         speech model and voice (used by tts.py)

import json
import os

API_BASE = os.getenv("OB_API_BASE", "https://api.openai.com/v1")
API_KEY = os.getenv("OB_API_KEY", os.getenv("OPENAI_API_KEY", ""))
MODEL = os.getenv("OB_MODEL", "gpt-4o-mini")
TTS_MODEL = os.getenv("OB_TTS_MODEL", "gpt-4o-mini-tts")
VOICE = os.getenv("OB_VOICE", "alloy")

_client = None
_client_checked = False


def get_client():
    """Return the OpenAI client, or None when no key is set or the SDK is missing."""
    global _client, _client_checked
    if not _client_checked:
        _client_checked = True
        if API_KEY:
            try:
                from openai import OpenAI
                _client = OpenAI(base_url=API_BASE, api_key=API_KEY)
            except Exception as e:
                print(f"[LLM] OpenAI client unavailable: {e}")
    return _client


def call_model(convo: list[dict], tools: list[dict]) -> dict:
    """
    Ask the model what to do next.
    Returns {"tool_name": ..., "args": {...}} when it chose a tool,
    otherwise {"role": "assistant", "content": "..."}.
    """
    client = get_client()
    if client is None:
        return {"role": "assistant", "content": "Okay."}
    resp = client.chat.completions.create(
        model=MODEL, messages=convo, tools=tools,
        tool_choice="auto", temperature=0.2,
    )
    msg = resp.choices[0].message
    if getattr(msg, "tool_calls", None):
        tc = msg.tool_calls[0]
        try:
            args = json.loads(tc.function.arguments or "{}")
        except Exception:
            args = {}
        return {"tool_name": tc.function.name, "args": args}
    return {"role": "assistant", "content": msg.content or "Okay."}
