const elements = {
  quoteMeta: document.getElementById('quote-meta'),
  quoteSource: document.getElementById('quote-source'),
  quoteTime: document.getElementById('quote-time'),
  quoteLoading: document.getElementById('quote-loading'),
  quoteError: document.getElementById('quote-error'),
  quoteErrorMessage: document.getElementById('quote-error-message'),
  quoteEmpty: document.getElementById('quote-empty'),
  quoteDisplay: document.getElementById('quote-display'),
  quoteText: document.getElementById('quote-text'),
  quoteAuthor: document.getElementById('quote-author'),
  newQuoteBtn: document.getElementById('new-quote-btn'),
  copyQuoteBtn: document.getElementById('copy-quote-btn'),
  historyCount: document.getElementById('history-count'),
  clearHistoryBtn: document.getElementById('clear-history-btn'),
  historyError: document.getElementById('history-error'),
  historyErrorMessage: document.getElementById('history-error-message'),
  historyEmpty: document.getElementById('history-empty'),
  historyList: document.getElementById('history-list'),
};

let currentQuote = null;
let copyResetTimer = null;

function formatTimestamp(isoString) {
  if (!isoString) {
    return '';
  }
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(isoString)
    ? isoString.replace(' ', 'T') + 'Z'
    : isoString;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) {
    return isoString;
  }
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function resetCopyButton() {
  if (copyResetTimer) {
    clearTimeout(copyResetTimer);
    copyResetTimer = null;
  }
  elements.copyQuoteBtn.textContent = 'Copy quote';
  elements.copyQuoteBtn.classList.remove('copied');
  elements.copyQuoteBtn.disabled = !currentQuote;
}

function renderQuote(quote) {
  currentQuote = quote;
  elements.quoteLoading.hidden = true;
  elements.quoteError.hidden = true;

  if (!quote) {
    elements.quoteMeta.hidden = true;
    elements.quoteDisplay.hidden = true;
    elements.quoteEmpty.hidden = false;
    resetCopyButton();
    return;
  }

  elements.quoteEmpty.hidden = true;
  elements.quoteMeta.hidden = false;
  elements.quoteDisplay.hidden = false;

  elements.quoteSource.textContent = quote.source || 'api';
  elements.quoteTime.textContent = formatTimestamp(quote.fetched_at);
  elements.quoteTime.dateTime = quote.fetched_at || '';
  elements.quoteText.textContent = quote.text;
  elements.quoteAuthor.textContent = quote.author || 'Unknown';
  resetCopyButton();
}

function setQuoteLoading(isLoading) {
  elements.newQuoteBtn.disabled = isLoading;
  elements.newQuoteBtn.textContent = isLoading ? 'Loading...' : 'New Quote';
  elements.quoteLoading.hidden = !isLoading;

  if (isLoading) {
    elements.quoteError.hidden = true;
    elements.quoteEmpty.hidden = true;
    elements.quoteMeta.hidden = true;
    elements.quoteDisplay.hidden = true;
    elements.copyQuoteBtn.disabled = true;
  }
}

function showQuoteError(message) {
  elements.quoteLoading.hidden = true;
  elements.quoteErrorMessage.textContent = message;
  elements.quoteError.hidden = false;

  if (currentQuote) {
    elements.quoteMeta.hidden = false;
    elements.quoteDisplay.hidden = false;
    elements.quoteEmpty.hidden = true;
  } else {
    elements.quoteMeta.hidden = true;
    elements.quoteDisplay.hidden = true;
    elements.quoteEmpty.hidden = false;
  }
  resetCopyButton();
}

function showHistoryError(message) {
  if (!message) {
    elements.historyError.hidden = true;
    elements.historyErrorMessage.textContent = '';
    return;
  }
  elements.historyErrorMessage.textContent = message;
  elements.historyError.hidden = false;
}

