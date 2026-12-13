# PageBrief

A React and Express app that fetches a public webpage and turns it into an editable summary. Built with AI assistance.

## Run locally

Use Node.js 22 and npm. Run `npm ci` at the repo root. Open two terminals in that folder:

```sh
npm run dev:api # Express listens on port 3001
npm run dev:web # Vite serves React, normally on port 5173
```

Open the address Vite prints and use **Try a sample**. Vite proxies `/api` to Express on port 3001. To run the production build locally, use `npm run build && npm start`. Run `npm test` for input, extraction, and provider tests.

## AI providers and .env

When `GROQ_API_KEY` is set on the backend, PageBrief first calls [Groq](https://console.groq.com/docs/rate-limits), using `qwen/qwen3.8-27b` by default unless `GROQ_MODEL` is set. Keep the Groq account on the free plan. With no Groq key, or if that request fails, the backend calls [AI Horde](https://haidra-org.github.io/AI-Horde/how-to/send_text_generation_requests/) for free hosted inference. The `apikey` header is the documented public anonymous marker `0000000000`, not a personal credential. Anonymous requests share a volunteer queue, so the response may take a few seconds or the queue may be full. If it fails or takes too long, the browser downloads a pinned [T5-small model](https://huggingface.co/Xenova/t5-small) and runs it in a Web Worker. The result shows which provider was used. Set `AI_PROVIDER=local` to run only the browser model.

For Groq, put `GROQ_API_KEY` in the root `.env` or set it as a sensitive environment variable on Vercel. For the optional hosted Gemini version, copy `.env.example` to `.env` in the **repo root** next to `package.json`. Set `AI_PROVIDER=gemini` and `GEMINI_API_KEY` from a [Google AI Studio](https://aistudio.google.com/api-keys) Free tier project. The default Gemini model is `gemini-4-hydrogen`; check [pricing](https://ai.google.dev/gemini-api/docs/pricing?authuser=0) and set `GEMINI_MODEL` to override it. Keep billing off for the demo. Don't commit `.env` or use a `VITE_` variable for the key.

## Deploy on Vercel

Import the repo into your Hobby project. Choose Express, Node.js 22 and the repo root. The repo sets `npm run build`. Leave the Vercel Output Directory override unset so Express can find its server entrypoint; it serves the built frontend from `public/`. Set `TRUST_PROXY=1` where the platform provides exactly one trusted proxy. The keyless deployment needs no AI credentials. To switch the deployed version to Gemini, add the provider and key as production environment variables and redeploy. A request to `/api/health` checks routing; a displayed summary from the sample checks the full path.

## How it works

- React calls `POST /api/summarize` with a URL, shows progress, and leaves the URL and resulting summary editable after completion.
- Express accepts public HTTPS hostnames. It checks public IPv4 before connecting and rechecks redirects. It reads HTML, prefers article content over boilerplate, and limits the download and extracted text.
- By default the server sends the excerpt to AI Horde and returns the summary. When the queue falls back, Express returns the excerpt and the browser summarizes it. Optional Gemini also summarizes on the backend. The key stays on the server.
- Some sites block scrapers, require sign-in, or rely on JavaScript to display text. The app doesn't bypass those restrictions. Don't paste private links. Groq, if configured, receives extracted text to summarize. AI Horde receives the excerpt and processes it on community-operated workers; send only public content. Gemini receives extracted text only if enabled. The browser fallback runs locally. Check any AI summary against the source. The per-instance rate limit is for a demo, not a shared production abuse-control system.
