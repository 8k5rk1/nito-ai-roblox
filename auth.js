const crypto = require("node:crypto");
const { getDb, saveDb } = require("./db");

const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 dias

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(":")) return false;
  const [salt, keyHex] = storedHash.split(":");
  const keyBuf = Buffer.from(keyHex, "hex");
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

function generatePluginToken() {
  return `nito_ai_${crypto.randomBytes(20).toString("hex")}`;
}

function createSession(userId) {
  const db = getDb();
  const token = crypto.randomBytes(32).toString("hex");
  const now = Date.now();
  // Remove sessões expiradas
  db.sessions = db.sessions.filter((s) => s.expiresAt > now);
  db.sessions.push({
    token,
    userId,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
  });
  saveDb();
  return token;
}

function deleteSession(token) {
  const db = getDb();
  db.sessions = db.sessions.filter((s) => s.token !== token);
  saveDb();
}

function getUserBySessionToken(token) {
  if (!token) return null;
  const db = getDb();
  const now = Date.now();
  const session = db.sessions.find((s) => s.token === token && s.expiresAt > now);
  if (!session) return null;
  return db.users.find((u) => u.id === session.userId) || null;
}

function getUserByPluginToken(pluginToken) {
  if (!pluginToken) return null;
  const db = getDb();
  return db.users.find((u) => u.pluginToken === pluginToken.trim()) || null;
}

function sanitizeUser(user, stats = {}) {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    credits: user.credits,
    pluginToken: user.pluginToken,
    dailyStreak: user.dailyStreak || 0,
    lastDailyClaimAt: user.lastDailyClaimAt || null,
    createdAt: user.createdAt,
    ...stats,
  };
}

module.exports = {
  hashPassword,
  verifyPassword,
  generatePluginToken,
  createSession,
  deleteSession,
  getUserBySessionToken,
  getUserByPluginToken,
  sanitizeUser,
};
