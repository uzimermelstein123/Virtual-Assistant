# OrderBuddy

A voice ordering assistant for a fast-food menu: a small Express server plus a single web page. The customer types or speaks, a language model interprets the request, and a streaming avatar (or the browser voice) speaks the reply.

## Commands

- `npm install` installs dependencies.
- `npm start` runs the server on `http://localhost:3000` (settings come from `.env`; see `.env.example`).
- `npm test` runs all tests with Node's built-in runner. They need no keys and no network.
- `npm run format` formats with Prettier (single quotes, 120 columns).

## Architecture

Three parts, kept separate and joined only in `src/parts.js`:

- **Knowledge base** (`knowledge/menu.json`, `src/knowledge/menu.js`): items, sizes, prices, modifiers, tax.
- **Agent interpreter** (`src/agent/`): prompt, language model providers (`llm/`), interpreter, and the cart.
- **Avatar** (`src/avatar/` on the server, `public/js/avatars/` in the browser): starts and stops sessions and speaks text.

`src/config.js` reads the environment and picks a provider for each part. `src/app.js` holds the HTTP routes. `public/js/app.js` is the page.

## Rules to keep

- **Menu facts live only in `knowledge/menu.json`.** Never write an item name, price, size, modifier or tax rate in code, in the prompt, or in the page. Tests may assert on them.
- **The model never sets a price.** It returns actions (`add`, `update`, `remove`, `clear`, `readback`, `checkout`); `src/agent/cart.js` validates each against the menu and computes every price and total. Spoken totals come from the cart, not from the model.
- **The avatar only receives text.** Nothing under `src/avatar/` or `public/js/avatars/` may know about the menu or the order.
- **Parts are passed in, never constructed where they are used.** Only `src/parts.js` builds them. Do not `require` a provider from a route or from the interpreter.
- **New providers go in a table.** A language model provider is one file in `src/agent/llm/` plus a line in `index.js` and a row in `test/llm.test.js`. An avatar provider is a server module, a browser module, and a line in each `index.js`. See `src/providers.js` for the provider shape.
- **Bad settings are reported, not worked around.** If a chosen provider is unknown or missing settings, say so at startup. Do not silently fall back to another one.
- **No secrets in the repository.** Keys go in `.env`, which is git-ignored. Keep `.env.example` in step with any new setting.
- **Server files are not public.** Only `public/` is served. Order ids are created and validated by the server.

## How to work here

- Write or update a test first, watch it fail, then make it pass. Use a stand-in for the language model (`chat: async () => ...`) and for `fetch`; tests must not call real services.
- Run `npm test` before saying something works. For page changes, also load the page and exercise it.
- Say plainly what was not tested. Real model calls and real avatar sessions need keys this repository does not have.
- Server code is CommonJS; browser code is ES modules. No build step, and no new dependencies without a good reason.
- Keep the README's "How it is organized" and "Swapping parts" sections accurate when the layout or settings change.

## Credits

This began as a team project ([Jon-Matos/OrderBuddy](https://github.com/Jon-Matos/OrderBuddy)). Keep the "Team and credits" section of the README, and do not remove or rewrite attribution of the original authors.
