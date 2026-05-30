# Voice-to-SQL Interface Studio

A natural language interface for complex database queries utilizing **OpenAI Whisper** for voice transcription and **GPT-4** for SQL query synthesis. Results are run on a local database (supporting SQLite, PostgreSQL, and MySQL) and rendered in an interactive grid alongside dynamic SVG visualizations.

---

## Key Features

1. **Voice-to-SQL Synthesis**: Record natural language commands (e.g. *"Show me the top 5 customers by total spending"*) and convert them directly to valid SQLite/Postgres/MySQL statements using OpenAI Whisper & GPT-4.
2. **Interactive Results Grid**: Search, sort, page, and export (CSV) query results.
3. **Dynamic SVG Charts**: Custom, animated SVG charts (Bar, Line, and Donut charts) that automatically parse the rows returned and visualize relationships.
4. **Interactive Schema Explorer**: Sidebar widget showing database tables, column names, keys, and relational linkages.
5. **Self-Healing SQL Engine**: If the synthesized SQL raises a query error, the engine automatically passes the error details back to GPT-4 to heal itself.
6. **Local Query Sandbox**: Run custom raw SQL statements directly in the built-in console editor.
7. **Multi-Dialect Database Support**: Supports SQLite (seeded sandbox or custom file path), PostgreSQL (via Connection String or credentials), and MySQL.

---

## Technical Stack

* **Frontend**: React, Vite, Lucide React, Custom Responsive Vanilla CSS.
* **Backend**: Express, Multer, SQLite3, pg (Postgres client), mysql2, OpenAI Node SDK.
* **Database**: Local SQLite database (`retail.db`) containing seeded tables for E-commerce queries:
  - `customers`: Details about buyers and registration.
  - `products`: Catalog items, price points, and stock balances.
  - `orders`: Transactions, order timestamps, and states.
  - `order_items`: Fine-grained product details inside orders.
  - `reviews`: Product reviews, rating integers, and text reviews.

---

## Getting Started

### Prerequisites
* **Node.js** (v18 or higher recommended)
* **npm** (v9 or higher)

### Setup & Launch

1. **Install Dependencies**:
   Navigate to the project root and run:
   ```bash
   npm run install-all
   ```
   This will install all root, backend, and frontend packages.

2. **Configure Environment (Optional)**:
   Create a `.env` file in the root directory based on `.env.example`:
   ```env
   PORT=5000
   OPENAI_API_KEY=your_actual_openai_api_key
   ```
   *Note: If you choose not to create a `.env` file, you can configure your OpenAI API Key securely directly in the web UI Settings Modal. The key will be saved in your browser's local storage and used as a header.*

3. **Start the Application**:
   Launch both backend server (Port 5000) and frontend hot reload dev server (Port 5173) concurrently:
   ```bash
   npm run dev
   ```

4. **Navigate to the Web Console**:
   Open [http://localhost:5173](http://localhost:5173) in your web browser.

---

## Resolved Bugs & System Improvements

The codebase has been audited and the following bugs and architectural issues have been resolved:

### 1. Audio Visualizer State & DOM Mounting Fixes
* **Bug:** The audio visualizer canvas remained empty because the render-loop function was closed over a stale `isRecording === false` state during click execution, and the canvas wasn't yet mounted in the DOM.
* **Fix:** Wrapped the visualizer initialization inside a React `useEffect` listening to `isRecording` and synced its value to a mutable `isRecordingRef` to prevent stale closure returns. Removed the synchronous call from `startRecording`.

### 2. Keystroke API Spam Prevention
* **Bug:** Typing database credentials in the settings modal triggered a connection health check request (`/api/schema`) on every keystroke, causing severe network lag and server strain.
* **Fix:** Removed text inputs from the automatic schema checking `useEffect` dependencies, and refactored the connection check status bar to feature a manual **"Test Connection"** button with a dynamic, pulsing loading indicator.

### 3. SQL Error Trap Resolution
* **Bug:** If a custom SQL statement failed with a syntax error, the results component returned early, unmounting the SQL textarea and preventing the user from editing/correcting the query.
* **Fix:** Removed early return statements in the results component on error. The database error is now rendered in a warning banner, keeping the editor and run query controls active.

### 4. SQLite Schema Fetch Optimization
* **Bug:** Querying custom SQLite schema table structures opened and closed database file connections $1+2N$ times (where $N$ is the number of tables), risking `SQLITE_BUSY` locks and file bottlenecks.
* **Fix:** Refactored schema parsing in `database.ts` to open the custom database connection *once* per metadata request, executing queries inside a single wrapper block.

### 5. Multi-Browser Audio MIME Compatibility
* **Bug:** Fallback recording types on Safari/iOS uploaded as WebM headers but containing MP4/AAC streams, confusing the OpenAI Whisper transcription decoder.
* **Fix:** Replaced static Blob MIME type overrides with `mediaRecorder.mimeType` to capture browser-level codecs dynamically.

### 6. Zero Baseline & 100% SVG Chart Fixes
* **Bug:** Charts did not support negative values (bars drew from the minimum value rather than a zero baseline), and donut charts with a single 100% slice collapsed to zero size (rendering blank).
* **Fix:**
  - Implemented zero baseline positioning for bar charts: `yVal` is drawn starting from the `yZero` baseline.
  - Constrained donut chart slice angles to `359.99` degrees so that circular paths render successfully.
  - Made the inner masking circle `transparent` to preserve the glassmorphic card transparency.

### 7. SQL Execution Sandbox Restrictions (Security)
* **Bug:** The raw SQL execution endpoint executed destructive statements like `DROP TABLE` or `DELETE`, exposing sandbox databases to arbitrary write queries.
* **Fix:** Restrained execution in `/api/run-sql` by matching statements against a list of read-only starters (`SELECT`, `WITH`, etc.) and blocking queries containing modification keywords (`INSERT`, `DROP`, `DELETE`, `ALTER`).

---

## Project Structure

```
├── client/                 # React frontend client
│   ├── src/
│   │   ├── components/     # UI Components (AudioRecorder, ResultsView, SchemaBrowser, etc.)
│   │   ├── App.tsx         # Global controller and state
│   │   ├── App.css         # Glassmorphic dark theme style rules
│   │   ├── index.css       # Root stylesheet entry
│   │   └── main.tsx        # React DOM render entry
│   └── package.json
├── database.ts             # SQLite/PG/MySQL seeding and query executions
├── server.ts               # Express API routing and Whisper/GPT-4 integrations
├── package.json            # Monorepo scripts and concurrently run commands
└── README.md
```
