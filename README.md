# OrderBuddy

An AI voice ordering assistant with a streaming avatar, built as a team for the FAU Senior Design Project.

This repository started as a snapshot of that team project and has since been reorganized into a single web app. The original repository, with the full commit history showing who wrote what, is [Jon-Matos/OrderBuddy](https://github.com/Jon-Matos/OrderBuddy). The team's terminal-only Python version (speech-to-text, order engine and talk scripts) is not included here and lives there.

## Team and credits

| Team member | Role and contributions |
|---|---|
| [@uzimermelstein123](https://github.com/uzimermelstein123) | Group leader. Ordering logic updates and automatic avatar loading in the web app. |
| [@jisham2468-lang](https://github.com/jisham2468-lang) | Python voice ordering pipeline in the original repository: speech-to-text, order engine, menu, conversation memory and the talk loops. The validated cart in this app follows the design of that order engine. Later avatar and SDK work in the original repository. |
| [@Jon-Matos](https://github.com/Jon-Matos) | Owner of the original repository. Set up the project and added the streaming avatar web app. |
| [@lyricgibbs](https://github.com/lyricgibbs) | DynamoDB interaction logging in the original repository. |

The table credits the original authors of each part. The split into knowledge base, agent interpreter and avatar came later.

## How it is organized

The assistant is split into three parts that only meet in a thin layer of wiring, so each can be changed or replaced on its own.

| Part | What it owns | Where |
|---|---|---|
| **Knowledge base** | The menu: items, sizes, prices, modifiers and the tax rate | `knowledge/menu.json`, read by `src/knowledge/menu.js` |
| **Agent interpreter** | Understanding what the customer said, keeping the order, working out prices and the reply | `src/agent/` |
| **Avatar** | Speaking the reply | `src/avatar/` and `public/js/avatars/` |

The rules that keep them apart:

- **One menu.** `knowledge/menu.json` is the only place an item, a price or the tax rate is written. The server picks up edits without a restart.
- **The model never sets a price.** The language model returns actions such as "add 2 cheeseburgers". The cart checks each one against the menu and computes every price and total itself.
- **The avatar only receives text.** It knows nothing about the menu or the order, so it can be switched off (the browser voice takes over) or swapped for another one.

```
knowledge/menu.json        the menu (single source of truth)
server.js                  entry point: read settings, build the parts, start
src/
  config.js                reads .env and decides which provider each part uses
  parts.js                 builds the parts and connects them (the only place that does)
  providers.js             how a provider is selected
  knowledge/menu.js        loads the menu, looks up items and prices
  agent/prompt.js          instructions for the language model
  agent/interpreter.js     customer sentence -> actions -> spoken reply
  agent/cart.js            the order: applies actions, validates, totals
  agent/llm/               language model providers (azure-openai, openai)
  avatar/                  avatar providers, server side (liveavatar)
  orders/                  per-order sessions and receipt files
  app.js                   HTTP routes
public/
  js/app.js                the page
  js/avatars/              avatar providers, browser side (liveavatar, browser-voice)
  js/speech.js             microphone speech recognition
  js/api.js                calls to the server
test/                      tests
```

## Swapping parts

Each part sits behind a small interface and is chosen in `.env`, so changing one does not touch the others.

| To change | Do this |
|---|---|
| The menu, prices or tax | Edit `knowledge/menu.json`, or point `MENU_FILE` at another file with the same shape. |
| The language model | Fill in a different block in `.env`. `LLM_PROVIDER=azure-openai` or `openai` picks one when both are filled in. `OPENAI_BASE_URL` points the `openai` provider at any OpenAI-compatible service. |
| The avatar | Set `LIVE_AVATAR_API_KEY` for the streaming avatar, or `AVATAR_PROVIDER=none` for the browser voice only. |
| How the model is instructed | Edit `src/agent/prompt.js`. |
| Speech recognition in the browser | Replace `public/js/speech.js` with a module of the same shape. |

To add a new provider:

- **Language model:** copy `src/agent/llm/openai.js`, add it to the table in `src/agent/llm/index.js`, and add a row to `test/llm.test.js`. A provider only has to turn a list of chat messages into the reply text.
- **Avatar:** add a server module to `src/avatar/` (start and stop a session) and a browser module to `public/js/avatars/` (`connect`, `disconnect`, `speak`), and add each to the table in its `index.js`.

The server prints what it chose at startup, and names any setting that is wrong instead of silently using something else.

## Running it

You need [Node.js](https://nodejs.org) 18 or newer and a language model: either an Azure OpenAI deployment of a chat model or an OpenAI API key. A LiveAvatar API key is optional.

1. Install the dependencies: `npm install`
2. Copy `.env.example` to `.env` and fill in the values.
3. Start the server: `npm start`
4. Open `http://localhost:3000` in Chrome or Edge. The speech recognition used by "Start Listening" does not work in other browsers.
5. Type an order and click **Talk**, or click **Start Listening** and speak. With a LiveAvatar key, click **Connect** to bring up the avatar.

The order appears on the right and is saved to `orders/`. Without a LiveAvatar key the avatar controls are hidden and the browser's built-in voice reads the replies.

Run the tests with `npm test`. They use a stand-in for the language model, so they need no keys.
