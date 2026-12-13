import { Resolver } from 'node:dns/promises';
import { request } from 'node:https';
import { parse } from 'parse5';
import ipaddr from 'ipaddr.js';

const MAX_BYTES = 2_000_000;
const MAX_CHARS = 18_000;
const MAX_REDIRECTS = 3;

export class AppError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export function parsePublicUrl(input) {
  let url;
  try {
    if (typeof input !== 'string' || input.length > 2048) throw new Error();
    url = new URL(input.trim());
  } catch { throw new AppError(400, 'Enter a full HTTPS URL.'); }
  const { hostname } = url;
  // Only normal public DNS names on HTTPS port 443. No IP literals or credentials.
  if (url.protocol !== 'https:' || url.port || url.username || url.password ||
      ipaddr.isValid(hostname) || !hostname.includes('.') || hostname.endsWith('.') ||
      /(^|\.)(local|localhost|internal|lan|home|test|invalid|example|onion|arpa)$/i.test(hostname)) {
    throw new AppError(400, 'Use a public HTTPS website without a custom port or login.');
  }
  url.hash = '';
  return url;
}

export function isPublicIPv4(address) {
  if (!ipaddr.IPv4.isValid(address)) return false;
  const ip = ipaddr.IPv4.parse(address);
  const [a, b] = ip.octets;
  return ip.range() === 'unicast' && !(a === 192 && b === 0) && !(a === 192 && b === 88);
}

async function resolvePublic(hostname) {
  const resolver = new Resolver({ timeout: 1500, tries: 1 });
  let addresses;
  try { addresses = await resolver.resolve4(hostname); }
  catch { throw new AppError(422, 'Could not find a public IPv4 address for that website.'); }
  if (!addresses.length || addresses.some(address => !isPublicIPv4(address))) {
    throw new AppError(400, 'This address does not resolve exclusively to public IPv4.');
  }
  return addresses[0];
}

function getPage(url, address, signal) {
  return new Promise((resolve, reject) => {
    // Connect to the checked address without a second DNS lookup. TLS still verifies the hostname.
    const req = request(url, {
      signal, agent: false, family: 4, autoSelectFamily: false,
      lookup: (_hostname, _opts, callback) => callback(null, address, 4),
      headers: { Accept: 'text/html, application/xhtml+xml', 'Accept-Encoding': 'identity', 'User-Agent': 'PageBrief/1.0 (single-page summary)' },
    }, res => {
      const status = res.statusCode;
      if (status >= 300 && status < 400) {
        res.destroy();
        return resolve({ redirect: res.headers.location ?? '' });
      }
      const type = String(res.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
      if (status !== 200 || !['text/html', 'application/xhtml+xml'].includes(type)) {
        res.destroy();
        return reject(new AppError(422, 'That page did not return readable HTML. Try a public article that does not require signing in.'));
      }
      if ((res.headers['content-encoding'] && res.headers['content-encoding'] !== 'identity') || Number(res.headers['content-length']) > MAX_BYTES) {
        res.destroy();
        return reject(new AppError(422, 'That page is too large or returned an unsupported encoding.'));
      }
      let size = 0;
      const chunks = [];
      res.on('error', reject);
      res.on('data', chunk => {
        size += chunk.length;
        if (size > MAX_BYTES) {
          reject(new AppError(422, 'That page is too large to summarize.'));
          res.destroy();
        } else chunks.push(chunk);
      });
      res.on('end', () => resolve({ html: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.end();
  });
}

const clean = value => value.replace(/\s+/g, ' ').trim();

const blocked = new Set(['script', 'style', 'noscript', 'template', 'nav', 'footer', 'aside', 'form', 'button', 'svg', 'iframe']);
const blocks = new Set(['h1', 'h2', 'h3', 'h4', 'p', 'li', 'blockquote', 'pre']);
const attr = (node, name) => node.attrs?.find(value => value.name === name)?.value;
const invisible = node => blocked.has(node.nodeName) || attr(node, 'hidden') !== undefined || attr(node, 'aria-hidden') === 'true';

function* walk(root) {
  const stack = [root];
  while (stack.length) {
    const node = stack.pop();
    if (invisible(node)) continue;
    yield node;
    const kids = node.childNodes ?? [];
    for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]);
  }
}
const flatten = root => clean(Array.from(walk(root)).filter(node => node.nodeName === '#text').map(node => node.value).join(''));

function sectionText(root) {
  const lines = [];
  const stack = [{ node: root, block: null }];
  const groups = [];
  while (stack.length) {
    let { node, block } = stack.pop();
    if (invisible(node)) continue;
    if (blocks.has(node.nodeName)) {
      block = [];
      groups.push(block);
    }
    if (node.nodeName === '#text' && block) block.push(node.value);
    const kids = node.childNodes ?? [];
    for (let i = kids.length - 1; i >= 0; i--) stack.push({ node: kids[i], block });
  }
  for (const group of groups) {
    const line = clean(group.join(''));
    if (line) lines.push(line);
  }
  return lines.join('\n') || flatten(root);
}

export function extractPage(html) {
  const document = parse(Buffer.isBuffer(html) ? html.toString('utf8') : html);
  const nodes = Array.from(walk(document));
  const first = tag => nodes.find(node => node.nodeName === tag);
  const titleNode = first('title') || first('h1');
  const title = titleNode ? flatten(titleNode).slice(0, 180) : '';
  const roots = [first('article'), first('main'), nodes.find(node => attr(node, 'role') === 'main'), first('body')];
  for (const root of new Set(roots)) {
    if (!root) continue;
    const text = sectionText(root);
    if (text.length >= 100) return { title, text: text.slice(0, MAX_CHARS), truncated: text.length > MAX_CHARS };
  }
  throw new AppError(422, 'Not enough readable text. Try a public article, not a login or a JavaScript-only page.');
}

export async function scrape(input) {
  let url = parsePublicUrl(input);
  const signal = AbortSignal.timeout(9_000);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const address = await resolvePublic(url.hostname);
    let page;
    try { page = await getPage(url, address, signal); }
    catch (err) {
      if (err instanceof AppError) throw err;
      if (signal.aborted) throw new AppError(504, 'The website took too long to respond.');
      throw new AppError(422, 'Could not read that page. Try another public article.');
    }
    if (page.html) return { ...extractPage(page.html), source: url.href };
    if (!page.redirect || hop === MAX_REDIRECTS) break;
    try { url = parsePublicUrl(new URL(page.redirect, url).href); }
    catch { throw new AppError(422, 'The page redirected to an unsupported address.'); }
  }
  throw new AppError(422, 'That page redirected too many times. Try its final URL.');
}
