import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { createApp } from '../src/index.js';
import { extractPage, isPublicIPv4, parsePublicUrl } from '../src/scrape.js';
import { summarize } from '../src/gemini.js';

const article = '<title>Demo &amp; details</title><nav>Navigation</nav><main><article><h1>Demo</h1><p>' + 'Visible text with context. '.repeat(12) + '</p><p hidden>hidden paragraph</p><script>ignore();</script></article></main>';

test('rejects unsupported destinations and normalizes a public URL', () => {
  for (const url of ['not a URL', 'http://example.com', 'https://localhost', 'https://example.com:8080', 'https://unit.internal', 'https://user@example.com', 'https://127.0.0.1', 'https://[::1]']) {
    assert.throws(() => parsePublicUrl(url), { status: 400 });
  }
  assert.equal(parsePublicUrl(' https://example.com/path#heading ').href, 'https://example.com/path');
});

test('address classification denies private and reserved ranges', () => {
  for (const address of ['10.0.0.1', '127.0.0.1', '100.64.0.1', '169.254.1.1', '172.16.0.1', '192.168.1.1', '192.0.0.8', '198.18.0.1', '224.0.0.1', '::1']) {
    assert.equal(isPublicIPv4(address), false);
  }
  assert.equal(isPublicIPv4('8.8.8.8'), true);
});

test('keeps article text and strips boilerplate, scripts and hidden text', () => {
  const result = extractPage(article);
  assert.equal(result.title, 'Demo & details');
  assert.match(result.text, /Visible text with context/);
  assert.doesNotMatch(result.text, /Navigation|hidden paragraph|ignore/);
  assert.equal(result.truncated, false);
});

test('caps long text and rejects short HTML with no readable article', () => {
  const long = extractPage(`<article><p>${'a'.repeat(20_000)}</p></article>`);
  assert.equal(long.text.length, 18_000);
  assert.equal(long.truncated, true);
  assert.throws(() => extractPage('<p>Tiny</p>'), { status: 422 });
});

test('Gemini request keeps the key server-side and sends cleaned text as data', async t => {
  const previous = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'test-fixture-only';
  t.after(() => { if (previous === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = previous; });
  const todayFetch = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.match(url, /^https:\/\/generativelanguage\.googleapis\.com\//);
    assert.doesNotMatch(url, /test-fixture-only/);
    assert.equal(options.headers['x-goog-api-key'], 'test-fixture-only');
    assert.equal(JSON.parse(JSON.parse(options.body).contents[0].parts[0].text).webpageText, 'Readable text.');
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Private thought', thought: true }, { text: 'A short summary.' }] } }] }));
  });
  assert.equal(await summarize({ title: 'Test', text: 'Readable text.' }), 'A short summary.');
  assert.equal(todayFetch.mock.callCount(), 1);
  todayFetch.mock.mockImplementation(async () => new Response(null, { status: 429 }));
  await assert.rejects(summarize({ title: 'Test', text: 'Readable text.' }), { status: 429 });
});

test('HTTP endpoint returns JSON, handles malformed input and rate limits', async t => {
  const app = createApp({ provider: 'local', readPage: async source => ({ ...extractPage(article), source }), runModel: async () => 'A factual summary.' });
  const server = app.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const request = body => fetch(`${base}/api/summarize`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
  assert.deepEqual(await (await fetch(`${base}/api/health`)).json(), { status: 'ok' });
  const ok = await request(JSON.stringify({ url: 'https://example.com/article' }));
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { title: 'Demo & details', source: 'https://example.com/article', text: extractPage(article).text, truncated: false, provider: 'local' });
  assert.equal((await request('{')).status, 400);
  assert.equal((await request(JSON.stringify({ url: 'https://localhost' }))).status, 400);
  for (let count = 0; count < 3; count++) assert.equal((await request('{}')).status, 400);
  assert.equal((await request('{}')).status, 429);
});


test('backend returns a hosted summary when present, or explicitly marks the browser fallback', async t => {
  let calls = 0;
  const app = createApp({ provider: 'horde',
    readPage: async source => ({ ...extractPage(article), source }),
    runHorde: async ({text}) => { assert.match(text, /Visible text/); return ++calls === 1 ? 'Summary from the hosted test double.' : null; },
  });
  const server = app.listen(0, '127.0.0.1'); t.after(() => server.close());
  await once(server, 'listening');
  const call = () => fetch(`http://127.0.0.1:${server.address().port}/api/summarize`, {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:'https://example.com/article'})}).then(r => r.json());
  const remote = await call(); assert.equal(remote.provider, 'horde'); assert.equal(remote.summary, 'Summary from the hosted test double.'); assert.equal(remote.text, undefined);
  const local = await call(); assert.equal(local.provider, 'local'); assert.match(local.text, /Visible text/); assert.equal(local.summary, undefined);
});
