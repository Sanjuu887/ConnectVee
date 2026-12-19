import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import cors from "cors";
import { createCorsOptionsDelegate, resolveCorsConfig } from "./corsConfig.js";

const PORTAL = "https://connectvee-portal.vercel.app";
const MEETING = "https://connectvee-meeting.vercel.app";

test("parses exact production origins with trailing slashes, whitespace, quotes, and case", () => {
  const config = resolveCorsConfig({
    env: {
      RENDER: "true",
      CORS_ORIGINS: `" ${PORTAL}/ , ${MEETING.toUpperCase()}/ , "`,
    },
    logger: { warn() {}, error() {} },
  });

  assert.deepEqual(config.allowedOrigins, [PORTAL, MEETING]);
  assert.equal(config.credentials, true);
  assert.equal(config.isProduction, true);
});

test("rejects wildcard '*' in production and never reflects arbitrary origins with credentials", () => {
  const config = resolveCorsConfig({
    env: { RENDER: "true", CORS_ORIGINS: "*" },
    logger: { warn() {}, error() {} },
  });

  assert.deepEqual(config.allowedOrigins, []);
  assert.equal(config.credentials, false);
});

test("ignores wildcard '*' when combined with explicit origins", () => {
  const config = resolveCorsConfig({
    env: { RENDER: "true", CORS_ORIGINS: `*, ${PORTAL}, ${MEETING}` },
    logger: { warn() {}, error() {} },
  });

  assert.deepEqual(config.allowedOrigins, [PORTAL, MEETING]);
  assert.equal(config.credentials, true);
});

test("preserves explicit local development and LAN origins without wildcard", () => {
  const config = resolveCorsConfig({
    env: {},
    lanIp: "192.168.1.50",
    logger: { warn() {}, error() {} },
  });

  assert.equal(config.isProduction, false);
  assert.equal(config.credentials, true);
  assert.ok(config.allowedOrigins.includes("http://localhost:5173"));
  assert.ok(config.allowedOrigins.includes("http://localhost:5174"));
  assert.ok(config.allowedOrigins.includes("http://192.168.1.50:5173"));
  assert.ok(config.allowedOrigins.includes("http://192.168.1.50:5174"));
  assert.ok(!config.allowedOrigins.includes("*"));
});

test("OPTIONS preflight and HTTP methods allow Portal and Meeting origins and omit headers for disallowed origins", async () => {
  const app = express();
  const corsConfig = resolveCorsConfig({
    env: { RENDER: "true", CORS_ORIGINS: `${PORTAL}/, ${MEETING}/` },
    logger: { warn() {}, error() {} },
  });
  const corsMiddleware = cors(createCorsOptionsDelegate(corsConfig));
  app.use(corsMiddleware);
  app.options("*", corsMiddleware);
  app.use(express.json());
  app.get("/api/schedule", (_req, res) => res.json({ ok: true }));
  app.post("/api/schedule", (_req, res) => res.json({ ok: true }));
  app.patch("/api/schedule/:id", (_req, res) => res.json({ ok: true }));
  app.delete("/api/schedule/:id", (_req, res) => res.json({ ok: true }));

  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    for (const origin of [PORTAL, MEETING]) {
      for (const method of ["GET", "POST", "PATCH", "DELETE"]) {
        const preflight = await fetch(`${baseUrl}/api/schedule`, {
          method: "OPTIONS",
          headers: {
            Origin: origin,
            "Access-Control-Request-Method": method,
            "Access-Control-Request-Headers": "authorization, content-type",
          },
        });
        assert.equal(preflight.status, 204);
        assert.equal(preflight.headers.get("access-control-allow-origin"), origin);
        assert.equal(preflight.headers.get("access-control-allow-credentials"), "true");
        assert.ok(preflight.headers.get("access-control-allow-methods")?.includes(method));
        assert.ok(preflight.headers.get("access-control-allow-headers")?.includes("Authorization"));
        assert.ok(preflight.headers.get("access-control-allow-headers")?.includes("Content-Type"));
      }

      const getRes = await fetch(`${baseUrl}/api/schedule`, {
        method: "GET",
        headers: { Origin: origin, Authorization: "Bearer test" },
      });
      assert.equal(getRes.status, 200);
      assert.equal(getRes.headers.get("access-control-allow-origin"), origin);
      assert.equal(getRes.headers.get("access-control-allow-credentials"), "true");
    }

    const evilPreflight = await fetch(`${baseUrl}/api/schedule`, {
      method: "OPTIONS",
      headers: {
        Origin: "https://evil.example.com",
        "Access-Control-Request-Method": "GET",
        "Access-Control-Request-Headers": "authorization, content-type",
      },
    });
    assert.equal(evilPreflight.headers.get("access-control-allow-origin"), null);
    assert.equal(evilPreflight.headers.get("access-control-allow-credentials"), null);
    assert.equal(evilPreflight.headers.get("access-control-allow-methods"), null);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
