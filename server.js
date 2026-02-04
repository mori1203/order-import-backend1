const express = require("express");
const cors = require("cors");
const axios = require("axios");
const sqlite3 = require("sqlite3").verbose();
const path = require("path");

const app = express();
const PORT = process.env.PORT || 4000;

app.use(cors());
app.use(express.json());

/* =====================
   Database (SQLite3)
===================== */

const dbPath = path.join(__dirname, "database.db");
const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    console.error("❌ SQLite connection error:", err);
  } else {
    console.log("✅ SQLite connected");
  }
});

// 商品
db.run(`
  CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT,
    price INTEGER,
    stock INTEGER
  )
`);

// 訂單（order_no 唯一）
db.run(`
  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_no TEXT UNIQUE,
    customer TEXT,
    product TEXT,
    amount INTEGER,
    created_at TEXT
  )
`);

// 匯入紀錄
db.run(`
  CREATE TABLE IF NOT EXISTS import_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source TEXT,
    added INTEGER,
    skipped INTEGER,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )
`);

/* =====================
   Utils
===================== */

function extractSheetId(url) {
  const match = url.match(/\/d\/([a-zA-Z0-9-_]+)/);
  return match ? match[1] : null;
}

async function fetchSheet(sheetUrl) {
  const sheetId = extractSheetId(sheetUrl);
  if (!sheetId) throw new Error("Invalid Google Sheet URL");

  const csvUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv`;
  const res = await axios.get(csvUrl);
  return res.data;
}

function parseCSV(csv) {
  const lines = csv.replace(/\r/g, "").split("\n").filter(Boolean);
  const headers = lines.shift().split(",");

  return lines.map(line => {
    const values = line.split(",");
    const row = {};
    headers.forEach((h, i) => {
      row[h.trim()] = values[i]?.trim() || "";
    });
    return row;
  });
}

/* =====================
   Health Check
===================== */

app.get("/", (req, res) => {
  res.send("🔥 Backend is running");
});

/* =====================
   Products API
===================== */

app.get("/api/products", (req, res) => {
  db.all("SELECT * FROM products", (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

app.post("/api/products", (req, res) => {
  const { name, price, stock } = req.body;

  db.run(
    `INSERT INTO products (name, price, stock) VALUES (?, ?, ?)`,
    [name, price || 0, stock || 0],
    err => {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ success: true });
    }
  );
});

/* =====================
   Import Preview
===================== */

app.post("/api/import-preview", async (req, res) => {
  try {
    const { sheetUrl } = req.body;
    const csv = await fetchSheet(sheetUrl);
    const rows = parseCSV(csv);
    res.json({ success: true, preview: rows.slice(0, 10) });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

/* =====================
   Import From Sheet
===================== */

app.post("/api/import-from-sheet", async (req, res) => {
  try {
    const { sheetUrl } = req.body;
    const csv = await fetchSheet(sheetUrl);
    const rows = parseCSV(csv);

    let added = 0;
    let skipped = 0;

    const insertSql = `
      INSERT OR IGNORE INTO orders
      (order_no, customer, product, amount, created_at)
      VALUES (?, ?, ?, ?, datetime('now'))
    `;

    const stmt = db.prepare(insertSql);

    rows.forEach(r => {
      if (!r.order_no || !r.customer) {
        skipped++;
        return;
      }

      stmt.run(
        [r.order_no, r.customer, r.product || "", Number(r.amount || 0)],
        function () {
          if (this.changes === 0) skipped++;
          else added++;
        }
      );
    });

    stmt.finalize(() => {
      db.run(
        `INSERT INTO import_logs (source, added, skipped) VALUES (?, ?, ?)`,
        ["google-sheet", added, skipped]
      );

      res.json({
        success: true,
        ordersAdded: added,
        skipped
      });
    });

  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Import failed" });
  }
});

/* =====================
   Import Logs
===================== */

app.get("/api/import-logs", (req, res) => {
  db.all(
    "SELECT * FROM import_logs ORDER BY created_at DESC",
    (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows);
    }
  );
});

app.delete("/api/import-logs", (req, res) => {
  db.run("DELETE FROM import_logs", err => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true });
  });
});

/* =====================
   Start Server
===================== */

app.listen(PORT, "0.0.0.0", () => {
  console.log(`🚀 Backend running on port ${PORT}`);
});
