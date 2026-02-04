const Database = require("better-sqlite3");

// 建立 / 讀取資料庫檔
const db = new Database("database.db");

// 商品表
db.prepare(`
  CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT,
    price INTEGER,
    stock INTEGER
  )
`).run();

// 訂單表
db.prepare(`
  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer TEXT,
    total INTEGER,
    created_at TEXT
  )
`).run();

// 匯入 / 操作紀錄
db.prepare(`
  CREATE TABLE IF NOT EXISTS import_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp TEXT,
    user TEXT,
    action TEXT
  )
`).run();

module.exports = db;
