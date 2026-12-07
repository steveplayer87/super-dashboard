# Live List Cloudflare Worker

Dedicated backend for the **現場List** mini app (`www/mini-apps/live-list.html`).

- Worker name: `live-list`
- Endpoints:
  - `GET /api/image-search?q=<query>`
  - `GET /api/image-proxy?url=<https-url>`
- Optional secrets (set via `npx wrangler secret put`):
  - `SERPER_API_KEY` (Google Images via Serper.dev)
  - `BRAVE_SEARCH_API_KEY` (Brave Search fallback)
