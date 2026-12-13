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

The default needs no key and no `.env` file. Chrome or another recent browser downloads a pinned [T5-small model](https://huggingface.co/Xenova/t5-small) from Hugging Face and runs the model in a Web Worker using Transformers.js. The first download can take a little longer. This is real inference, not a canned summary. It does not call a hosted text-generation API, so the default differs from the assignment's hosted API requirement.

For the optional hosted Gemini version, copy `.env.example` to `.env` in the **repo root** next to `package.json`. Set `AI_PROVIDER=gemini` and `GEMINI_API_KEY` from a [Google AI Studio](https://aistudio.google.com/api-keys) Free tier project. The default Gemini model is `gemini-4-hydrogen`; check [pricing](https://ai.google.dev/gemini-api/docs/pricing?authuser=0) and set `GEMINI_MODEL` to override it. Keep billing off for the demo. Don't commit `.env` or use a `VITE_` variable for the key.

## Deploy on Vercel

Import the repo into your Hobby project. Choose Express, Node.js 22 and the repo root. The repo sets `npm run build` and `public` as the output directory. Set `TRUST_PROXY=1` where the platform provides exactly one trusted proxy. The keyless deployment needs no AI credentials. To switch the deployed version to Gemini, add the provider and key as production environment variables and redeploy. A request to `/api/health` checks routing; a displayed summary from the sample checks the full path.

## How it works

- React calls `POST /api/summarize` with a URL, shows progress, and leaves the URL and resulting summary editable after completion.
- Express accepts public HTTPS hostnames. It checks public IPv4 before connecting and rechecks redirects. It reads HTML, prefers article content over boilerplate, and limits the download and extracted text.
- For the default model, the server returns a short excerpt and the browser runs summarization. With Gemini selected, the backend sends that text to Gemini and returns the generated summary instead. The key stays on the server.
- Some sites block scrapers, require sign-in, or rely on JavaScript to display text. The app doesn't bypass those restrictions. Don't paste private links. Gemini receives the extracted text when enabled; the default browser model doesn't send it to an AI provider. Check any AI summary against the source. The per-instance rate limit is for a demo, not a shared production abuse-control system.
