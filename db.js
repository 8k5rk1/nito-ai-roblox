const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const BASE_DIR = path.basename(__dirname) === "server" ? path.join(__dirname, "..") : __dirname;
const DATA_DIR = path.join(BASE_DIR, "data");
const DB_FILE = path.join(DATA_DIR, "db.json");

function createEmptyDb() {
  return {
    users: [],
    sessions: [],
    transactions: [],
    usageLogs: [],
    passwordResets: [],
    deviceLinks: [],
  };
}

let dbCache = null;

function ensureLoaded() {
  if (dbCache) return dbCache;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DB_FILE)) {
    dbCache = createEmptyDb();
    saveDb();
    return dbCache;
  }
  try {
    const raw = fs.readFileSync(DB_FILE, "utf8");
    const parsed = JSON.parse(raw);
    dbCache = {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
      transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
      usageLogs: Array.isArray(parsed.usageLogs) ? parsed.usageLogs : [],
      passwordResets: Array.isArray(parsed.passwordResets) ? parsed.passwordResets : [],
      deviceLinks: Array.isArray(parsed.deviceLinks) ? parsed.deviceLinks : [],
    };
  } catch (err) {
    console.error("[DB] Falha ao ler db.json, criando backup e reiniciando:", err.message);
    const backup = path.join(DATA_DIR, `db.corrupt.${Date.now()}.json`);
    try {
      fs.copyFileSync(DB_FILE, backup);
    } catch {}
    dbCache = createEmptyDb();
    saveDb();
  }
  return dbCache;
}

function saveDb() {
  if (!dbCache) return;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tempFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tempFile, JSON.stringify(dbCache, null, 2), "utf8");
  fs.renameSync(tempFile, DB_FILE);
}

function getDb() {
  return ensureLoaded();
}

function getTodayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function addTransaction(userId, amount, type, description) {
  const db = getDb();
  const tx = {
    id: crypto.randomUUID(),
    userId,
    amount,
    type, // 'signup_bonus' | 'daily_reward' | 'ai_usage' | 'refund'
    description,
    createdAt: new Date().toISOString(),
  };
  db.transactions.unshift(tx);
  // Manter no máximo 2000 transações no arquivo local
  if (db.transactions.length > 2000) {
    db.transactions.length = 2000;
  }
  saveDb();
  return tx;
}

function getUserTransactions(userId, limit = 25) {
  const db = getDb();
  return db.transactions.filter((t) => t.userId === userId).slice(0, limit);
}

function countTodayRequests(userId) {
  const db = getDb();
  const today = getTodayKey();
  return db.usageLogs.filter((u) => u.userId === userId && u.dayKey === today).length;
}

function getLastRequestTime(userId) {
  const db = getDb();
  const last = db.usageLogs.find((u) => u.userId === userId);
  return last ? new Date(last.createdAt).getTime() : 0;
}

function recordUsage(userId, prompt, source, mode) {
  const db = getDb();
  const entry = {
    id: crypto.randomUUID(),
    userId,
    prompt: String(prompt).slice(0, 200),
    source, // 'plugin' | 'web'
    mode, // 'gemini' | 'demo'
    dayKey: getTodayKey(),
    createdAt: new Date().toISOString(),
  };
  db.usageLogs.unshift(entry);
  if (db.usageLogs.length > 3000) {
    db.usageLogs.length = 3000;
  }
  saveDb();
  return entry;
}

module.exports = {
  getDb,
  saveDb,
  getTodayKey,
  addTransaction,
  getUserTransactions,
  countTodayRequests,
  getLastRequestTime,
  recordUsage,
};
