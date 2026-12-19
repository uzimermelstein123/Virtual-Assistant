# OrderBuddy

An AI voice ordering assistant with a streaming avatar, built as a team for the FAU Senior Design Project.

This repository is a snapshot of that team project. The original repository, with the full commit history showing who wrote what, is [Jon-Matos/OrderBuddy](https://github.com/Jon-Matos/OrderBuddy).

## Team and credits

| Team member | Role and contributions |
|---|---|
| [@uzimermelstein123](https://github.com/uzimermelstein123) | Group leader. Ordering logic updates and automatic avatar loading in the web app. |
| [@jisham2468-lang](https://github.com/jisham2468-lang) | Python voice ordering pipeline: speech-to-text, order engine, menu, conversation memory and the talk loops. Later avatar and SDK work in the original repository. |
| [@Jon-Matos](https://github.com/Jon-Matos) | Owner of the original repository. Set up the project and added the streaming avatar web app. |
| [@lyricgibbs](https://github.com/lyricgibbs) | DynamoDB interaction logging (`python/dynamo_db_rough.py`). |

## What is in this repository

- **Web app (repository root):** `server.js`, `index.html`, `index.js` and `index.css` run the streaming avatar demo described below.
- **Python voice pipeline (`python/`):**
  - `realtime_stt.py`: live microphone capture and transcription.
  - `menu.py`: the fast-food menu, prices and helpers.
  - `order_engine.py`: the cart, with sizes and item modifiers.
  - `memory_state.py`: small on-disk memory of preferences and a conversation summary.
  - `orderbuddy_talk.py`, `orderbuddy_talk_2.py`, `orderbuddy_talk_3.py`: successive versions of the speech-to-text, language model and text-to-speech ordering loop.
  - `dynamo_db_rough.py`: logging of interactions to DynamoDB.

The Python files import each other by module name, so run them from inside `python/`.

## Running the web app

You need [Node.js](https://nodejs.org) 18 or newer, an Azure OpenAI deployment of a chat model, and a LiveAvatar API key.

1. Install the dependencies: `npm install`
2. Copy `.env.example` to `.env` and fill in the five values.
3. Start the server: `npm start`
4. Open `http://localhost:3000` in Chrome or Edge. The speech recognition used by "Start Listening" does not work in other browsers.
5. Click **Connect** to start the avatar, then type a message and click **Talk**, or click **Start Listening** and speak.

The order appears on the right and is saved to `orders/`. To change the menu, edit `menu.txt`; the server re-reads it on every request.

Without the LiveAvatar key the ordering still works: skip **Connect** and the browser's built-in voice reads the replies. The Azure OpenAI values are required.

## Running the Python voice pipeline

This is a separate, terminal-only version of the assistant. It needs Python 3.10 or newer, a microphone, and an OpenAI API key. On Linux, install PortAudio first (`sudo apt install libportaudio2`). Installing `ffmpeg` makes the spoken replies start faster.

```
cd python
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
export OPENAI_API_KEY=your-key   # Windows: set OPENAI_API_KEY=your-key
python orderbuddy_talk_3.py
```

`orderbuddy_talk_3.py` is the latest version. `python realtime_stt.py --list-devices` lists microphones if the default one is wrong. `dynamo_db_rough.py` additionally needs AWS credentials and a DynamoDB table named `VOA_Interactions`.