function createHistoryItemElement(item) {
  const li = document.createElement('li');
  li.className = 'history-item';
  li.dataset.id = String(item.id);

  const content = document.createElement('div');
  content.className = 'history-item-content';

  const text = document.createElement('p');
  text.className = 'history-quote-text';
  text.textContent = `\u201C${item.text}\u201D`;

  const meta = document.createElement('div');
  meta.className = 'history-item-meta';

  const author = document.createElement('span');
  author.className = 'history-author';
  author.textContent = item.author || 'Unknown';

  const time = document.createElement('time');
  time.dateTime = item.fetched_at || '';
  time.textContent = formatTimestamp(item.fetched_at);

  const source = document.createElement('span');
  source.className = 'history-source';
  source.textContent = item.source || 'api';

  meta.append(author, time, source);
  content.append(text, meta);

  const deleteBtn = document.createElement('button');
  deleteBtn.type = 'button';
  deleteBtn.className = 'btn-delete-item';
  deleteBtn.textContent = 'Delete';
  deleteBtn.setAttribute('aria-label', `Delete quote by ${item.author || 'Unknown'}`);
  deleteBtn.addEventListener('click', () => handleDeleteItem(item.id, deleteBtn));

  li.append(content, deleteBtn);
  return li;
}

function renderHistory(quotes, total) {
  const count = typeof total === 'number' ? total : quotes.length;
  elements.historyCount.textContent = `${count} saved`;
  elements.clearHistoryBtn.disabled = count === 0;
  elements.historyEmpty.hidden = quotes.length > 0;
  elements.historyList.innerHTML = '';

  const fragment = document.createDocumentFragment();
  for (const item of quotes) {
    fragment.appendChild(createHistoryItemElement(item));
  }
  elements.historyList.appendChild(fragment);
}

async function parseJsonResponse(response) {
  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const message =
      (payload && payload.error) ||
      `Request failed with status ${response.status}.`;
    throw new Error(message);
  }

  return payload;
}

async function loadHistory({ syncLatestQuote = false } = {}) {
  showHistoryError('');
  try {
    const response = await fetch('/api/history?limit=20');
    const data = await parseJsonResponse(response);
    const quotes = Array.isArray(data.quotes) ? data.quotes : [];
    renderHistory(quotes, data.total);

    if (syncLatestQuote) {
      renderQuote(quotes[0] || null);
    }
  } catch (err) {
    showHistoryError(
      err instanceof Error ? err.message : 'Unable to load quote history.'
    );
  }
}

async function handleNewQuote() {
  setQuoteLoading(true);
  try {
    const response = await fetch('/api/quote');
    const quote = await parseJsonResponse(response);
    renderQuote(quote);
    await loadHistory();
  } catch (err) {
    showQuoteError(
      err instanceof Error
        ? err.message
        : 'Unable to fetch a new quote right now.'
    );
  } finally {
    elements.newQuoteBtn.disabled = false;
    elements.newQuoteBtn.textContent = 'New Quote';
  }
}

async function handleCopyQuote() {
  if (!currentQuote) {
    return;
  }

  const formatted = `"${currentQuote.text}" — ${currentQuote.author || 'Unknown'}`;

  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(formatted);
    } else {
      const textarea = document.createElement('textarea');
      textarea.value = formatted;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }

    elements.copyQuoteBtn.textContent = 'Copied!';
    elements.copyQuoteBtn.classList.add('copied');
    if (copyResetTimer) {
      clearTimeout(copyResetTimer);
    }
    copyResetTimer = setTimeout(resetCopyButton, 2000);
  } catch {
    showQuoteError('Could not copy quote to the clipboard.');
  }
}

async function handleClearHistory() {
  elements.clearHistoryBtn.disabled = true;
  showHistoryError('');

  try {
    const response = await fetch('/api/history', { method: 'DELETE' });
    await parseJsonResponse(response);
    renderHistory([], 0);
  } catch (err) {
    showHistoryError(
      err instanceof Error ? err.message : 'Failed to clear history.'
    );
    await loadHistory();
  }
}

async function handleDeleteItem(id, buttonEl) {
  buttonEl.disabled = true;
  showHistoryError('');

  try {
    const response = await fetch(`/api/history/${id}`, { method: 'DELETE' });
    await parseJsonResponse(response);
    await loadHistory();
  } catch (err) {
    buttonEl.disabled = false;
    showHistoryError(
      err instanceof Error ? err.message : 'Failed to delete quote.'
    );
  }
}

elements.newQuoteBtn.addEventListener('click', handleNewQuote);
elements.copyQuoteBtn.addEventListener('click', handleCopyQuote);
elements.clearHistoryBtn.addEventListener('click', handleClearHistory);

document.addEventListener('DOMContentLoaded', () => {
  loadHistory({ syncLatestQuote: true });
});
