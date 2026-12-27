const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { URL } = require("node:url");

const {
  getDb,
  saveDb,
  addTransaction,
  getUserTransactions,
  countTodayRequests,
  getLastRequestTime,
  recordUsage,
} = require("./db");
const {
  hashPassword,
  verifyPassword,
  generatePluginToken,
  createSession,
  deleteSession,
  getUserBySessionToken,
  getUserByPluginToken,
  sanitizeUser,
} = require("./auth");
const { getActiveAiInfo, generateWithNito } = require("./ai");
const { sendPasswordResetEmail } = require("./mailer");

// Carrega variáveis do arquivo .env (sem precisar de dependências externas)
const ROOT_DIR = path.basename(__dirname) === "server" ? path.join(__dirname, "..") : __dirname;

function loadEnvFile() {
  const envPath = path.join(ROOT_DIR, ".env");
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIndex = line.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    let val = line.slice(eqIndex + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

loadEnvFile();

const CONFIG = {
  port: Number(process.env.PORT) || 3000,
  aiProvider: (process.env.AI_PROVIDER || "auto").trim(),
  geminiApiKey: (process.env.GEMINI_API_KEY || "").trim(),
  geminiModel: (process.env.GEMINI_MODEL || "gemini-2.5-flash").trim(),
  deepseekApiKey: (process.env.DEEPSEEK_API_KEY || "").trim(),
  deepseekModel: (process.env.DEEPSEEK_MODEL || "deepseek-chat").trim(),
  deepseekBaseUrl: (process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com/v1").trim(),
  openrouterApiKey: (process.env.OPENROUTER_API_KEY || "").trim(),
  openrouterModel: (process.env.OPENROUTER_MODEL || "deepseek/deepseek-chat-v3-0324:free").trim(),
  openrouterBaseUrl: (process.env.OPENROUTER_BASE_URL || "https://openrouter.ai/api/v1").trim(),
  signupBonus: Math.max(0, Number(process.env.SIGNUP_BONUS_CREDITS) || 50),
  dailyReward: Math.max(1, Number(process.env.DAILY_REWARD_CREDITS) || 20),
  costPerPrompt: Math.max(1, Number(process.env.COST_PER_PROMPT) || 5),
  maxDailyRequests: Math.max(1, Number(process.env.MAX_DAILY_REQUESTS) || 20),
  cooldownSeconds: Math.max(0, Number(process.env.COOLDOWN_SECONDS) || 5),
  resendApiKey: (process.env.RESEND_API_KEY || "").trim(),
  emailFrom: (process.env.EMAIL_FROM || "").trim(),
  smtpHost: (process.env.SMTP_HOST || "").trim(),
  smtpPort: Number(process.env.SMTP_PORT) || 465,
  smtpUser: (process.env.SMTP_USER || "").trim(),
  smtpPass: (process.env.SMTP_PASS || "").trim(),
};

const RESET_CODE_TTL_MS = 15 * 60 * 1000; // 15 minutos
const RESET_RESEND_COOLDOWN_MS = 30 * 1000; // 30 segundos
const RESET_MAX_ATTEMPTS = 5;
const DEVICE_LINK_TTL_MS = 10 * 60 * 1000; // 10 minutos

function normalizeDeviceCode(raw) {
  return String(raw || "").replace(/[^0-9]/g, "");
}

function formatDeviceCode(digits) {
  const clean = normalizeDeviceCode(digits);
  if (clean.length === 6) {
    return `${clean.slice(0, 3)}-${clean.slice(3)}`;
  }
  return clean;
}

function hashResetCode(code) {
  return crypto.createHash("sha256").update(String(code)).digest("hex");
}

function maskEmail(email) {
  const [userPart, domainPart] = String(email || "").split("@");
  if (!userPart || !domainPart) return email;
  const visible = userPart.slice(0, Math.min(2, userPart.length));
  return `${visible}${"*".repeat(Math.max(2, userPart.length - visible.length))}@${domainPart}`;
}

const PUBLIC_DIR = fs.existsSync(path.join(ROOT_DIR, "public"))
  ? path.join(ROOT_DIR, "public")
  : ROOT_DIR;
const PLUGIN_FILE = fs.existsSync(path.join(ROOT_DIR, "plugin", "Nito.lua"))
  ? path.join(ROOT_DIR, "plugin", "Nito.lua")
  : path.join(ROOT_DIR, "Nito.lua");
const ALLOWED_PUBLIC_FILES = new Set(["index.html", "styles.css", "app.js"]);
const DAILY_COOLDOWN_MS = 24 * 60 * 60 * 1000;
const STREAK_WINDOW_MS = 48 * 60 * 60 * 1000;

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".lua": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Plugin-Token",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error("Corpo da requisição muito grande."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (chunks.length === 0) return resolve({});
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error("JSON inválido na requisição."));
      }
    });
    req.on("error", (err) => reject(err));
  });
}

