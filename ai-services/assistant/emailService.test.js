import assert from "node:assert/strict";
import test from "node:test";
import { createEmailService, formatEmailFailure, isNetworkOrSocketEmailError } from "./emailService.js";

test("stops port fallback on 525 Unauthorized IP instead of masking with port 587 Connection timeout", async () => {
  const triedPorts = [];
  const fakeMailer = {
    createTransport(cfg) {
      triedPorts.push(cfg.port);
      return {
        async verify() {
          if (cfg.port === 2525) {
            const err = new Error("Invalid login: 525 5.7.1 Unauthorized IP address");
            err.code = "EAUTH";
            err.command = "AUTH";
            throw err;
          }
          const timeoutErr = new Error("Connection timeout");
          timeoutErr.code = "ETIMEDOUT";
          throw timeoutErr;
        },
        async sendMail() {
          throw new Error("Should not send");
        },
      };
    },
    async createTestAccount() {
      throw new Error("Should not fall back to Ethereal");
    },
  };

  const svc = createEmailService({
    mailer: fakeMailer,
    env: {
      BREVO_SMTP_KEY: "xsmtpsib-test-key",
      BREVO_LOGIN: "login@example.com",
      BREVO_FROM_EMAIL: "from@example.com",
    },
    logger: { log() {}, error() {} },
  });

  await svc.initEmailTransporter();
  assert.deepEqual(triedPorts, [2525]);
  assert.equal(svc.getState().ready, false);
  assert.match(svc.getState().lastEmailError, /525 Unauthorized IP/);
});

test("falls back to port 587 when port 2525 has a network timeout", async () => {
  const triedPorts = [];
  const fakeMailer = {
    createTransport(cfg) {
      triedPorts.push(cfg.port);
      return {
        async verify() {
          if (cfg.port === 2525) {
            const timeoutErr = new Error("Connection timeout");
            timeoutErr.code = "ETIMEDOUT";
            throw timeoutErr;
          }
          return true;
        },
        async sendMail(msg) {
          return { accepted: [msg.to] };
        },
      };
    },
  };

  const svc = createEmailService({
    mailer: fakeMailer,
    env: {
      BREVO_SMTP_KEY: "xsmtpsib-test-key",
      BREVO_LOGIN: "login@example.com",
      BREVO_FROM_EMAIL: "from@example.com",
    },
    logger: { log() {}, error() {} },
  });

  await svc.initEmailTransporter();
  assert.deepEqual(triedPorts, [2525, 587]);
  assert.equal(svc.getState().ready, true);
  assert.equal(svc.getState().emailMode, "brevo");

  const sent = await svc.sendMailWithRetry((from) => ({ from, to: "user@example.com", subject: "Hi", html: "<p>Hi</p>" }));
  assert.equal(sent.mode, "brevo");
  assert.deepEqual(sent.info.accepted, ["user@example.com"]);
});

test("retry after fixing 525 re-verifies transporter and delivers email", async () => {
  let authorized = false;
  const fakeMailer = {
    createTransport() {
      return {
        async verify() {
          if (!authorized) {
            const err = new Error("Invalid login: 525 5.7.1 Unauthorized IP address");
            err.code = "EAUTH";
            throw err;
          }
          return true;
        },
        async sendMail(msg) {
          return { accepted: [msg.to] };
        },
      };
    },
  };

  const svc = createEmailService({
    mailer: fakeMailer,
    env: {
      BREVO_SMTP_KEY: "xsmtpsib-test-key",
      BREVO_LOGIN: "login@example.com",
      BREVO_FROM_EMAIL: "from@example.com",
    },
    logger: { log() {}, error() {} },
  });

  await svc.initEmailTransporter();
  await assert.rejects(
    () => svc.sendMailWithRetry((from) => ({ from, to: "user@example.com", subject: "Hi", html: "<p>Hi</p>" })),
    /525 Unauthorized IP/,
  );

  authorized = true;
  const retryResult = await svc.sendMailWithRetry((from) => ({
    from,
    to: "user@example.com",
    subject: "Hi",
    html: "<p>Hi</p>",
  }));
  assert.deepEqual(retryResult.info.accepted, ["user@example.com"]);
});

test("supports Brevo HTTPS API delivery over port 443", async () => {
  let calledUrl = "";
  const svc = createEmailService({
    fetchImpl: async (url) => {
      calledUrl = url;
      return new Response(JSON.stringify({ messageId: "msg-1" }), { status: 201 });
    },
    env: {
      BREVO_API_KEY: "xkeysib-test-api-key",
      BREVO_FROM_EMAIL: "sender@example.com",
    },
    logger: { log() {}, error() {} },
  });

  await svc.initEmailTransporter();
  assert.equal(svc.getState().emailMode, "brevo-api");
  const res = await svc.sendMailWithRetry((from) => ({ from, to: "guest@example.com", subject: "Invite", html: "<p>Join</p>" }));
  assert.equal(calledUrl, "https://api.brevo.com/v3/smtp/email");
  assert.deepEqual(res.info.accepted, ["guest@example.com"]);
});

test("classifies network vs auth errors accurately", () => {
  assert.equal(isNetworkOrSocketEmailError({ code: "ETIMEDOUT", message: "Connection timeout" }), true);
  assert.equal(isNetworkOrSocketEmailError({ code: "EAUTH", message: "525 5.7.1 Unauthorized IP address" }), false);
  assert.match(formatEmailFailure({ code: "ETIMEDOUT", message: "Connection timeout" }), /blocked or unreachable/);
  assert.match(formatEmailFailure({ code: "EAUTH", message: "525 5.7.1 Unauthorized IP address" }), /525 Unauthorized IP/);
});

