# Quote Generator with History

A full-stack Node.js + Express + SQLite web application that fetches random quotes from external APIs, normalizes and displays them in a responsive UI, and persists every fetched quote to a local SQLite database.

## Tech Stack

- **Backend:** Node.js (18+, built-in `fetch`) + Express
- **Database:** SQLite (`better-sqlite3`)
- **Frontend:** Vanilla HTML, CSS, and JavaScript served statically by Express

## Project Structure

```text
.
├── db.js                     # SQLite initialization and quote CRUD queries
├── server.js                 # Express app, API routes, and error handling
├── services/
│   └── quoteService.js       # External API integration, timeout, fallback & normalization
├── public/
│   ├── index.html            # Responsive UI markup
│   ├── style.css             # Styling and responsive layout
│   └── app.js                # Frontend state, API calls, clipboard copy & DOM rendering
├── package.json
└── README.md
```

## Setup & Running

1. **Install dependencies:**

   ```bash
   npm install
   ```

2. **Start the server:**

   ```bash
   npm start
   ```

   By default, the app listens on `http://localhost:3000`. You can customize the port with the `PORT` environment variable:

   ```bash
   PORT=4000 npm start
   ```

   On PowerShell:

   ```powershell
   $env:PORT=4000; npm start
   ```

3. **Open in browser:**

   Visit `http://localhost:3000` (or your configured `PORT`).

## Database Schema

On startup, `db.js` opens `quotes.db` (or `process.env.DB_PATH` if set) and automatically creates the `quotes` table if it does not already exist:

```sql
CREATE TABLE IF NOT EXISTS quotes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  text TEXT NOT NULL,
  author TEXT,
  source TEXT,
  fetched_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

## API Documentation

### `GET /api/quote`

Fetches a random quote from the external APIs, saves it to SQLite, and returns the saved record.

**Success Response (`200 OK`):**

```json
{
  "id": 1,
  "text": "The only way to do great work is to love what you do.",
  "author": "Steve Jobs",
  "source": "zenquotes",
  "fetched_at": "2026-12-01T06:45:00Z"
}
```

**Error Responses:**
- `502 Bad Gateway` — `{ "error": "Failed to fetch a quote from both primary (ZenQuotes) and fallback (DummyJSON) APIs. Please try again shortly." }`
- `500 Internal Server Error` — `{ "error": "Fetched a quote, but failed to save it to the database." }`

---

### `GET /api/history?limit=20`

Returns saved quotes ordered newest first (`fetched_at DESC, id DESC`), along with total saved count.

- `limit` (optional, default `20`, max `100`): positive integer controlling how many entries to return.

**Success Response (`200 OK`):**

```json
{
  "quotes": [
    {
      "id": 2,
      "text": "Simplicity is the soul of efficiency.",
      "author": "Austin Freeman",
      "source": "dummyjson",
      "fetched_at": "2026-12-01T06:46:10Z"
    }
  ],
  "total": 2,
  "limit": 20
}
```

**Error Responses:**
- `400 Bad Request` — if `limit` is not a positive integer.
- `500 Internal Server Error` — if reading from SQLite fails.

---

### `DELETE /api/history`

Deletes all saved quotes from the `quotes` table.

**Success Response (`200 OK`):**

```json
{
  "deleted": 2,
  "message": "Quote history cleared."
}
```

---

### `DELETE /api/history/:id`

Deletes a single quote entry by its numeric `id`.

**Success Response (`200 OK`):**

```json
{
  "deleted": true,
  "id": 2,
  "message": "Quote deleted."
}
```

**Error Responses:**
- `400 Bad Request` — if `:id` is not a positive integer.
- `404 Not Found` — if no quote with that `id` exists.

## How the API Integration Works

`services/quoteService.js` uses Node's built-in `fetch` paired with an `AbortController` enforcing a **5-second timeout** (`REQUEST_TIMEOUT_MS = 5000`) per upstream request:

1. **Primary API (`https://zenquotes.io/api/random`):**
   - Expects a JSON array: `[{ q: "<quote>", a: "<author>" }]`.
   - Validates HTTP status, payload structure, non-empty quote text, and checks for upstream rate-limit messages.
2. **Automatic Fallback (`https://dummyjson.com/quotes/random`):**
   - Triggered automatically if ZenQuotes fails (network error, non-2xx HTTP status, malformed response, rate-limit message, or 5-second timeout).
   - Expects a JSON object: `{ quote: "<quote>", author: "<author>" }`.
3. **Normalization:**
   - Responses from both providers are normalized into one consistent format before storage:
     `{ text, author, source }` (with missing/blank authors defaulting to `"Unknown"` and `source` set to `"zenquotes"` or `"dummyjson"`).
4. **Error Handling:**
   - If both APIs fail or time out, `fetchRandomQuote()` throws a `QuoteServiceError`, and `server.js` responds with HTTP `502` and a clear JSON error message so the UI displays a friendly error state without crashing the backend.