function extractBearerToken(req) {
  const auth = req.headers["authorization"] || "";
  if (auth.toLowerCase().startsWith("bearer ")) {
    return auth.slice(7).trim();
  }
  return "";
}

function extractPluginToken(req) {
  const headerToken = req.headers["x-plugin-token"];
  if (typeof headerToken === "string" && headerToken.trim()) {
    return headerToken.trim();
  }
  return extractBearerToken(req);
}

function getDailyClaimInfo(user) {
  const now = Date.now();
  const lastMs = user.lastDailyClaimAt ? new Date(user.lastDailyClaimAt).getTime() : 0;
  const elapsed = now - lastMs;
  const canClaimDaily = !lastMs || elapsed >= DAILY_COOLDOWN_MS;
  const nextClaimAt = canClaimDaily ? null : new Date(lastMs + DAILY_COOLDOWN_MS).toISOString();

  const willContinueStreak = lastMs && elapsed <= STREAK_WINDOW_MS;
  const nextStreak = canClaimDaily
    ? willContinueStreak
      ? (user.dailyStreak || 0) + 1
      : 1
    : user.dailyStreak || 0;
  const nextRewardAmount =
    CONFIG.dailyReward + Math.min(Math.max(0, nextStreak - 1) * 5, 25);

  return {
    canClaimDaily,
    nextClaimAt,
    nextRewardAmount,
    dailyStreak: user.dailyStreak || 0,
  };
}

function buildUserPayload(user) {
  const usedToday = countTodayRequests(user.id);
  const daily = getDailyClaimInfo(user);
  const aiInfo = getActiveAiInfo(CONFIG);
  return sanitizeUser(user, {
    usedToday,
    maxDailyRequests: CONFIG.maxDailyRequests,
    costPerPrompt: CONFIG.costPerPrompt,
    aiMode: aiInfo.provider,
    aiLabel: aiInfo.label,
    ...daily,
  });
}

async function handleAiGeneration(user, prompt, source) {
  const cleanPrompt = typeof prompt === "string" ? prompt.trim() : "";
  if (cleanPrompt.length < 3) {
    return { status: 400, body: { error: "Escreva um pedido com pelo menos 3 caracteres." } };
  }
  if (cleanPrompt.length > 600) {
    return { status: 400, body: { error: "O pedido deve ter no máximo 600 caracteres." } };
  }

  // 1. Limite de cooldown (anti-spam)
  const lastReqMs = getLastRequestTime(user.id);
  const diffSec = (Date.now() - lastReqMs) / 1000;
  if (lastReqMs > 0 && diffSec < CONFIG.cooldownSeconds) {
    const wait = Math.ceil(CONFIG.cooldownSeconds - diffSec);
    return {
      status: 429,
      body: { error: `Aguarde ${wait}s antes de enviar outro pedido para a IA.` },
    };
  }

  // 2. Limite diário de requisições
  const usedToday = countTodayRequests(user.id);
  if (usedToday >= CONFIG.maxDailyRequests) {
    return {
      status: 429,
      body: {
        error: `Você atingiu o limite diário de ${CONFIG.maxDailyRequests} pedidos. Volte amanhã!`,
        usedToday,
        maxDailyRequests: CONFIG.maxDailyRequests,
      },
    };
  }

  // 3. Limite de créditos
  if (user.credits < CONFIG.costPerPrompt) {
    return {
      status: 402,
      body: {
        error: `Créditos insuficientes! Você tem ${user.credits}, mas cada geração custa ${CONFIG.costPerPrompt}. Acesse o site para resgatar seu bônus diário.`,
        creditsRemaining: user.credits,
        costPerPrompt: CONFIG.costPerPrompt,
      },
    };
  }

  // 4. Chama o Agente Nito (Gemini, DeepSeek, OpenRouter ou Modo Demo)
  try {
    const { mode, label, plan } = await generateWithNito(cleanPrompt, CONFIG);

    // Deduz créditos somente após sucesso
    user.credits -= CONFIG.costPerPrompt;
    saveDb();

    addTransaction(
      user.id,
      -CONFIG.costPerPrompt,
      "ai_usage",
      `Nito (${source === "plugin" ? "Roblox Studio" : "Site"}): ${cleanPrompt.slice(0, 60)}`
    );
    recordUsage(user.id, cleanPrompt, source, mode);

    return {
      status: 200,
      body: {
        ok: true,
        mode,
        aiLabel: label,
        creditsSpent: CONFIG.costPerPrompt,
        creditsRemaining: user.credits,
        usedToday: usedToday + 1,
        maxDailyRequests: CONFIG.maxDailyRequests,
        plan,
      },
    };
  } catch (err) {
    console.error("[AI] Erro ao gerar resposta:", err.message);
    return {
      status: 502,
      body: {
        error: `Falha ao consultar a IA (nenhum crédito foi cobrado): ${err.message}`,
      },
    };
  }
}

