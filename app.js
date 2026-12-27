const SESSION_KEY = "studioai_session_token";

let currentUser = null;
let countdownTimer = null;

const $ = (id) => document.getElementById(id);

function getSessionToken() {
  return localStorage.getItem(SESSION_KEY) || "";
}

function setSessionToken(token) {
  if (token) {
    localStorage.setItem(SESSION_KEY, token);
  } else {
    localStorage.removeItem(SESSION_KEY);
  }
}

async function api(path, options = {}) {
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
  };
  const token = getSessionToken();
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  const res = await fetch(path, {
    ...options,
    headers,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Erro HTTP ${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

function showAlert(elementId, message, type = "error") {
  const el = $(elementId);
  el.textContent = message;
  el.className = `alert alert-${type}`;
  el.classList.remove("hidden");
}

function hideAlert(elementId) {
  const el = $(elementId);
  el.classList.add("hidden");
}

function formatDate(iso) {
  try {
    return new Date(iso).toLocaleString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function formatDuration(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, "0")}h ${String(m).padStart(2, "0")}m ${String(s).padStart(2, "0")}s`;
}

function updateAiBadge(aiMode, aiLabel) {
  const badge = $("aiModeBadge");
  if (aiMode && aiMode !== "demo") {
    badge.textContent = `IA Ativa: ${aiLabel || aiMode}`;
    badge.className = "badge badge-gemini";
  } else {
    badge.textContent = "Modo Demonstração (sem chave de IA no .env)";
    badge.className = "badge badge-demo";
  }
}

function renderTransactions(transactions) {
  const list = $("txList");
  if (!transactions || transactions.length === 0) {
    list.innerHTML = '<div class="empty-state">Nenhuma movimentação ainda.</div>';
    return;
  }
  list.innerHTML = "";
  for (const tx of transactions) {
    const item = document.createElement("div");
    item.className = "tx-item";

    const left = document.createElement("div");
    const desc = document.createElement("div");
    desc.className = "tx-desc";
    desc.textContent = tx.description;
    const date = document.createElement("div");
    date.className = "tx-date";
    date.textContent = formatDate(tx.createdAt);
    left.appendChild(desc);
    left.appendChild(date);

    const amount = document.createElement("div");
    amount.className = `tx-amount ${tx.amount >= 0 ? "tx-pos" : "tx-neg"}`;
    amount.textContent = `${tx.amount >= 0 ? "+" : ""}${tx.amount}`;

    item.appendChild(left);
    item.appendChild(amount);
    list.appendChild(item);
  }
}

function updateDailyCountdown(user) {
  if (countdownTimer) {
    clearInterval(countdownTimer);
    countdownTimer = null;
  }

  const btn = $("claimDailyBtn");
  const label = $("dailyCountdown");

  const tick = () => {
    if (!user.nextClaimAt || user.canClaimDaily) {
      btn.disabled = false;
      btn.textContent = "Resgatar Agora";
      label.textContent = "Disponível para resgate!";
      return;
    }
    const remaining = new Date(user.nextClaimAt).getTime() - Date.now();
    if (remaining <= 0) {
      user.canClaimDaily = true;
      user.nextClaimAt = null;
      btn.disabled = false;
      btn.textContent = "Resgatar Agora";
      label.textContent = "Disponível para resgate!";
      clearInterval(countdownTimer);
      countdownTimer = null;
      return;
    }
    btn.disabled = true;
    btn.textContent = "Já resgatado";
    label.textContent = `Próximo resgate em ${formatDuration(remaining)}`;
  };

  tick();
  if (!user.canClaimDaily && user.nextClaimAt) {
    countdownTimer = setInterval(tick, 1000);
  }
}

function renderDashboard(user, transactions) {
  currentUser = user;
  $("authSection").classList.add("hidden");
  $("dashboardSection").classList.remove("hidden");
  $("userHeader").classList.remove("hidden");
  $("headerUsername").textContent = `@${user.username}`;

  updateAiBadge(user.aiMode, user.aiLabel);

  $("creditsValue").textContent = user.credits;
  $("costPerPromptLabel").textContent = user.costPerPrompt;
  const costSpan = $("btnCostLabel");
  if (costSpan) {
    costSpan.textContent = user.costPerPrompt;
  }

  $("dailyUsageValue").textContent = `${user.usedToday} / ${user.maxDailyRequests}`;
  const pct = Math.min(100, Math.round((user.usedToday / user.maxDailyRequests) * 100));
  $("dailyUsageBar").style.width = `${pct}%`;

  $("nextRewardLabel").textContent = `+${user.nextRewardAmount} créditos`;
  $("streakValue").textContent = user.dailyStreak || 0;
  updateDailyCountdown(user);

  $("serverUrlInput").value = window.location.origin;
  $("pluginTokenInput").value = user.pluginToken;

  if (transactions) {
    renderTransactions(transactions);
  }
}

function showAuth() {
  currentUser = null;
  if (countdownTimer) clearInterval(countdownTimer);
  $("dashboardSection").classList.add("hidden");
  $("userHeader").classList.add("hidden");
  $("authSection").classList.remove("hidden");
}

// Alternar abas Login / Cadastro / Esqueci minha senha
let pendingResetIdentifier = "";

function openLoginTab() {
  $("tabLogin").classList.add("active");
  $("tabRegister").classList.remove("active");
  $("loginForm").classList.remove("hidden");
  $("registerForm").classList.add("hidden");
  $("forgotPanel").classList.add("hidden");
  hideAlert("authMessage");
}

function openRegisterTab() {
  $("tabRegister").classList.add("active");
  $("tabLogin").classList.remove("active");
  $("registerForm").classList.remove("hidden");
  $("loginForm").classList.add("hidden");
  $("forgotPanel").classList.add("hidden");
  hideAlert("authMessage");
}

function openForgotPanel() {
  $("loginForm").classList.add("hidden");
  $("registerForm").classList.add("hidden");
  $("forgotPanel").classList.remove("hidden");
  $("forgotRequestForm").classList.remove("hidden");
  $("resetPasswordForm").classList.add("hidden");
  $("localEmailPreview").classList.add("hidden");
  const typedLogin = $("loginIdentifier").value.trim();
  if (typedLogin && !$("forgotIdentifier").value.trim()) {
    $("forgotIdentifier").value = typedLogin;
  }
  hideAlert("authMessage");
}

$("tabLogin").addEventListener("click", openLoginTab);
$("tabRegister").addEventListener("click", openRegisterTab);
$("openForgotBtn").addEventListener("click", openForgotPanel);
$("backToLoginBtn").addEventListener("click", openLoginTab);

async function requestResetCode(identifier) {
  hideAlert("authMessage");
  const sendBtn = $("sendCodeBtn");
  const resendBtn = $("resendCodeBtn");
  sendBtn.disabled = true;
  resendBtn.disabled = true;
  try {
    const data = await api("/api/auth/forgot-password", {
      method: "POST",
      body: JSON.stringify({ email: identifier }),
    });
    pendingResetIdentifier = identifier;
    $("forgotRequestForm").classList.add("hidden");
    $("resetPasswordForm").classList.remove("hidden");
    $("resetCodeInput").value = "";
    $("resetNewPassword").value = "";
    $("resetConfirmPassword").value = "";

    if (data.localInboxPreview) {
      $("localEmailPreview").classList.remove("hidden");
      $("localEmailTo").textContent = `Para: ${data.localInboxPreview.to} • Assunto: ${data.localInboxPreview.subject}`;
      $("localEmailCode").textContent = data.localInboxPreview.code;
    } else {
      $("localEmailPreview").classList.add("hidden");
    }

    showAlert("authMessage", data.message, "success");
    $("resetCodeInput").focus();
  } catch (err) {
    showAlert("authMessage", err.message, "error");
  } finally {
    sendBtn.disabled = false;
    resendBtn.disabled = false;
  }
}

$("forgotRequestForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const identifier = $("forgotIdentifier").value.trim();
  if (!identifier) return;
  await requestResetCode(identifier);
});

$("resendCodeBtn").addEventListener("click", async () => {
  if (!pendingResetIdentifier) return;
  await requestResetCode(pendingResetIdentifier);
});

$("fillCodeBtn").addEventListener("click", () => {
  $("resetCodeInput").value = $("localEmailCode").textContent.trim();
  $("resetNewPassword").focus();
});

$("resetPasswordForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  hideAlert("authMessage");
  const code = $("resetCodeInput").value.trim();
  const newPassword = $("resetNewPassword").value;
  const confirmPassword = $("resetConfirmPassword").value;

  if (newPassword !== confirmPassword) {
    showAlert("authMessage", "As duas senhas não conferem.", "error");
    return;
  }

  const btn = $("confirmResetBtn");
  btn.disabled = true;
  try {
    const data = await api("/api/auth/reset-password", {
      method: "POST",
      body: JSON.stringify({
        email: pendingResetIdentifier,
        code,
        newPassword,
      }),
    });
    setSessionToken(data.sessionToken);
    openLoginTab();
    renderDashboard(data.user, data.transactions);
    showAlert("dashMessage", data.message || "Senha redefinida com sucesso!", "success");
  } catch (err) {
    showAlert("authMessage", err.message, "error");
  } finally {
    btn.disabled = false;
  }
});

// Login
$("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  hideAlert("authMessage");
  try {
    const data = await api("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        login: $("loginIdentifier").value.trim(),
        password: $("loginPassword").value,
      }),
    });
    setSessionToken(data.sessionToken);
    renderDashboard(data.user, data.transactions);
  } catch (err) {
    showAlert("authMessage", err.message, "error");
  }
});

// Cadastro
$("registerForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  hideAlert("authMessage");
  try {
    const data = await api("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({
        username: $("regUsername").value.trim(),
        email: $("regEmail").value.trim(),
        password: $("regPassword").value,
      }),
    });
    setSessionToken(data.sessionToken);
    renderDashboard(data.user, data.transactions);
    showAlert("dashMessage", `Conta criada! Você ganhou ${data.user.credits} créditos de boas-vindas.`, "success");
  } catch (err) {
    showAlert("authMessage", err.message, "error");
  }
});

// Logout
$("logoutBtn").addEventListener("click", async () => {
  try {
    await api("/api/auth/logout", { method: "POST" });
  } catch {}
  setSessionToken("");
  showAuth();
});

// Resgate Diário
$("claimDailyBtn").addEventListener("click", async () => {
  hideAlert("dashMessage");
  const btn = $("claimDailyBtn");
  btn.disabled = true;
  try {
    const data = await api("/api/credits/claim-daily", { method: "POST" });
    renderDashboard(data.user, data.transactions);
    showAlert(
      "dashMessage",
      `Parabéns! Você resgatou +${data.reward} créditos (sequência: ${data.streak} dia${data.streak > 1 ? "s" : ""}).`,
      "success"
    );
  } catch (err) {
    showAlert("dashMessage", err.message, "error");
    btn.disabled = false;
  }
});

// Mostrar / Copiar Token e URL
$("toggleTokenBtn").addEventListener("click", () => {
  const input = $("pluginTokenInput");
  if (input.type === "password") {
    input.type = "text";
    $("toggleTokenBtn").textContent = "Ocultar";
  } else {
    input.type = "password";
    $("toggleTokenBtn").textContent = "Mostrar";
  }
});

async function copyText(text, successMsg) {
  try {
    await navigator.clipboard.writeText(text);
    showAlert("dashMessage", successMsg, "success");
  } catch {
    showAlert("dashMessage", "Não foi possível copiar automaticamente. Selecione e copie manualmente.", "error");
  }
}

$("copyTokenBtn").addEventListener("click", () => {
  copyText($("pluginTokenInput").value, "Token do plugin copiado! Cole no Roblox Studio.");
});

$("copyUrlBtn").addEventListener("click", () => {
  copyText($("serverUrlInput").value, "URL do servidor copiada!");
});

$("regenTokenBtn").addEventListener("click", async () => {
  if (!confirm("Gerar um novo token vai desconectar o token antigo no Roblox Studio. Continuar?")) {
    return;
  }
  hideAlert("dashMessage");
  try {
    const data = await api("/api/token/regenerate", { method: "POST" });
    renderDashboard(data.user);
    showAlert("dashMessage", "Novo token gerado! Atualize o token nas configurações do plugin no Studio.", "success");
  } catch (err) {
    showAlert("dashMessage", err.message, "error");
  }
});

$("copyPluginCodeBtn").addEventListener("click", async () => {
  try {
    const data = await api("/api/plugin-source");
    await copyText(data.source, "Código completo do Nito.lua copiado para a área de transferência!");
  } catch (err) {
    showAlert("dashMessage", err.message, "error");
  }
});

// Conectar plugin do Roblox Studio via código de 6 dígitos (estilo RoCode)
$("deviceCodeInput").addEventListener("input", (e) => {
  const digits = e.target.value.replace(/\D/g, "").slice(0, 6);
  e.target.value = digits.length > 3 ? `${digits.slice(0, 3)}-${digits.slice(3)}` : digits;
});

$("deviceApproveForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  hideAlert("dashMessage");
  const code = $("deviceCodeInput").value.trim();
  if (!code) return;

  const btn = $("approveDeviceBtn");
  btn.disabled = true;
  const oldText = btn.textContent;
  btn.textContent = "Conectando...";

  try {
    const data = await api("/api/device/approve", {
      method: "POST",
      body: JSON.stringify({ code }),
    });
    $("deviceCodeInput").value = "";
    showAlert("dashMessage", data.message, "success");
  } catch (err) {
    showAlert("dashMessage", err.message, "error");
  } finally {
    btn.disabled = false;
    btn.textContent = oldText;
  }
});

$("refreshBtn").addEventListener("click", async () => {
  await loadMe();
});

// Chips de sugestão
document.querySelectorAll(".chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    $("webPromptInput").value = chip.dataset.prompt || "";
    $("webPromptInput").focus();
  });
});

// Testador de IA na Web
$("webAiForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  hideAlert("dashMessage");
  const prompt = $("webPromptInput").value.trim();
  if (!prompt) return;

  const btn = $("webGenerateBtn");
  btn.disabled = true;
  const oldHtml = btn.innerHTML;
  btn.textContent = "Gerando com IA...";

  try {
    const data = await api("/api/web/generate", {
      method: "POST",
      body: JSON.stringify({ prompt }),
    });
    renderDashboard(data.user, data.transactions);

    const plan = data.plan;
    $("aiResultBox").classList.remove("hidden");
    $("aiResultTitle").textContent = `Modelo: ${plan.modelName}`;
    $("aiResultMeta").textContent = data.aiLabel || (data.mode === "demo" ? "Modo Demo" : data.mode);
    $("aiResultMeta").className = `badge ${data.mode !== "demo" ? "badge-gemini" : "badge-demo"}`;
    $("aiResultReply").textContent = plan.reply;

    const partsCount = plan.actions.filter((a) => a.type === "part").length;
    const scriptsCount = plan.actions.filter((a) => a.type.includes("script")).length;
    const lightsCount = plan.actions.filter((a) => a.type === "pointlight").length;

    $("aiActionsSummary").innerHTML = `
      <span class="tag">🧱 ${partsCount} Part(s)</span>
      <span class="tag">📜 ${scriptsCount} Script(s)</span>
      <span class="tag">💡 ${lightsCount} Luz(es)</span>
      <span class="tag">💰 -${data.creditsSpent} créditos</span>
    `;

    // Mostra os scripts Luau gerados (ou o JSON das parts)
    const scripts = plan.actions.filter((a) => a.type.includes("script"));
    if (scripts.length > 0) {
      $("aiResultCode").textContent = scripts
        .map((s) => `-- [${s.type.toUpperCase()}] ${s.name} (em ${s.parent})\n${s.source}`)
        .join("\n\n----------------------------------------\n\n");
    } else {
      $("aiResultCode").textContent = JSON.stringify(plan.actions, null, 2);
    }
  } catch (err) {
    showAlert("dashMessage", err.message, "error");
  } finally {
    btn.disabled = false;
    btn.innerHTML = oldHtml;
  }
});

async function loadConfig() {
  try {
    const cfg = await api("/api/config");
    updateAiBadge(cfg.aiMode, cfg.aiLabel);
    $("heroBonus").textContent = `${cfg.signupBonus} créditos`;
  } catch {}
}

async function loadMe() {
  if (!getSessionToken()) {
    showAuth();
    return;
  }
  try {
    const data = await api("/api/me");
    renderDashboard(data.user, data.transactions);
  } catch {
    setSessionToken("");
    showAuth();
  }
}

(async function init() {
  await loadConfig();
  await loadMe();
})();
