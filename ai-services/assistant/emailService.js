import nodemailer from "nodemailer";

export function isNetworkOrSocketEmailError(err) {
  const code = String(err?.code || "").toUpperCase();
  const msg = String(err?.message || "").toUpperCase();
  const command = String(err?.command || "").toUpperCase();
  if (["EAUTH", "EENVELOPE"].includes(code) || /\b525\b|\b535\b|\b550\b|INVALID LOGIN|UNAUTHORIZED IP/i.test(msg)) {
    return false;
  }
  if (command === "AUTH") return false;
  return (
    ["ETIMEDOUT", "ECONNREFUSED", "ECONNRESET", "ENETUNREACH", "EHOSTUNREACH", "ESOCKET", "EAI_AGAIN", "ENOTFOUND"].includes(code) ||
    msg.includes("TIMEOUT") ||
    msg.includes("ETIMEDOUT") ||
    msg.includes("ECONNREFUSED") ||
    msg.includes("ECONNRESET")
  );
}

function cleanEnv(value) {
  return String(value || "").trim().replace(/^["']|["']$/g, "").trim();
}

function scrubSecrets(text) {
  return String(text || "").replace(/\bx(?:keysib|smtpsib)-[A-Za-z0-9_-]+/gi, "[redacted]");
}

export function formatEmailFailure(err) {
  const raw = scrubSecrets(err?.message || "Email delivery failed");
  const code = String(err?.code || "").toUpperCase();
  const provider = String(err?.provider || "").toLowerCase();
  const status = err?.status;

  if (provider === "brevo-api") {
    if (/unauthorized ip|unrecogni[sz]ed ip/i.test(raw)) {
      return `Brevo HTTPS API rejected this server's IP address${status ? ` (HTTP ${status})` : ""}. Authorize this IP or disable Authorized IPs in Brevo Security settings, then retry.`;
    }
    if (code === "EAUTH" || status === 401 || status === 403) {
      return `Brevo HTTPS API authentication failed${status ? ` (HTTP ${status})` : ""}: ${raw}. Verify BREVO_API_KEY (must be a Brevo v3 API key, not an SMTP key), verified BREVO_FROM_EMAIL, and Brevo Authorized IPs.`;
    }
    if (isNetworkOrSocketEmailError(err)) {
      return `Brevo HTTPS API connection failed (${raw}).`;
    }
    return `Brevo HTTPS API error${status ? ` (HTTP ${status})` : ""}: ${raw}`;
  }

  if (raw.includes("525") || /unauthorized ip/i.test(raw)) {
    return "Brevo rejected this machine's IP address (525 Unauthorized IP). Authorize this IP or disable Authorized IPs in Brevo Security settings, then retry.";
  }
  if (code === "EAUTH" || raw.includes("535") || /invalid login|authentication failed/i.test(raw)) {
    return "SMTP authentication failed. Verify BREVO_LOGIN / BREVO_SMTP_KEY or SMTP credentials.";
  }
  if (isNetworkOrSocketEmailError(err)) {
    return `SMTP connection failed (${raw}). Outbound SMTP ports may be blocked or unreachable by your network/firewall.`;
  }
  return raw;
}

export function hasConfiguredRealEmail(env = process.env) {
  const hasBrevoApi = Boolean(
    cleanEnv(env.BREVO_API_KEY) &&
      (cleanEnv(env.BREVO_FROM_EMAIL) || cleanEnv(env.SMTP_FROM_EMAIL)),
  );
  const hasSmtp = Boolean(
    cleanEnv(env.SMTP_HOST) &&
      cleanEnv(env.SMTP_USER) &&
      cleanEnv(env.SMTP_PASS) &&
      (cleanEnv(env.SMTP_FROM_EMAIL) || cleanEnv(env.SMTP_USER)),
  );
  const hasBrevoSmtp = Boolean(
    cleanEnv(env.BREVO_SMTP_KEY) &&
      cleanEnv(env.BREVO_LOGIN) &&
      cleanEnv(env.BREVO_FROM_EMAIL),
  );
  return hasBrevoApi || hasSmtp || hasBrevoSmtp;
}

export function createEmailService({
  mailer = nodemailer,
  fetchImpl = fetch,
  env = process.env,
  logger = console,
} = {}) {
  let emailTransporter = null;
  let emailSender = "";
  let emailMode = "none"; // "brevo-api" | "brevo" | "smtp" | "ethereal" | "none"
  let lastEmailError = "";
  let emailInitPromise = null;

  async function initEmailTransporter({ force = false } = {}) {
    if (emailInitPromise) {
      if (!force) return emailInitPromise;
      await emailInitPromise.catch(() => {});
    }

    emailInitPromise = (async () => {
      emailTransporter = null;
      emailSender = "";
      emailMode = "none";
      lastEmailError = "";

      // 1. Brevo HTTPS Transactional API (port 443 — unaffected by ISP SMTP port blocks)
      const brevoApiKey = cleanEnv(env.BREVO_API_KEY);
      const brevoApiFrom = cleanEnv(env.BREVO_FROM_EMAIL) || cleanEnv(env.SMTP_FROM_EMAIL);
      if (brevoApiKey) {
        if (!brevoApiFrom) {
          lastEmailError = "BREVO_API_KEY is configured, but BREVO_FROM_EMAIL is missing.";
          logger.error?.("   ⚠️  BREVO_API_KEY is set without BREVO_FROM_EMAIL; skipping SMTP fallback.");
          return;
        }
        emailTransporter = {
          async sendMail(mailOptions) {
            const toList = Array.isArray(mailOptions.to)
              ? mailOptions.to
              : String(mailOptions.to || "")
                  .split(",")
                  .map((s) => s.trim())
                  .filter(Boolean);
            let resp;
            try {
              resp = await fetchImpl("https://api.brevo.com/v3/smtp/email", {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  "api-key": brevoApiKey,
                },
                body: JSON.stringify({
                  sender: { name: "ConnectVee", email: brevoApiFrom },
                  to: toList.map((email) => ({ email })),
                  subject: mailOptions.subject,
                  htmlContent: mailOptions.html,
                }),
                signal: AbortSignal.timeout(10000),
              });
            } catch (networkErr) {
              if (networkErr && typeof networkErr === "object") {
                networkErr.provider = "brevo-api";
              }
              throw networkErr;
            }
            if (!resp.ok) {
              const body = await resp.json().catch(() => ({}));
              const err = new Error(
                scrubSecrets(body.message || `Brevo API error (${resp.status})`),
              );
              err.provider = "brevo-api";
              err.status = resp.status;
              if (resp.status === 401 || resp.status === 403) err.code = "EAUTH";
              throw err;
            }
            return { accepted: toList };
          },
        };
        emailSender = brevoApiFrom;
        emailMode = "brevo-api";
        logger.log?.("   ✅ Email: Brevo HTTPS API (port 443)");
        return;
      }

      // 2. Custom SMTP via environment variables (used only when BREVO_API_KEY is absent)
      const smtpHost = cleanEnv(env.SMTP_HOST);
      const smtpUser = cleanEnv(env.SMTP_USER);
      const smtpPass = cleanEnv(env.SMTP_PASS);
      const smtpFrom = cleanEnv(env.SMTP_FROM_EMAIL) || smtpUser;
      if (smtpHost && smtpUser && smtpPass && smtpFrom) {
        const port = Number(env.SMTP_PORT || 587);
        const candidate = mailer.createTransport({
          host: smtpHost,
          port,
          secure: env.SMTP_SECURE === "true" || port === 465,
          connectionTimeout: 6000,
          greetingTimeout: 6000,
          socketTimeout: 12000,
          auth: { user: smtpUser, pass: smtpPass },
        });
        try {
          await candidate.verify();
          emailTransporter = candidate;
          emailSender = smtpFrom;
          emailMode = "smtp";
          logger.log?.(`   ✅ Email: Configured SMTP (${smtpHost}:${port})`);
          return;
        } catch (err) {
          lastEmailError = formatEmailFailure(err);
          logger.error?.(`   ⚠️  Custom SMTP failed: ${err.message}`);
          if (!isNetworkOrSocketEmailError(err)) return;
        }
      }

      // 3. Brevo SMTP — free 300/day, prefers reachable port 2525 when 587 is blocked
      const brevoKey = cleanEnv(env.BREVO_SMTP_KEY);
      const brevoLogin = cleanEnv(env.BREVO_LOGIN);
      const brevoFrom = cleanEnv(env.BREVO_FROM_EMAIL);
      if (brevoKey && brevoLogin && brevoFrom) {
        const configuredPort = cleanEnv(env.BREVO_SMTP_PORT);
        const portsToTry = configuredPort
          ? Array.from(new Set([Number(configuredPort), 2525, 587].filter(Boolean)))
          : [2525, 587];
        for (const port of portsToTry) {
          const candidate = mailer.createTransport({
            host: "smtp-relay.brevo.com",
            port,
            secure: port === 465,
            connectionTimeout: 5000,
            greetingTimeout: 5000,
            socketTimeout: 12000,
            auth: { user: brevoLogin, pass: brevoKey },
          });
          try {
            await candidate.verify();
            emailTransporter = candidate;
            emailSender = brevoFrom;
            emailMode = "brevo";
            lastEmailError = "";
            logger.log?.(`   ✅ Email: Brevo SMTP via port ${port} (real delivery to any inbox)`);
            return;
          } catch (err) {
            lastEmailError = formatEmailFailure(err);
            logger.error?.(`   ⚠️  Brevo SMTP port ${port} failed: ${err.message}`);
            // Do not try blocked fallback ports (e.g. 587) after an auth/IP error (e.g. 525),
            // otherwise a port-587 timeout overwrites the real authorization failure.
            if (!isNetworkOrSocketEmailError(err)) {
              return;
            }
          }
        }
        // Do not downgrade configured real Brevo credentials to Ethereal preview mode
        return;
      }

      if (hasConfiguredRealEmail(env)) return;

      // 4. Fallback: Ethereal test account (only when no real SMTP/Brevo credentials are configured)
      try {
        const testAccount = await mailer.createTestAccount();
        emailTransporter = mailer.createTransport({
          host: "smtp.ethereal.email",
          port: 587,
          secure: false,
          connectionTimeout: 6000,
          greetingTimeout: 6000,
          socketTimeout: 12000,
          auth: { user: testAccount.user, pass: testAccount.pass },
        });
        emailSender = testAccount.user;
        emailMode = "ethereal";
        logger.log?.("   📧 Email: Ethereal preview account (configure BREVO_* or SMTP_* for real inbox delivery)");
      } catch (err) {
        lastEmailError = formatEmailFailure(err);
        logger.error?.("   ⚠️  Email init failed:", err.message);
        emailMode = "none";
      }
    })().finally(() => {
      emailInitPromise = null;
    });

    return emailInitPromise;
  }

  async function sendMailWithRetry(mailPayloadFactory) {
    if (emailInitPromise) await emailInitPromise;
    if (!emailTransporter) {
      await initEmailTransporter({ force: true });
    }
    if (!emailTransporter) {
      throw new Error(
        lastEmailError || "Email provider is not configured (set BREVO_API_KEY + BREVO_FROM_EMAIL or SMTP_* in server .env).",
      );
    }

    try {
      const info = await emailTransporter.sendMail(mailPayloadFactory(emailSender));
      return { info, mode: emailMode };
    } catch (firstErr) {
      if (!isNetworkOrSocketEmailError(firstErr)) {
        // Clear cached transporter on auth/IP failures so subsequent retries re-verify cleanly
        emailTransporter = null;
        lastEmailError = formatEmailFailure(firstErr);
        throw firstErr;
      }
      await initEmailTransporter({ force: true });
      if (!emailTransporter) {
        throw new Error(lastEmailError || firstErr.message);
      }
      const info = await emailTransporter.sendMail(mailPayloadFactory(emailSender));
      return { info, mode: emailMode };
    }
  }

  function getState() {
    return {
      emailMode,
      emailSender,
      lastEmailError,
      ready: Boolean(emailTransporter),
    };
  }

  return {
    initEmailTransporter,
    sendMailWithRetry,
    getState,
  };
}
