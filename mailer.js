const tls = require("node:tls");
const net = require("node:net");

function buildResetEmail(username, code) {
  const subject = `[Nito AI] Seu código de recuperação de senha: ${code}`;
  const text = [
    `Olá, ${username}!`,
    "",
    "Recebemos um pedido para redefinir a senha da sua conta no Nito AI.",
    `Seu código de verificação de 6 dígitos é: ${code}`,
    "",
    "Este código expira em 15 minutos.",
    "Se você não solicitou essa alteração, ignore este e-mail.",
  ].join("\n");

  const html = `
    <div style="font-family:Segoe UI,Arial,sans-serif;max-width:480px;margin:0 auto;background:#0f172a;color:#f1f5f9;padding:24px;border-radius:14px;">
      <h2 style="margin:0 0 12px;color:#818cf8;">⚡ Nito AI — Recuperação de Senha</h2>
      <p style="color:#cbd5e1;font-size:14px;">Olá, <strong>${username}</strong>!</p>
      <p style="color:#cbd5e1;font-size:14px;">Use o código abaixo para criar uma nova senha na sua conta:</p>
      <div style="margin:20px 0;padding:16px;background:#1e293b;border:1px solid #4f46e5;border-radius:10px;text-align:center;font-size:32px;letter-spacing:8px;font-weight:800;color:#ffffff;">
        ${code}
      </div>
      <p style="color:#94a3b8;font-size:12px;">Este código expira em 15 minutos. Se você não pediu a redefinição, basta ignorar esta mensagem.</p>
    </div>
  `.trim();

  return { subject, text, html };
}

function sendViaSmtp({ host, port, user, pass, from, to, subject, text }) {
  return new Promise((resolve, reject) => {
    const secure = Number(port) === 465;
    let socket = secure
      ? tls.connect({ host, port: Number(port), servername: host })
      : net.connect({ host, port: Number(port) });

    socket.setTimeout(15000);
    let buffer = "";
    let step = 0;

    function fail(err) {
      try {
        socket.destroy();
      } catch {}
      reject(err instanceof Error ? err : new Error(String(err)));
    }

    socket.on("error", fail);
    socket.on("timeout", () => fail(new Error("Tempo limite excedido ao conectar no SMTP.")));

    function writeLine(line) {
      socket.write(`${line}\r\n`);
    }

    function handleResponse(code, raw) {
      if (code >= 400) {
        return fail(new Error(`Erro SMTP (${code}): ${raw.trim()}`));
      }

      if (step === 0 && code === 220) {
        step = 1;
        writeLine(`EHLO studioai.local`);
      } else if (step === 1 && code === 250) {
        if (!secure && raw.includes("STARTTLS")) {
          step = 2;
          writeLine("STARTTLS");
        } else {
          step = 3;
          writeLine("AUTH LOGIN");
        }
      } else if (step === 2 && code === 220) {
        const plainSocket = socket;
        socket = tls.connect({ socket: plainSocket, servername: host }, () => {
          step = 25;
          writeLine(`EHLO studioai.local`);
        });
        socket.on("error", fail);
        socket.on("data", onData);
      } else if (step === 25 && code === 250) {
        step = 3;
        writeLine("AUTH LOGIN");
      } else if (step === 3 && code === 334) {
        step = 4;
        writeLine(Buffer.from(user, "utf8").toString("base64"));
      } else if (step === 4 && code === 334) {
        step = 5;
        writeLine(Buffer.from(pass, "utf8").toString("base64"));
      } else if (step === 5 && code === 235) {
        step = 6;
        writeLine(`MAIL FROM:<${from}>`);
      } else if (step === 6 && code === 250) {
        step = 7;
        writeLine(`RCPT TO:<${to}>`);
      } else if (step === 7 && (code === 250 || code === 251)) {
        step = 8;
        writeLine("DATA");
      } else if (step === 8 && code === 354) {
        step = 9;
        const encodedSubject = `=?UTF-8?B?${Buffer.from(subject, "utf8").toString("base64")}?=`;
        const message = [
          `From: Nito AI <${from}>`,
          `To: <${to}>`,
          `Subject: ${encodedSubject}`,
          "MIME-Version: 1.0",
          "Content-Type: text/plain; charset=utf-8",
          "",
          text.replace(/^\./gm, ".."),
          ".",
        ].join("\r\n");
        writeLine(message);
      } else if (step === 9 && code === 250) {
        step = 10;
        writeLine("QUIT");
        socket.end();
        resolve({ delivered: true, provider: "smtp" });
      }
    }

    function onData(chunk) {
      buffer += chunk.toString("utf8");
      const lines = buffer.split("\r\n");
      buffer = lines.pop() || "";
      let lastLine = "";
      for (const line of lines) {
        if (!line) continue;
        lastLine += line + "\n";
        // Última linha de uma resposta SMTP tem espaço após os 3 dígitos
        if (/^\d{3} /.test(line)) {
          const code = Number(line.slice(0, 3));
          const full = lastLine;
          lastLine = "";
          handleResponse(code, full);
        }
      }
    }

    socket.on("data", onData);
  });
}

async function sendPasswordResetEmail({ to, username, code, config }) {
  const { subject, text, html } = buildResetEmail(username, code);

  // 1. Envio real via Resend API (se RESEND_API_KEY estiver configurada)
  if (config.resendApiKey) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: config.emailFrom || "Nito AI <onboarding@resend.dev>",
        to: [to],
        subject,
        html,
        text,
      }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Falha ao enviar e-mail via Resend (${res.status}): ${errText.slice(0, 200)}`);
    }
    return { mode: "email_sent", provider: "resend", subject };
  }

  // 2. Envio real via SMTP (Gmail, Outlook, Brevo etc.)
  if (config.smtpHost && config.smtpUser && config.smtpPass) {
    await sendViaSmtp({
      host: config.smtpHost,
      port: config.smtpPort || 465,
      user: config.smtpUser,
      pass: config.smtpPass,
      from: config.emailFrom || config.smtpUser,
      to,
      subject,
      text,
    });
    return { mode: "email_sent", provider: "smtp", subject };
  }

  // 3. Modo Local / Teste (sem SMTP ou Resend configurado ainda)
  console.log("--------------------------------------------------");
  console.log(`[EMAIL SIMULADO] Para: ${to}`);
  console.log(`Assunto: ${subject}`);
  console.log(`Código de 6 dígitos: ${code}`);
  console.log("--------------------------------------------------");

  return {
    mode: "local_preview",
    provider: "local",
    subject,
    previewText: text,
    previewCode: code,
  };
}

module.exports = {
  sendPasswordResetEmail,
};
