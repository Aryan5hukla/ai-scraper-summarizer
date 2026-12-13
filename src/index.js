import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { AppError, parsePublicUrl, scrape } from './scrape.js';
import { summarize } from './gemini.js';
import { summarizeWithHorde } from './horde.js';
import { summarizeWithGroq } from './groq.js';

export function createApp({ readPage = scrape, runModel = summarize, runHorde = summarizeWithHorde, runGroq = summarizeWithGroq, provider = process.env.AI_PROVIDER || (process.env.GROQ_API_KEY ? 'groq' : 'horde') } = {}) {
  const app = express();
  app.disable('x-powered-by');
  if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);
  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    res.set('X-Content-Type-Options', 'nosniff');
    next();
  });
  if (process.env.VERCEL === '1') app.get('/', (_req, res) => res.redirect(302, '/index.html'));
  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
  const limit = rateLimit({ windowMs: 60_000, limit: 6, standardHeaders: 'draft-8', legacyHeaders: false,
    message: { error: 'Too many requests. Try again in a minute.' } });
  app.post('/api/summarize', limit, express.json({ limit: '4kb' }), async (req, res) => {
    const url = parsePublicUrl(req.body?.url);
    const { title, text, truncated, source } = await readPage(url.href);
    if (provider === 'gemini') {
      const summary = await runModel({ title, text });
      return res.json({ title, source, summary, truncated, provider: 'gemini' });
    }
    const excerpt = text.slice(0, 3500);
    const clipped = truncated || excerpt.length < text.length;
    if (provider === 'groq') {
      const summary = await runGroq({ title, text });
      if (summary) return res.json({ title, source, summary, truncated, provider: 'groq' });
    }
    if (provider === 'horde' || provider === 'groq') {
      const summary = await runHorde({ title, text: excerpt });
      if (summary) return res.json({ title, source, summary, truncated: clipped, provider: 'horde' });
    }
    res.json({ title, source, text: excerpt, truncated: clipped, provider: 'local' });
  });
  app.use('/api', (_req, res) => res.status(404).json({ error: 'API endpoint not found.' }));
  app.use((err, _req, res, _next) => {
    if (err instanceof AppError) return res.status(err.status).json({ error: err.message });
    if (err.type === 'entity.parse.failed' || err.type === 'entity.too.large') {
      return res.status(err.status).json({ error: 'Send a short JSON body with a url field.' });
    }
    res.status(500).json({ error: 'Could not complete the request. Try again.' });
  });
  return app;
}

export default createApp();