test("selects Brevo HTTPS API even when SMTP credentials are also set, strips wrapping quotes, and never falls back to SMTP on API auth failure", async () => {
  let smtpCalled = false;
  let capturedApiKey = "";
  let capturedSender = "";
  const fakeMailer = {
    createTransport() {
      smtpCalled = true;
      throw new Error("SMTP must not be used when BREVO_API_KEY is configured");
    },
    async createTestAccount() {
      smtpCalled = true;
      throw new Error("Ethereal must not be used when BREVO_API_KEY is configured");
    },
  };

  const svc = createEmailService({
    mailer: fakeMailer,
    fetchImpl: async (_url, init) => {
      capturedApiKey = init.headers["api-key"];
      capturedSender = JSON.parse(init.body).sender.email;
      return new Response(
        JSON.stringify({ message: "Key not found: xkeysib-secret-should-not-leak" }),
        { status: 401 },
      );
    },
    env: {
      BREVO_API_KEY: ' "xkeysib-test-quoted-key" ',
      BREVO_FROM_EMAIL: ' "sender@example.com" ',
      BREVO_SMTP_KEY: "xsmtpsib-should-not-use",
      BREVO_LOGIN: "login@example.com",
      SMTP_HOST: "smtp.example.com",
      SMTP_USER: "user",
      SMTP_PASS: "pass",
    },
    logger: { log() {}, error() {} },
  });

  await svc.initEmailTransporter();
  assert.equal(svc.getState().emailMode, "brevo-api");
  assert.equal(smtpCalled, false);

  let caught;
  try {
    await svc.sendMailWithRetry((from) => ({ from, to: "guest@example.com", subject: "Invite", html: "<p>Join</p>" }));
  } catch (err) {
    caught = err;
  }

  assert.equal(capturedApiKey, "xkeysib-test-quoted-key");
  assert.equal(capturedSender, "sender@example.com");
  assert.equal(smtpCalled, false);
  assert.equal(caught.provider, "brevo-api");
  assert.equal(caught.status, 401);

  const formatted = formatEmailFailure(caught);
  assert.match(formatted, /Brevo HTTPS API authentication failed \(HTTP 401\)/);
  assert.doesNotMatch(formatted, /SMTP authentication failed/);
  assert.doesNotMatch(formatted, /xkeysib-secret-should-not-leak/);
  assert.match(formatted, /\[redacted\]/);
});

test("reports Brevo HTTPS API IP restriction and network errors accurately without SMTP fallback", async () => {
  let smtpCalled = false;
  let attempts = 0;
  const fakeMailer = {
    createTransport() {
      smtpCalled = true;
      throw new Error("SMTP must not be called");
    },
    async createTestAccount() {
      smtpCalled = true;
      throw new Error("Ethereal must not be called");
    },
  };

  const svc = createEmailService({
    mailer: fakeMailer,
    fetchImpl: async () => {
      attempts += 1;
      if (attempts === 1) {
        return new Response(
          JSON.stringify({ message: "We have detected you are using an unrecognised IP address" }),
          { status: 401 },
        );
      }
      const netErr = new Error("Connection timeout");
      netErr.code = "ETIMEDOUT";
      throw netErr;
    },
    env: {
      BREVO_API_KEY: "xkeysib-test-key",
      BREVO_FROM_EMAIL: "sender@example.com",
      BREVO_SMTP_KEY: "xsmtpsib-ignored",
      BREVO_LOGIN: "login@example.com",
    },
    logger: { log() {}, error() {} },
  });

  await svc.initEmailTransporter();
  let ipErr;
  try {
    await svc.sendMailWithRetry((from) => ({ from, to: "guest@example.com", subject: "Invite", html: "<p>Join</p>" }));
  } catch (err) {
    ipErr = err;
  }
  assert.match(formatEmailFailure(ipErr), /Brevo HTTPS API rejected this server's IP address/);

  let netErr;
  try {
    await svc.sendMailWithRetry((from) => ({ from, to: "guest@example.com", subject: "Invite", html: "<p>Join</p>" }));
  } catch (err) {
    netErr = err;
  }
  assert.equal(netErr.provider, "brevo-api");
  assert.match(formatEmailFailure(netErr), /Brevo HTTPS API connection failed/);
  assert.doesNotMatch(formatEmailFailure(netErr), /SMTP connection failed/);
  assert.equal(smtpCalled, false);
});

test("does not fall back to SMTP or Ethereal when BREVO_API_KEY is set without BREVO_FROM_EMAIL", async () => {
  let smtpCalled = false;
  const fakeMailer = {
    createTransport() {
      smtpCalled = true;
      throw new Error("SMTP must not be called");
    },
    async createTestAccount() {
      smtpCalled = true;
      throw new Error("Ethereal must not be called");
    },
  };

  const svc = createEmailService({
    mailer: fakeMailer,
    env: {
      BREVO_API_KEY: "xkeysib-test-key",
      BREVO_SMTP_KEY: "xsmtpsib-ignored",
      BREVO_LOGIN: "login@example.com",
    },
    logger: { log() {}, error() {} },
  });

  await svc.initEmailTransporter();
  assert.equal(svc.getState().ready, false);
  assert.equal(smtpCalled, false);
  assert.match(svc.getState().lastEmailError, /BREVO_FROM_EMAIL is missing/);
});
