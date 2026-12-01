const path = require('path');
const express = require('express');
const {
  initDb,
  saveQuote,
  getHistory,
  clearHistory,
  deleteQuoteById,
  closeDb,
} = require('./db');
const { fetchRandomQuote, QuoteServiceError } = require('./services/quoteService');

const PORT = Number(process.env.PORT) || 3000;
const DEFAULT_HISTORY_LIMIT = 20;
const MAX_HISTORY_LIMIT = 100;

/**
 * Parses a positive integer string cleanly; returns null if invalid.
 * @param {unknown} raw
 * @returns {number|null}
 */
function parsePositiveInt(raw) {
  if (typeof raw !== 'string' || !/^\d+$/.test(raw.trim())) {
    return null;
  }
  const value = Number.parseInt(raw.trim(), 10);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

/**
 * Creates and configures the Express application.
 * @returns {import('express').Express}
 */
function createApp() {
  const app = express();

  app.use(express.json());
  app.use(express.static(path.join(__dirname, 'public')));

  // Fetch a new random quote from primary/fallback APIs, persist it, and return it.
  app.get('/api/quote', async (req, res) => {
    let fetchedQuote;
    try {
      fetchedQuote = await fetchRandomQuote();
    } catch (err) {
      if (err instanceof QuoteServiceError) {
        return res.status(502).json({ error: err.message });
      }
      console.error('[GET /api/quote] Unexpected fetch error:', err);
      return res.status(502).json({
        error: 'Unable to fetch a quote from external APIs right now.',
      });
    }

    try {
      const savedQuote = saveQuote(fetchedQuote);
      return res.status(200).json(savedQuote);
    } catch (err) {
      console.error('[GET /api/quote] Database save error:', err);
      return res.status(500).json({
        error: 'Fetched a quote, but failed to save it to the database.',
      });
    }
  });

  // Return saved quote history, newest first.
  app.get('/api/history', (req, res) => {
    let limit = DEFAULT_HISTORY_LIMIT;

    if (req.query.limit !== undefined) {
      const parsedLimit = parsePositiveInt(String(req.query.limit));
      if (parsedLimit === null) {
        return res.status(400).json({
          error: 'Query parameter "limit" must be a positive integer.',
        });
      }
      limit = Math.min(parsedLimit, MAX_HISTORY_LIMIT);
    }

    try {
      const { quotes, total } = getHistory(limit);
      return res.status(200).json({ quotes, total, limit });
    } catch (err) {
      console.error('[GET /api/history] Database read error:', err);
      return res.status(500).json({
        error: 'Failed to load quote history from the database.',
      });
    }
  });

  // Clear all saved quotes from history.
  app.delete('/api/history', (req, res) => {
    try {
      const { deleted } = clearHistory();
      return res.status(200).json({
        deleted,
        message: 'Quote history cleared.',
      });
    } catch (err) {
      console.error('[DELETE /api/history] Database clear error:', err);
      return res.status(500).json({
        error: 'Failed to clear quote history.',
      });
    }
  });

  // Delete a single quote entry by ID.
  app.delete('/api/history/:id', (req, res) => {
    const id = parsePositiveInt(req.params.id);
    if (id === null) {
      return res.status(400).json({
        error: 'Quote ID must be a positive integer.',
      });
    }

    try {
      const { deleted } = deleteQuoteById(id);
      if (!deleted) {
        return res.status(404).json({
          error: `Quote #${id} was not found.`,
        });
      }
      return res.status(200).json({
        deleted: true,
        id,
        message: 'Quote deleted.',
      });
    } catch (err) {
      console.error(`[DELETE /api/history/${id}] Database delete error:`, err);
      return res.status(500).json({
        error: 'Failed to delete the quote from history.',
      });
    }
  });

  // Return JSON 404 for unknown API routes.
  app.use('/api', (req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Global error handler so unexpected errors return clean JSON without crashing.
  app.use((err, req, res, next) => {
    console.error('[Express Error]', err);
    if (res.headersSent) {
      return next(err);
    }
    return res.status(500).json({
      error: 'An unexpected server error occurred.',
    });
  });

  return app;
}

/**
 * Initializes the database and starts the HTTP server.
 * @param {number} [port]
 * @returns {import('http').Server}
 */
function startServer(port = PORT) {
  initDb();
  const app = createApp();

  const server = app.listen(port, () => {
    console.log(`Quote Generator running at http://localhost:${port}`);
  });

  const shutdown = (signal) => {
    console.log(`\nReceived ${signal}, shutting down gracefully...`);
    server.close(() => {
      closeDb();
      process.exit(0);
    });
  };

  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));

  return server;
}

if (require.main === module) {
  try {
    startServer(PORT);
  } catch (err) {
    console.error('Failed to start Quote Generator server:', err);
    process.exit(1);
  }
}

module.exports = {
  createApp,
  startServer,
};
