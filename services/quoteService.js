const PRIMARY_API_URL = 'https://zenquotes.io/api/random';
const FALLBACK_API_URL = 'https://dummyjson.com/quotes/random';
const REQUEST_TIMEOUT_MS = 5000;

class QuoteServiceError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = 'QuoteServiceError';
    this.details = details;
  }
}

/**
 * Normalizes quote fields from any upstream API into a single consistent shape.
 * @param {{ text: unknown, author: unknown, source: string }} raw
 * @returns {{ text: string, author: string, source: string }}
 */
function normalizeQuote({ text, author, source }) {
  if (typeof text !== 'string' || !text.trim()) {
    throw new Error(`Invalid quote text received from ${source}.`);
  }

  return {
    text: text.trim(),
    author: typeof author === 'string' && author.trim() ? author.trim() : 'Unknown',
    source,
  };
}

/**
 * Performs an HTTP GET request with an explicit AbortController timeout.
 * @param {string} url
 * @param {number} timeoutMs
 * @returns {Promise<any>}
 */
async function fetchJsonWithTimeout(url, timeoutMs = REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status} ${response.statusText}`.trim());
    }

    return await response.json();
  } catch (err) {
    if (err && err.name === 'AbortError') {
      throw new Error(`Request timed out after ${timeoutMs}ms`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Parses and normalizes a response from ZenQuotes: [{ q: quote, a: author }]
 * @param {any} payload
 * @returns {{ text: string, author: string, source: string }}
 */
function parseZenQuotesPayload(payload) {
  if (!Array.isArray(payload) || payload.length === 0 || !payload[0]) {
    throw new Error('Unexpected response format from ZenQuotes.');
  }

  const entry = payload[0];
  const quoteText = typeof entry.q === 'string' ? entry.q.trim() : '';
  const quoteAuthor = typeof entry.a === 'string' ? entry.a.trim() : '';

  if (
    quoteAuthor.toLowerCase() === 'zenquotes.io' ||
    quoteText.toLowerCase().includes('too many requests')
  ) {
    throw new Error('ZenQuotes rate limit reached.');
  }

  return normalizeQuote({
    text: quoteText,
    author: quoteAuthor,
    source: 'zenquotes',
  });
}

/**
 * Parses and normalizes a response from DummyJSON: { quote, author }
 * @param {any} payload
 * @returns {{ text: string, author: string, source: string }}
 */
function parseDummyJsonPayload(payload) {
  if (!payload || typeof payload !== 'object') {
    throw new Error('Unexpected response format from DummyJSON.');
  }

  return normalizeQuote({
    text: payload.quote,
    author: payload.author,
    source: 'dummyjson',
  });
}

const PROVIDERS = [
  {
    name: 'zenquotes',
    url: PRIMARY_API_URL,
    parse: parseZenQuotesPayload,
  },
  {
    name: 'dummyjson',
    url: FALLBACK_API_URL,
    parse: parseDummyJsonPayload,
  },
];

/**
 * Fetches a random quote from the primary API (ZenQuotes) with a 5s timeout,
 * falling back to DummyJSON if the primary fails or times out.
 * @param {{ timeoutMs?: number }} [options]
 * @returns {Promise<{ text: string, author: string, source: string }>}
 */
async function fetchRandomQuote(options = {}) {
  const timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;
  const failures = [];

  for (const provider of PROVIDERS) {
    try {
      const payload = await fetchJsonWithTimeout(provider.url, timeoutMs);
      return provider.parse(payload);
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      failures.push({ provider: provider.name, reason });
      console.warn(`[quoteService] ${provider.name} failed: ${reason}`);
    }
  }

  throw new QuoteServiceError(
    'Failed to fetch a quote from both primary (ZenQuotes) and fallback (DummyJSON) APIs. Please try again shortly.',
    { failures }
  );
}

module.exports = {
  PRIMARY_API_URL,
  FALLBACK_API_URL,
  REQUEST_TIMEOUT_MS,
  QuoteServiceError,
  normalizeQuote,
  parseZenQuotesPayload,
  parseDummyJsonPayload,
  fetchRandomQuote,
};
