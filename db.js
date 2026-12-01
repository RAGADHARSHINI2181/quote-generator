const path = require('path');
const Database = require('better-sqlite3');

const DEFAULT_DB_PATH = process.env.DB_PATH || path.join(__dirname, 'quotes.db');

let db = null;

/**
 * Formats a SQLite UTC timestamp ('YYYY-MM-DD HH:MM:SS') as ISO-8601 UTC.
 * @param {string|null} timestamp
 * @returns {string|null}
 */
function toIsoUtc(timestamp) {
  if (!timestamp || typeof timestamp !== 'string') {
    return timestamp;
  }
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(timestamp)) {
    return timestamp.replace(' ', 'T') + 'Z';
  }
  return timestamp;
}

/**
 * Normalizes a database row before returning it to callers.
 * @param {object|undefined} row
 * @returns {object|null}
 */
function formatRow(row) {
  if (!row) {
    return null;
  }
  return {
    id: row.id,
    text: row.text,
    author: row.author || 'Unknown',
    source: row.source || 'unknown',
    fetched_at: toIsoUtc(row.fetched_at),
  };
}

/**
 * Opens the SQLite database connection and ensures the `quotes` table exists.
 * @param {string} [dbPath]
 * @returns {import('better-sqlite3').Database}
 */
function initDb(dbPath = DEFAULT_DB_PATH) {
  if (db) {
    return db;
  }

  db = new Database(dbPath);
  db.pragma('busy_timeout = 5000');

  db.exec(`
    CREATE TABLE IF NOT EXISTS quotes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      text TEXT NOT NULL,
      author TEXT,
      source TEXT,
      fetched_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  return db;
}

/**
 * Returns the active database instance, initializing it if needed.
 * @returns {import('better-sqlite3').Database}
 */
function getDb() {
  if (!db) {
    return initDb();
  }
  return db;
}

/**
 * Saves a normalized quote into the `quotes` table and returns the stored row.
 * @param {{ text: string, author?: string, source?: string }} quote
 * @returns {object}
 */
function saveQuote({ text, author, source }) {
  if (typeof text !== 'string' || !text.trim()) {
    throw new Error('Cannot save quote: text must be a non-empty string.');
  }

  const database = getDb();
  const insertStmt = database.prepare(`
    INSERT INTO quotes (text, author, source)
    VALUES (?, ?, ?)
  `);

  const normalizedAuthor =
    typeof author === 'string' && author.trim() ? author.trim() : 'Unknown';
  const normalizedSource =
    typeof source === 'string' && source.trim() ? source.trim() : 'unknown';

  const info = insertStmt.run(text.trim(), normalizedAuthor, normalizedSource);

  const selectStmt = database.prepare(`
    SELECT id, text, author, source, fetched_at
    FROM quotes
    WHERE id = ?
  `);

  return formatRow(selectStmt.get(info.lastInsertRowid));
}

/**
 * Fetches saved quotes ordered newest first along with the total row count.
 * @param {number} [limit=20]
 * @returns {{ quotes: object[], total: number }}
 */
function getHistory(limit = 20) {
  const database = getDb();
  const safeLimit = Math.max(1, Math.min(Number(limit) || 20, 100));

  const rows = database
    .prepare(`
      SELECT id, text, author, source, fetched_at
      FROM quotes
      ORDER BY fetched_at DESC, id DESC
      LIMIT ?
    `)
    .all(safeLimit);

  const { total } = database
    .prepare('SELECT COUNT(*) AS total FROM quotes')
    .get();

  return {
    quotes: rows.map(formatRow),
    total,
  };
}

/**
 * Deletes all quotes from history.
 * @returns {{ deleted: number }}
 */
function clearHistory() {
  const database = getDb();
  const info = database.prepare('DELETE FROM quotes').run();
  return { deleted: info.changes };
}

/**
 * Deletes a single quote entry by ID.
 * @param {number} id
 * @returns {{ deleted: boolean, changes: number }}
 */
function deleteQuoteById(id) {
  const database = getDb();
  const info = database.prepare('DELETE FROM quotes WHERE id = ?').run(id);
  return {
    deleted: info.changes > 0,
    changes: info.changes,
  };
}

/**
 * Closes the SQLite database connection if open.
 */
function closeDb() {
  if (db) {
    db.close();
    db = null;
  }
}

module.exports = {
  initDb,
  getDb,
  saveQuote,
  getHistory,
  clearHistory,
  deleteQuoteById,
  closeDb,
};
