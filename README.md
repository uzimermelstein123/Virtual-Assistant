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

## Streaming avatar demo

### Which Avatars can I use with this project?

By default, there are several Public Avatars that can be used in Streaming. (AKA Streaming Avatars.) You can find the Avatar IDs for these Public Avatars by navigating to app.heygen.com/streaming-avatar and clicking 'Select Avatar'.

### Which voices can I use?

Most of HeyGen's AI Voices can be used with the Streaming API. To find the Voice IDs that you can use, please use the List Voices v2 endpoint from HeyGen: https://docs.heygen.com/reference/list-voices-v2

## Using the Demo

1. Open the web browser and enter the `http://localhost:3000`to start the demo.
2. Click the "New" button to create a new session. The status updates will be displayed on the screen.
3. After the session is created successfully, click the "Start" button to start streaming the avatar.
4. To send a task to the avatar, type the text in the provided input field and click the "Repeat Text" button.
5. In order to use Talk mode, set your **OpenAI** key in **server.js** before starting the server and click "Talk" button
6. Once done, click the "Close Connection" button to close the session.
