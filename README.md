# PageBrief

PageBrief turns a public webpage into a short summary. The browser sends the URL to Express. The server fetches the HTML, extracts the readable text, sends that text to Gemini, and returns the summary and a link to the original. The interface is built in React. Built with AI assistance.

## Run locally

Use Node.js 22 and npm.

```sh
npm ci
cp .env.example .env
```

Put `.env` in the **repo root** (next to `package.json`). Set `GEMINI_API_KEY` to a key from a **Free tier** project in [Google AI Studio](https://aistudio.google.com/api-keys). The app defaults to `gemini-4-hydrogen`; see [current pricing](https://ai.google.dev/gemini-api/docs/pricing?authuser=0). Do not enable billing for this demo, commit `.env`, or put the key in a `VITE_` variable: anything in the frontend may be visible to visitors.

Open two terminals at the repo root:

```sh
npm run dev:api  # Terminal 1: Express at http://127.0.0.1:3001
npm run dev:web  # Terminal 2: React at http://localhost:5173
```

Vite proxies `/api` calls to Express. Keep `PORT=3001` in development unless you update the proxy in `vite.config.js`. Open the URL Vite prints, then use **Try a sample** to summarize [IANA's Example Domains page](https://www.iana.org/help/example-domains).

To run the production build locally, use `npm run build && npm start`, then open `http://localhost:3001`. `npm test` runs request, extraction, and safety checks with a stubbed model; it does not consume Gemini credits.

## Deploy to Vercel

1. Import the repo into a personal Vercel project using the Express preset. Use Node.js 22, keep the root at the repo root, and keep billing off. The repo sets `npm run build` and the output directory `public` in `vercel.json`.
2. Add `GEMINI_API_KEY` as a production-only sensitive environment variable and `TRUST_PROXY=1` for Vercel's reverse proxy. Optionally add `GEMINI_MODEL` to override the default. There is no `.env` upload.
3. Deploy, open `/api/health` to check routing, then open the app as a signed-out visitor and try the sample. A health check does not call the AI provider. A displayed summary from the sample verifies the full path.

A single Express server also supports Render: use the Free instance type, with build command `npm ci && npm run build`, start command `npm start`, and `HOST=0.0.0.0` plus the same key and applicable proxy setting. Local serving remains bound to loopback by default.

## How it works

- `frontend/main.jsx` sends `POST /api/summarize` with `{ "url": "https://…" }`. The submit button is disabled while the request is running. The result, loading message, and errors are separate UI states.
- `src/index.js` validates the request and returns `{ title, source, summary, truncated }`. The response is plain JSON and the React UI renders summaries as text.
- `src/scrape.js` accepts public HTTPS DNS names on port 443. It checks each redirect and connects to a verified public IPv4 address, while still checking the hostname's TLS certificate. A download size limit and a timeout keep fetches bounded. The HTML parser skips common boilerplate and prefers article or main content. It sends at most 18,000 characters to Gemini and marks long inputs as truncated.
- `src/gemini.js` calls Gemini's `generateContent` endpoint. Page text is treated as untrusted source material, not instructions. The app gives the model no tools and sends no cookies or credentials from the submitted webpage.

## Limits

This is a single-page demo, not a crawler. It does not run a page's scripts or bypass sign-ins, anti-bot screens, or paywalls. It may not read some pages or encodings. Do not submit private or signed links; the extracted text goes to Google, which lists Free tier data as eligible for product improvement. Gemini can miss or misstate details. There is a per-instance IP rate limit, not a shared production abuse-control system: for sustained public traffic, add a shared limiter or authentication and keep a dedicated no-billing key.
