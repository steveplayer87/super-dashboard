# Super Dashboard Cloudflare Worker

This Worker serves CWA weather, the existing KV JSON endpoint, and the Super Board assistant. Keep all provider credentials in Wrangler secrets; never put `OPENAI_API_KEY` in the app bundle or Git.

## Existing APIs

- `GET /api/weather?city=臺北市&district=中正區` returns CWA forecast data.
- `GET /api/database/items` reads the legacy KV JSON collection.
- `POST /api/database/items` accepts `{ "items": [...] }` and requires `DATABASE_WRITE_TOKEN`.
- `GET /api/database/page` serves the current HTML page stored in D1 (or a built-in database page when no custom page has been saved).
- `PUT /api/database/page` replaces the served HTML page; requires `DASHBOARD_ACCESS_TOKEN`.

## Super Board assistant APIs

All `/api/assistant/*` endpoints require `Authorization: Bearer <DASHBOARD_ACCESS_TOKEN>`.

- `POST /api/assistant/chat` — Responses API chat, conversation persistence, web search, and tool execution for reminders, ideas and long-term memory.
- `POST /api/assistant/realtime` — issues a short-lived Realtime transcription client secret. The browser uses it for direct WebRTC audio streaming; the permanent OpenAI API key remains in Worker Secrets.
- `GET|PUT /api/assistant/settings` — read/update the server-side default instructions.
- `GET|POST /api/assistant/memories` and `DELETE /api/assistant/memories/:id` — manage long-term memory.
- `GET /api/assistant/conversations` and `GET /api/assistant/conversations/:id/messages` — retrieve conversation history.
- `GET /api/assistant/data` — list reminders, ideas and memories for the database view.
- `GET /api/assistant/page-source` — retrieve saved database page HTML for the editor.

D1 schema is in `migrations/`. It stores assistant settings, conversations, messages, memories, reminders/ideas and the served database page. The current reminder implementation stores due dates in D1 and confirms creation in chat; scheduled push/local notifications are not yet wired.

## Secrets

Set secrets interactively from this directory:

```sh
wrangler secret put OPENAI_API_KEY
wrangler secret put DASHBOARD_ACCESS_TOKEN
wrangler secret put CWA_API_KEY
wrangler secret put DATABASE_WRITE_TOKEN
```

`DASHBOARD_ACCESS_TOKEN` is a separate random app access token entered in Super Dashboard → 超級標板 → 資料庫設定. It is not the OpenAI API key. Never commit either secret.

## Deploy / migration

```sh
wrangler d1 migrations apply super-dashboard-assistant --remote
wrangler deploy
```

The Worker binds D1 as `DB` and the existing KV namespace as `DATABASE`.
