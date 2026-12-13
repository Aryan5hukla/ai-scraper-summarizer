import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';

let worker;
function runLocalModel(text) {
  return new Promise((resolve, reject) => {
    worker ??= new Worker(new URL('./text-model.js', import.meta.url), { type: 'module' });
    const timer = setTimeout(() => { worker.terminate(); worker = undefined; reject(new Error('The model took too long to load. Try again.')); }, 120_000);
    worker.onmessage = ({ data }) => { clearTimeout(timer); data.summary ? resolve(data.summary) : reject(new Error(data.error)); };
    worker.onerror = () => { clearTimeout(timer); worker.terminate(); worker = undefined; reject(new Error('The browser could not start the text model.')); };
    worker.postMessage({ text });
  });
}

const example = 'https://www.iana.org/help/example-domains';

function App() {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingMessage, setLoadingMessage] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  async function run(value) {
    if (loading) return;
    setError('');
    setResult(null);
    let target;
    try { target = new URL(value.trim()); } catch { setError('Enter a full URL beginning with https://.'); return; }
    if (target.protocol !== 'https:') { setError('Enter a full URL beginning with https://.'); return; }
    setLoading(true);
    setLoadingMessage('Reading the page and requesting a summary…');
    try {
      const response = await fetch('/api/summarize', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: target.href }), signal: AbortSignal.timeout(45_000),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data || (!data.summary && !data.text)) throw new Error(data?.error || 'The server did not return readable text. Try again.');
      if (data.provider === 'local') {
        setLoadingMessage('Writing the summary. The first run downloads the model…');
        data.summary = await runLocalModel(data.text);
      }
      const { text: _text, ...result } = data;
      setResult(result);
    } catch (err) {
      setError(err.name === 'TimeoutError' ? 'This is taking too long. Try again.' : err instanceof TypeError ? 'Could not reach the server. Check your connection and try again.' : err.message);
    } finally { setLoading(false); }
  }

  return <main className="app">
    <header className="top"><span className="mark" aria-hidden="true">PB</span><span>PageBrief</span><span className="top-note">THE READING DESK</span></header>
    <section className="hero" aria-labelledby="hero-title">
      <p className="eyebrow">01 / WEBPAGE SUMMARIZER</p>
      <h1 id="hero-title">Get to the <em>point.</em></h1>
      <p className="dek">Turn any readable public article into a short summary, with the details that matter.</p>
    </section>
    <section className="panel" aria-label="Summarize a webpage">
      <form noValidate onSubmit={event => { event.preventDefault(); void run(url); }}>
        <label htmlFor="url">Webpage URL</label>
        <div className="field">
          <input id="url" type="url" inputMode="url" spellCheck="false" autoComplete="off" required maxLength={2048} placeholder="https://example.com/article" value={url} onChange={event => setUrl(event.target.value)} disabled={loading} aria-describedby="input-note" />
          <button className="submit" disabled={loading}>{loading ? 'Summarizing…' : 'Summarize'}<span aria-hidden="true">↗</span></button>
        </div>
        <div id="input-note" className="details"><span>Public HTTPS pages only.</span><button type="button" className="sample" disabled={loading} onClick={() => { setUrl(example); void run(example); }}>Try a sample</button></div>
      </form>
      <section className="output" aria-busy={loading} aria-label="Summary">
        {loading && <p className="feedback" role="status"><span className="spinner" aria-hidden="true" />{loadingMessage}</p>}
        {error && <p className="feedback error" role="alert">{error}</p>}
        {!loading && !error && !result && <p className="feedback empty">Your summary will appear here.</p>}
        {result && <article aria-live="polite"><p className="eyebrow">02 / SUMMARY · {result.provider === 'groq' ? 'GROQ' : result.provider === 'horde' ? 'AI HORDE' : result.provider === 'gemini' ? 'GEMINI' : 'BROWSER MODEL'}</p><h2>{result.title || 'Page summary'}</h2><label className="summary-label" htmlFor="summary-text">Edit summary</label><textarea className="result-text" id="summary-text" rows={6} value={result.summary} onChange={event => setResult({ ...result, summary: event.target.value })} /><a href={result.source} target="_blank" rel="noopener noreferrer">Open source <span aria-hidden="true">↗</span></a>{result.truncated && <p className="caveat">This summary covers the beginning of a long page.</p>}</article>}
      </section>
    </section>
    <footer>Summaries can miss details. Check the original for anything important. Hosted AI providers receive the extracted text. Use public pages only.</footer>
  </main>;
}

createRoot(document.getElementById('root')).render(<App />);