function serveStaticFile(res, filePath, extraHeaders = {}) {
  if (!fs.existsSync(filePath)) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Arquivo não encontrado.");
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || "application/octet-stream";
  const content = fs.readFileSync(filePath);
  res.writeHead(200, {
    "Content-Type": contentType,
    ...extraHeaders,
  });
  res.end(content);
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === "OPTIONS") {
      res.writeHead(204, {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Plugin-Token",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      });
      res.end();
      return;
    }

    const parsedUrl = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    const pathname = parsedUrl.pathname;

    // --- ROTAS DE API ---

    if (req.method === "GET" && pathname === "/health") {
      return sendJson(res, 200, { ok: true, app: "Nito AI", ai: getActiveAiInfo(CONFIG).label });
    }

    if (req.method === "GET" && pathname === "/api/config") {
      const aiInfo = getActiveAiInfo(CONFIG);
      return sendJson(res, 200, {
        appName: "Nito",
        aiMode: aiInfo.provider,
        aiLabel: aiInfo.label,
        geminiModel: CONFIG.geminiModel,
        signupBonus: CONFIG.signupBonus,
        dailyReward: CONFIG.dailyReward,
        costPerPrompt: CONFIG.costPerPrompt,
        maxDailyRequests: CONFIG.maxDailyRequests,
        cooldownSeconds: CONFIG.cooldownSeconds,
      });
    }

    if (req.method === "GET" && pathname === "/api/plugin-source") {
      if (!fs.existsSync(PLUGIN_FILE)) {
        return sendJson(res, 404, { error: "Arquivo do plugin não encontrado." });
      }
      const source = fs.readFileSync(PLUGIN_FILE, "utf8");
      return sendJson(res, 200, { filename: "Nito.lua", source });
    }

    if (req.method === "GET" && (pathname === "/download/Nito.lua" || pathname === "/download/RobloxAIPlugin.lua")) {
      return serveStaticFile(res, PLUGIN_FILE, {
        "Content-Disposition": 'attachment; filename="Nito.lua"',
      });
    }

    // Cadastro
    if (req.method === "POST" && pathname === "/api/auth/register") {
      const body = await readJsonBody(req);
      const username = String(body.username || "").trim();
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");

      if (!/^[a-zA-Z0-9_]{3,24}$/.test(username)) {
        return sendJson(res, 400, {
          error: "Nome de usuário deve ter 3 a 24 caracteres (apenas letras, números e _).",
        });
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return sendJson(res, 400, { error: "Digite um e-mail válido." });
      }
      if (password.length < 6) {
        return sendJson(res, 400, { error: "A senha deve ter pelo menos 6 caracteres." });
      }

      const db = getDb();
      const exists = db.users.find(
        (u) => u.email === email || u.username.toLowerCase() === username.toLowerCase()
      );
      if (exists) {
        return sendJson(res, 409, { error: "E-mail ou nome de usuário já cadastrado." });
      }

      const newUser = {
        id: crypto.randomUUID(),
        username,
        email,
        passwordHash: hashPassword(password),
        credits: CONFIG.signupBonus,
        pluginToken: generatePluginToken(),
        dailyStreak: 0,
        lastDailyClaimAt: null,
        createdAt: new Date().toISOString(),
      };

      db.users.push(newUser);
      saveDb();

      addTransaction(
        newUser.id,
        CONFIG.signupBonus,
        "signup_bonus",
        "Bônus de boas-vindas ao criar conta"
      );

      const sessionToken = createSession(newUser.id);
      return sendJson(res, 201, {
        sessionToken,
        user: buildUserPayload(newUser),
        transactions: getUserTransactions(newUser.id),
      });
    }

    // Login
    if (req.method === "POST" && pathname === "/api/auth/login") {
      const body = await readJsonBody(req);
      const login = String(body.login || body.email || "").trim().toLowerCase();
      const password = String(body.password || "");

      if (!login || !password) {
        return sendJson(res, 400, { error: "Preencha usuário/e-mail e senha." });
      }

      const db = getDb();
      const user = db.users.find(
        (u) => u.email === login || u.username.toLowerCase() === login
      );
      if (!user || !verifyPassword(password, user.passwordHash)) {
        return sendJson(res, 401, { error: "Usuário/e-mail ou senha incorretos." });
      }

      const sessionToken = createSession(user.id);
      return sendJson(res, 200, {
        sessionToken,
        user: buildUserPayload(user),
        transactions: getUserTransactions(user.id),
      });
    }

    // Logout
    if (req.method === "POST" && pathname === "/api/auth/logout") {
      const token = extractBearerToken(req);
      if (token) deleteSession(token);
      return sendJson(res, 200, { ok: true });
    }

    // Esqueci minha senha — envia código de 6 dígitos por e-mail
    if (req.method === "POST" && pathname === "/api/auth/forgot-password") {
      const body = await readJsonBody(req);
      const identifier = String(body.email || body.login || "").trim().toLowerCase();
      if (!identifier) {
        return sendJson(res, 400, { error: "Digite o e-mail ou nome de usuário da sua conta." });
      }

      const db = getDb();
      const user = db.users.find(
        (u) => u.email === identifier || u.username.toLowerCase() === identifier
      );

      if (!user) {
        return sendJson(res, 404, {
          error: "Nenhuma conta encontrada com esse e-mail ou nome de usuário.",
        });
      }

      const now = Date.now();
      db.passwordResets = (db.passwordResets || []).filter((r) => r.expiresAt > now);
      const existing = db.passwordResets.find((r) => r.userId === user.id);
      if (existing && now - existing.createdAt < RESET_RESEND_COOLDOWN_MS) {
        const wait = Math.ceil((RESET_RESEND_COOLDOWN_MS - (now - existing.createdAt)) / 1000);
        return sendJson(res, 429, {
          error: `Aguarde ${wait}s antes de solicitar um novo código.`,
        });
      }

      const code = String(crypto.randomInt(100000, 1000000));
      db.passwordResets = db.passwordResets.filter((r) => r.userId !== user.id);
      db.passwordResets.push({
        id: crypto.randomUUID(),
        userId: user.id,
        email: user.email,
        codeHash: hashResetCode(code),
        attempts: 0,
        createdAt: now,
        expiresAt: now + RESET_CODE_TTL_MS,
      });
      saveDb();

      try {
        const mailResult = await sendPasswordResetEmail({
          to: user.email,
          username: user.username,
          code,
          config: CONFIG,
        });

        const responsePayload = {
          ok: true,
          maskedEmail: maskEmail(user.email),
          emailMode: mailResult.mode,
          expiresInMinutes: 15,
          message:
            mailResult.mode === "email_sent"
              ? `Enviamos um código de 6 dígitos para ${maskEmail(user.email)}. Verifique sua caixa de entrada e o spam!`
              : `Código de 6 dígitos gerado para ${maskEmail(user.email)} (Modo Teste Local — veja o e-mail simulado abaixo).`,
        };

        // Apenas em modo local sem SMTP/Resend configurado devolvemos a prévia do e-mail
        if (mailResult.mode === "local_preview") {
          responsePayload.localInboxPreview = {
            to: user.email,
            subject: mailResult.subject,
            code: mailResult.previewCode,
            body: mailResult.previewText,
          };
        }

        return sendJson(res, 200, responsePayload);
      } catch (err) {
        console.error("[MAIL] Erro ao enviar código de recuperação:", err.message);
        return sendJson(res, 502, {
          error: `Não foi possível enviar o e-mail de recuperação: ${err.message}`,
        });
      }
    }

    // Redefinir senha usando o código de 6 dígitos
    if (req.method === "POST" && pathname === "/api/auth/reset-password") {
      const body = await readJsonBody(req);
      const identifier = String(body.email || body.login || "").trim().toLowerCase();
      const code = String(body.code || "").replace(/\s+/g, "");
      const newPassword = String(body.newPassword || "");

      if (!identifier) {
        return sendJson(res, 400, { error: "Informe o e-mail ou nome de usuário." });
      }
      if (!/^\d{6}$/.test(code)) {
        return sendJson(res, 400, { error: "Digite o código numérico de 6 dígitos." });
      }
      if (newPassword.length < 6) {
        return sendJson(res, 400, { error: "A nova senha deve ter pelo menos 6 caracteres." });
      }

      const db = getDb();
      const user = db.users.find(
        (u) => u.email === identifier || u.username.toLowerCase() === identifier
      );
      if (!user) {
        return sendJson(res, 404, { error: "Conta não encontrada." });
      }

      const now = Date.now();
      db.passwordResets = (db.passwordResets || []).filter((r) => r.expiresAt > now);
      const resetRec = db.passwordResets.find((r) => r.userId === user.id);
      if (!resetRec) {
        return sendJson(res, 400, {
          error: "Código expirado ou inexistente. Solicite um novo código.",
        });
      }

      if (resetRec.attempts >= RESET_MAX_ATTEMPTS) {
        db.passwordResets = db.passwordResets.filter((r) => r.userId !== user.id);
        saveDb();
        return sendJson(res, 429, {
          error: "Muitas tentativas incorretas. Solicite um novo código.",
        });
      }

      const providedBuf = Buffer.from(hashResetCode(code), "hex");
      const storedBuf = Buffer.from(resetRec.codeHash, "hex");
      const isMatch =
        providedBuf.length === storedBuf.length &&
        crypto.timingSafeEqual(providedBuf, storedBuf);

      if (!isMatch) {
        resetRec.attempts += 1;
        saveDb();
        const remaining = Math.max(0, RESET_MAX_ATTEMPTS - resetRec.attempts);
        return sendJson(res, 400, {
          error:
            remaining > 0
              ? `Código incorreto. Você ainda tem ${remaining} tentativa(s).`
              : "Código incorreto. Solicite um novo código.",
        });
      }

      // Código válido! Atualiza senha, invalida sessões antigas e faz login automático
      user.passwordHash = hashPassword(newPassword);
      db.passwordResets = db.passwordResets.filter((r) => r.userId !== user.id);
      db.sessions = db.sessions.filter((s) => s.userId !== user.id);
      saveDb();

      const sessionToken = createSession(user.id);
      return sendJson(res, 200, {
        ok: true,
        message: "Senha alterada com sucesso! Você já entrou na sua conta.",
        sessionToken,
        user: buildUserPayload(user),
        transactions: getUserTransactions(user.id),
      });
    }

    // Perfil da conta logada no site
    if (req.method === "GET" && pathname === "/api/me") {
      const user = getUserBySessionToken(extractBearerToken(req));
      if (!user) return sendJson(res, 401, { error: "Sessão expirada. Faça login novamente." });
      return sendJson(res, 200, {
        user: buildUserPayload(user),
        transactions: getUserTransactions(user.id),
      });
    }

    // Resgate diário de créditos
    if (req.method === "POST" && pathname === "/api/credits/claim-daily") {
      const user = getUserBySessionToken(extractBearerToken(req));
      if (!user) return sendJson(res, 401, { error: "Faça login para resgatar créditos." });

      const daily = getDailyClaimInfo(user);
      if (!daily.canClaimDaily) {
        return sendJson(res, 429, {
          error: "Você já resgatou seus créditos diários! Volte quando o cronômetro zerar.",
          nextClaimAt: daily.nextClaimAt,
        });
      }

      const now = Date.now();
      const lastMs = user.lastDailyClaimAt ? new Date(user.lastDailyClaimAt).getTime() : 0;
      const continued = lastMs && now - lastMs <= STREAK_WINDOW_MS;
      user.dailyStreak = continued ? (user.dailyStreak || 0) + 1 : 1;
      user.lastDailyClaimAt = new Date(now).toISOString();

      const reward = CONFIG.dailyReward + Math.min((user.dailyStreak - 1) * 5, 25);
      user.credits += reward;
      saveDb();

      addTransaction(
        user.id,
        reward,
        "daily_reward",
        `Resgate diário (sequência: ${user.dailyStreak} dia${user.dailyStreak > 1 ? "s" : ""})`
      );

      return sendJson(res, 200, {
        ok: true,
        reward,
        streak: user.dailyStreak,
        user: buildUserPayload(user),
        transactions: getUserTransactions(user.id),
      });
    }

    // Regenerar Token do Plugin
    if (req.method === "POST" && pathname === "/api/token/regenerate") {
      const user = getUserBySessionToken(extractBearerToken(req));
      if (!user) return sendJson(res, 401, { error: "Não autenticado." });

      user.pluginToken = generatePluginToken();
      saveDb();

      return sendJson(res, 200, {
        ok: true,
        pluginToken: user.pluginToken,
        user: buildUserPayload(user),
      });
    }

    // Aprovar código gerado pelo plugin Nito no Roblox Studio (estilo RoCode)
    if (req.method === "POST" && pathname === "/api/device/approve") {
      const user = getUserBySessionToken(extractBearerToken(req));
      if (!user) return sendJson(res, 401, { error: "Faça login no site para conectar o plugin." });

      const body = await readJsonBody(req);
      const codeDigits = normalizeDeviceCode(body.code);
      if (codeDigits.length !== 6) {
        return sendJson(res, 400, {
          error: "Digite o código de 6 dígitos que apareceu no plugin Nito (ex: 482-915).",
        });
      }

      const db = getDb();
      const now = Date.now();
      db.deviceLinks = (db.deviceLinks || []).filter((d) => d.expiresAt > now);
      const link = db.deviceLinks.find(
        (d) => d.code === codeDigits && d.status === "pending"
      );

      if (!link) {
        return sendJson(res, 404, {
          error: "Código inválido ou expirado. Clique em 'Gerar Código' novamente no Roblox Studio.",
        });
      }

      link.status = "approved";
      link.userId = user.id;
      link.approvedAt = now;
      saveDb();

      return sendJson(res, 200, {
        ok: true,
        message: `Plugin Nito vinculado à conta @${user.username}! Pode voltar para o Roblox Studio.`,
      });
    }

    // Testar IA pelo site
    if (req.method === "POST" && pathname === "/api/web/generate") {
      const user = getUserBySessionToken(extractBearerToken(req));
      if (!user) return sendJson(res, 401, { error: "Faça login para usar a IA." });

      const body = await readJsonBody(req);
      const result = await handleAiGeneration(user, body.prompt, "web");
      if (result.status === 200) {
        result.body.user = buildUserPayload(user);
        result.body.transactions = getUserTransactions(user.id);
      }
      return sendJson(res, result.status, result.body);
    }

    // --- ROTAS DO PLUGIN DO ROBLOX STUDIO ---

    // Passo 1 do pareamento estilo RoCode: plugin pede um código de 6 dígitos
    if (req.method === "POST" && pathname === "/api/plugin/device/start") {
      const db = getDb();
      const now = Date.now();
      db.deviceLinks = (db.deviceLinks || []).filter((d) => d.expiresAt > now);

      let codeDigits = "";
      for (let i = 0; i < 10; i++) {
        const candidate = String(crypto.randomInt(100000, 1000000));
        if (!db.deviceLinks.some((d) => d.code === candidate)) {
          codeDigits = candidate;
          break;
        }
      }
      if (!codeDigits) {
        codeDigits = String(crypto.randomInt(100000, 1000000));
      }

      const deviceSecret = crypto.randomBytes(24).toString("hex");
      db.deviceLinks.push({
        code: codeDigits,
        deviceSecret,
        status: "pending",
        userId: null,
        createdAt: now,
        expiresAt: now + DEVICE_LINK_TTL_MS,
      });
      if (db.deviceLinks.length > 500) {
        db.deviceLinks = db.deviceLinks.slice(-500);
      }
      saveDb();

      return sendJson(res, 200, {
        ok: true,
        code: formatDeviceCode(codeDigits),
        deviceSecret,
        expiresInSeconds: Math.floor(DEVICE_LINK_TTL_MS / 1000),
      });
    }

    // Passo 2 do pareamento: plugin consulta se o usuário já digitou o código no site
    if (req.method === "POST" && pathname === "/api/plugin/device/poll") {
      const body = await readJsonBody(req);
      const codeDigits = normalizeDeviceCode(body.code);
      const deviceSecret = String(body.deviceSecret || "").trim();

      if (codeDigits.length !== 6 || !deviceSecret) {
        return sendJson(res, 400, { error: "Código ou segredo inválido." });
      }

      const db = getDb();
      const now = Date.now();
      db.deviceLinks = (db.deviceLinks || []).filter((d) => d.expiresAt > now);

      const link = db.deviceLinks.find(
        (d) => d.code === codeDigits && d.deviceSecret === deviceSecret
      );
      if (!link) {
        saveDb();
        return sendJson(res, 200, { ok: true, status: "expired" });
      }

      if (link.status !== "approved" || !link.userId) {
        return sendJson(res, 200, { ok: true, status: "pending" });
      }

      const user = db.users.find((u) => u.id === link.userId);
      // Consome o código (uso único)
      db.deviceLinks = db.deviceLinks.filter((d) => d !== link);
      saveDb();

      if (!user) {
        return sendJson(res, 200, { ok: true, status: "expired" });
      }

      const aiInfo = getActiveAiInfo(CONFIG);
      return sendJson(res, 200, {
        ok: true,
        status: "approved",
        pluginToken: user.pluginToken,
        username: user.username,
        credits: user.credits,
        usedToday: countTodayRequests(user.id),
        maxDailyRequests: CONFIG.maxDailyRequests,
        costPerPrompt: CONFIG.costPerPrompt,
        aiMode: aiInfo.provider,
        aiLabel: aiInfo.label,
      });
    }

    if (req.method === "GET" && pathname === "/api/plugin/me") {
      const user = getUserByPluginToken(extractPluginToken(req));
      if (!user) {
        return sendJson(res, 401, {
          error: "Token inválido! Copie seu Token no painel do site do Nito.",
        });
      }
      const aiInfo = getActiveAiInfo(CONFIG);
      return sendJson(res, 200, {
        ok: true,
        username: user.username,
        credits: user.credits,
        usedToday: countTodayRequests(user.id),
        maxDailyRequests: CONFIG.maxDailyRequests,
        costPerPrompt: CONFIG.costPerPrompt,
        aiMode: aiInfo.provider,
        aiLabel: aiInfo.label,
      });
    }

    if (req.method === "POST" && pathname === "/api/plugin/generate") {
      const user = getUserByPluginToken(extractPluginToken(req));
      if (!user) {
        return sendJson(res, 401, {
          error: "Token do plugin inválido ou revogado. Pegue o token atualizado no site.",
        });
      }
      const body = await readJsonBody(req);
      const result = await handleAiGeneration(user, body.prompt, "plugin");
      return sendJson(res, result.status, result.body);
    }

    // --- ARQUIVOS ESTÁTICOS DO SITE ---

    if (req.method === "GET") {
      const safeRel = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
      if (ALLOWED_PUBLIC_FILES.has(safeRel)) {
        const resolved = path.resolve(PUBLIC_DIR, safeRel);
        if (resolved.startsWith(path.resolve(PUBLIC_DIR)) && fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
          return serveStaticFile(res, resolved);
        }
      }
      // Fallback SPA
      return serveStaticFile(res, path.join(PUBLIC_DIR, "index.html"));
    }

    sendJson(res, 404, { error: "Rota não encontrada." });
  } catch (err) {
    console.error("[SERVER] Erro interno:", err);
    sendJson(res, 500, { error: err.message || "Erro interno no servidor." });
  }
});

server.listen(CONFIG.port, () => {
  const aiInfo = getActiveAiInfo(CONFIG);
  console.log("==================================================");
  console.log("  Nito AI — Site de Créditos + Plugin Roblox IA   ");
  console.log("==================================================");
  console.log(`  Site rodando em:  http://localhost:${CONFIG.port}`);
  console.log(`  Motor de IA:      ${aiInfo.label}`);
  console.log(
    `  Regras:           +${CONFIG.signupBonus} cadastro | +${CONFIG.dailyReward}/dia | -${CONFIG.costPerPrompt}/uso | max ${CONFIG.maxDailyRequests}/dia`
  );
  console.log("==================================================");
});
