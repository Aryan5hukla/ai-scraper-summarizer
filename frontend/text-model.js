const MODEL = 'Xenova/t5-small';
const REVISION = '4e0d91096b13cb313b43a14f35fdbb311a6d9728';
let summarizer;

self.onmessage = async ({ data }) => {
  try {
    if (!summarizer) {
      const { pipeline, env } = await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js');
      env.allowLocalModels = false;
      env.backends.onnx.wasm.numThreads = 1;
      summarizer = await pipeline('summarization', MODEL, { revision: REVISION, dtype: 'q8', device: 'wasm' });
    }
    const [response] = await summarizer(data.text.slice(0, 3500), {
      truncation: true, max_new_tokens: 100, min_new_tokens: 18, num_beams: 2, no_repeat_ngram_size: 3,
    });
    const summary = response?.summary_text?.trim();
    if (!summary) throw new Error('Empty summary');
    self.postMessage({ summary });
  } catch {
    self.postMessage({ error: 'Could not run the text model. Check your connection and try again in a recent browser.' });
  }
};
