// ai-backend/server.js — ConnectVee AI Assistant backend
// Uses SerpAPI for live Google search + Groq for ultra-fast LLM responses

import express from "express";
import { assistantRequest, assistantFailure } from "./assistantRequest.js";
import { createEmailService, formatEmailFailure } from "./emailService.js";
import { createCorsOptionsDelegate, resolveCorsConfig } from "./corsConfig.js";
import cors from "cors";
import Groq from "groq-sdk";
import nodemailer from "nodemailer";
import os from "os";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "node:url";

try {
  process.loadEnvFile(fileURLToPath(new URL(".env", import.meta.url)));
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}

// ── LAN IP detection ─────────────────────────────────────────────────────────
function getLanIp() {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      // Skip internal (127.0.0.1) and non-IPv4
      if (iface.family === "IPv4" && !iface.internal) {
        return iface.address; // e.g. "192.168.1.5"
      }
    }
  }
  return "localhost";
}
const LAN_IP = getLanIp();

const PORT = Number(process.env.PORT || 3001);

// ── Groq configuration ──────────────────────────────────────────────────────
const GROQ_API_KEY = (process.env.GROQ_API_KEY || "").trim().replace(/^["']|["']$/g, "");

const groq = GROQ_API_KEY ? new Groq({ apiKey: GROQ_API_KEY, timeout: 30000, maxRetries: 0 }) : null;

function getGroqClient() {
  if (!groq) throw new Error("Set GROQ_API_KEY for meeting assistant requests");
  return groq;
}
const MODEL = process.env.AI_MODEL || "openai/gpt-oss-120b";

// ── SerpAPI configuration ────────────────────────────────────────────────────
const SERPAPI_KEY = process.env.SERPAPI_KEY;

// ── Helper: detect if a question needs live/current data ─────────────────────
function needsLiveSearch(text) {
  const lower = text.toLowerCase();
  // Keywords that indicate the user wants current/live info
  const livePatterns = [
    /\b(current|latest|today|now|recent|new|2024|2025|2026)\b/,
    /\b(who is|who are|who was)\b.*\b(president|minister|chief|governor|ceo|leader|captain|coach|mayor|chancellor)\b/,
    /\b(what is the|what's the)\b.*\b(price|score|weather|news|result|status|rate|value|population)\b/,
    /\b(live|real.?time|update|happening|ongoing)\b/,
    /\b(stock|market|crypto|bitcoin|share price)\b/,
    /\b(election|winner|won|lost|defeated)\b/,
    /\b(released|launched|announced|died|born)\b.*\b(when|date|year)\b/,
    /\b(how much|how many)\b.*\b(cost|worth|salary|earn)\b/,
    /\b(capital of|president of|pm of|cm of|chief minister|deputy)\b/,
  ];
  return livePatterns.some((p) => p.test(lower));
}

// ── Helper: search Google via SerpAPI ────────────────────────────────────────
async function searchGoogle(query) {
  if (!SERPAPI_KEY) return null;
  try {
    const params = new URLSearchParams({
      q: query,
      api_key: SERPAPI_KEY,
      engine: "google",
      num: 5,
      gl: "in",
    });
    const resp = await fetch(`https://serpapi.com/search.json?${params}`);
    if (!resp.ok) {
      console.log(`[SerpAPI] HTTP ${resp.status}`);
      return null;
    }
    const data = await resp.json();

    // Build a context string from search results
    const parts = [];

    // Answer box / knowledge graph
    if (data.answer_box) {
      const ab = data.answer_box;
      if (ab.answer) parts.push(`Direct Answer: ${ab.answer}`);
      else if (ab.snippet) parts.push(`Answer: ${ab.snippet}`);
      else if (ab.result) parts.push(`Result: ${ab.result}`);
    }

    // Knowledge graph
    if (data.knowledge_graph) {
      const kg = data.knowledge_graph;
      let kgText = `${kg.title || ""}`;
      if (kg.description) kgText += ` — ${kg.description}`;
      if (kg.type) kgText += ` (${kg.type})`;
      parts.push(kgText.trim());
    }

    // Organic results (top 5)
    if (data.organic_results?.length) {
      const snippets = data.organic_results
        .slice(0, 5)
        .map((r, i) => `[${i + 1}] ${r.title}: ${r.snippet || ""}`)
        .filter((s) => s.length > 10);
      if (snippets.length) parts.push(snippets.join("\n"));
    }

    return parts.length ? parts.join("\n\n") : null;
  } catch (err) {
    console.error("[SerpAPI] Error:", err.message);
    return null;
  }
}

// ── Helper: translate non-English query to English for better search ──────────
async function translateToEnglish(text) {
  try {
    const resp = await getGroqClient().chat.completions.create({
      model: MODEL,
      messages: [
        {
          role: "system",
          content:
            "You are a translator. Translate the following text to English. Output ONLY the translated text, nothing else. If the text is already in English, output it as-is.",
        },
        { role: "user", content: text },
      ],
      max_tokens: 256,
      temperature: 0,
    });
    return resp.choices?.[0]?.message?.content?.trim() || text;
  } catch (err) {
    console.error("[Translate] Error:", err.message);
    return text; // fallback to original
  }
}

// ── Helper: build messages with optional search context ──────────────────────
async function buildMessages(message, systemOverride, language) {
  let systemPrompt =
    systemOverride ||
    "You are a helpful AI assistant in a meeting platform called ConnectVee. Be concise and helpful.";

  const isEnglish = !language || language === "en";

  // Check if the question needs live data
  // For non-English languages: translate to English first, then check patterns
  // For English: use pattern matching directly
  let shouldSearch = false;
  let searchQuery = message; // the query to send to SerpAPI

  if (isEnglish) {
    shouldSearch = needsLiveSearch(message);
  } else {
    // First check if the non-English text happens to contain English keywords
    // (common for Indian languages that mix English terms)
    if (needsLiveSearch(message)) {
      shouldSearch = true;
      // Still translate for a better SerpAPI query
      searchQuery = await translateToEnglish(message);
    } else {
      // Translate to English so we can: 1) check patterns  2) get better search results
      const englishQuery = await translateToEnglish(message);
      shouldSearch = needsLiveSearch(englishQuery);
      searchQuery = englishQuery;
    }
  }

  let searchContext = null;
  if (shouldSearch) {
    console.log(
      `[AI] Live search triggered for: "${searchQuery.slice(0, 60)}..."`,
    );
    searchContext = await searchGoogle(searchQuery);
  }

  if (searchContext) {
    systemPrompt += `\n\n--- LIVE GOOGLE SEARCH RESULTS (use these for current/factual data) ---\n${searchContext}\n--- END SEARCH RESULTS ---\n\nIMPORTANT: Use the above search results to answer the user's question accurately with UP-TO-DATE information. Cite facts from the search results. If the search results don't fully answer the question, supplement with your knowledge but clearly note it.`;
  }

  return [
    { role: "system", content: systemPrompt },
    { role: "user", content: message },
  ];
}

const app = express();

const corsConfig = resolveCorsConfig({ lanIp: LAN_IP });
const corsMiddleware = cors(createCorsOptionsDelegate(corsConfig));
app.use(corsMiddleware);
app.options("*", corsMiddleware);
console.log(
  `[ai-backend] CORS allowed_origins=${JSON.stringify(corsConfig.allowedOrigins)} credentials=${corsConfig.credentials}`,
);

app.use(express.json({ limit: "2mb" }));

// ── Feedback endpoint (forwarded to persistent FastAPI SQLite storage) ────────
app.post("/api/feedback", async (req, res) => {
  const { name, email, category, message, idempotencyKey, idempotency_key } = req.body || {};
  if (typeof name !== "string" || !name.trim() || name.length > 120) {
    return res.status(400).json({ error: "Please provide your name." });
  }
  if (typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    return res.status(400).json({ error: "Please provide a valid email address." });
  }
  if (typeof message !== "string" || !message.trim() || message.length > 4000) {
    return res.status(400).json({ error: "Please enter a message (max 4000 characters)." });
  }

  const backendUrl = (process.env.CONNECTVEE_MEETING_BACKEND_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");
  const headers = { "Content-Type": "application/json" };
  const authHeader = req.get("authorization");
  if (authHeader) headers.Authorization = authHeader;

  try {
    const resp = await fetch(`${backendUrl}/feedback`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        name: name.trim(),
        email: email.trim(),
        category: typeof category === "string" ? category.trim() : "general",
        message: message.trim(),
        idempotency_key: typeof (idempotencyKey || idempotency_key) === "string"
          ? String(idempotencyKey || idempotency_key).trim()
          : undefined,
      }),
      signal: AbortSignal.timeout(12000),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return res.status(resp.status).json({ error: data.detail || data.error || "Could not save feedback right now." });
    }

    // Optional non-blocking email alert using existing configured email provider (never blocks or fails saving).
    const adminNotifyEmail = (process.env.ADMIN_NOTIFICATION_EMAIL || "").trim();
    const emailMode = emailService?.getState?.().emailMode;
    if (!data.duplicate && adminNotifyEmail && emailMode && emailMode !== "none" && emailMode !== "ethereal") {
      const safeCategory = typeof category === "string" ? category.trim() || "general" : "general";
      void emailService
        .sendMailWithRetry((fromAddr) => ({
          from: `"ConnectVee Feedback" <${fromAddr}>`,
          to: adminNotifyEmail,
          subject: `[ConnectVee Feedback] ${data.id} (${safeCategory})`,
          text: `New feedback received on ConnectVee.\nID: ${data.id}\nFrom: ${name.trim()} <${email.trim()}>\nCategory: ${safeCategory}\n\n${message.trim()}`,
        }))
        .catch((err) => {
          console.warn("[Feedback] Optional admin email alert failed:", formatEmailFailure(err));
        });
    }

    console.log(`[Feedback] Persisted ${data.id} from ${name.trim()} (${email.trim()})`);
    return res.json({
      ok: true,
      id: data.id,
      status: data.status || "new",
      duplicate: Boolean(data.duplicate),
      message: data.message || "Thank you for your feedback!",
    });
  } catch (err) {
    console.error("[Feedback] Backend persistence failed:", err?.message || err);
    return res.status(503).json({
      error: "Feedback storage is temporarily unavailable. Please try again in a moment.",
    });
  }
});

// ── Health check ─────────────────────────────────────────────────────────────
app.get("/health", (_req, res) => res.json({ status: "ok", model: MODEL }));

// ── /api/chat  — streaming SSE endpoint ──────────────────────────────────────
async function assistantMessages(req) {
  const { message, language, systemOverride, meetingContext } = req.body;
  if (meetingContext === true) {
    return [
      { role: "system", content: typeof systemOverride === "string" && systemOverride
        ? systemOverride.slice(0, 48000) : "Answer from the available meeting context." },
      { role: "user", content: message },
    ];
  }
  return buildMessages(message, systemOverride, language);
}

app.post("/api/chat", async (req, res) => {
  const { message } = req.body;
  if (typeof message !== "string" || !message.trim() || message.length > 12000) {
    return res.status(400).json({ error: "A nonempty message of at most 12000 characters is required." });
  }
  if (!groq) return res.status(503).json({ error: "The AI assistant is not configured. Set GROQ_API_KEY on the server." });
  const lifecycle = assistantRequest(res);

  // Set up SSE headers
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders();

  try {
    const messages = await assistantMessages(req);

    const stream = await getGroqClient().chat.completions.create({
      model: MODEL,
      messages,
      stream: true,
      max_tokens: 2048,
      temperature: 0.7,
    }, { signal: lifecycle.signal });

    let fullReply = "";
    let finishReason;

    for await (const chunk of stream) {
      if (lifecycle.disconnected.aborted) return;
      finishReason = chunk.choices?.[0]?.finish_reason || finishReason;
      const text = chunk.choices?.[0]?.delta?.content || "";
      if (text) {
        fullReply += text;
        res.write(`data: ${JSON.stringify({ token: text })}\n\n`);
      }
    }

    if (lifecycle.signal.aborted) lifecycle.signal.throwIfAborted();
    if (finishReason !== "stop") {
      res.write(`data: ${JSON.stringify({ error: "The AI provider did not finish the response. Try a shorter question." })}\n\n`);
    } else if (!fullReply.trim()) {
      res.write(
        `data: ${JSON.stringify({ error: "AI returned an empty response. Please try again." })}\n\n`,
      );
    } else {
      res.write(
        `data: ${JSON.stringify({ done: true, reply: fullReply })}\n\n`,
      );
    }
    res.end();
  } catch (err) {
    if (lifecycle.disconnected.aborted) return;
    const message = assistantFailure(err, lifecycle.deadline);
    console.error("Groq request failed:", err?.name, err?.status);
    if (res.headersSent) {
      res.write(
        `data: ${JSON.stringify({ error: message })}\n\n`,
      );
      res.end();
    } else {
      res.status(500).json({ error: message });
    }
  } finally {
    lifecycle.cleanup();
  }
});

// ── /api/chat-simple — non-streaming (for speak mode) ────────────────────────
app.post("/api/chat-simple", async (req, res) => {
  const { message } = req.body;
  if (typeof message !== "string" || !message.trim() || message.length > 12000) {
    return res.status(400).json({ error: "A nonempty message of at most 12000 characters is required." });
  }
  if (!groq) return res.status(503).json({ error: "The AI assistant is not configured. Set GROQ_API_KEY on the server." });
  const lifecycle = assistantRequest(res);

  try {
    const messages = await assistantMessages(req);

    const completion = await getGroqClient().chat.completions.create({
      model: MODEL,
      messages,
      max_tokens: 1024,
      temperature: 0.7,
    }, { signal: lifecycle.signal });

    const reply = completion.choices?.[0]?.message?.content || "";
    if (completion.choices?.[0]?.finish_reason !== "stop") {
      return res.status(502).json({ error: "The AI provider did not finish the response. Try a shorter question." });
    }
    if (!reply.trim()) return res.status(502).json({ error: "The AI provider returned an empty response. Try again." });
    res.json({ reply });
  } catch (err) {
    if (lifecycle.disconnected.aborted) return;
    const message = assistantFailure(err, lifecycle.deadline);
    console.error("Groq request failed:", err?.name, err?.status);
    res.status(500).json({ error: message });
  } finally {
    lifecycle.cleanup();
  }
});

// ── /api/tts — server-side TTS via Google Translate (supports all languages) ──
app.post("/api/tts", async (req, res) => {
  const { text, language } = req.body;
  if (!text) return res.json({ useBrowserTTS: true });

  try {
    const langCode = (language || "en-US").split("-")[0];

    // Split text into chunks Google TTS can handle (≤200 chars each)
    const chunks = splitTextForTTS(text, 190);
    const audioBuffers = [];

    for (const chunk of chunks) {
      const url = `https://translate.google.com/translate_tts?ie=UTF-8&tl=${langCode}&client=tw-ob&q=${encodeURIComponent(chunk)}`;
      const resp = await fetch(url, {
        headers: {
          Referer: "https://translate.google.com/",
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        },
      });
      if (resp.ok) {
        audioBuffers.push(Buffer.from(await resp.arrayBuffer()));
      } else {
        console.log(`[TTS] Google TTS returned ${resp.status} for chunk`);
      }
    }

    if (audioBuffers.length > 0) {
      const combined = Buffer.concat(audioBuffers);
      console.log(
        `[TTS] Generated ${combined.length} bytes of audio for "${text.slice(0, 40)}..." (${langCode})`,
      );
      return res.json({
        audio: combined.toString("base64"),
        mime: "audio/mpeg",
      });
    }
  } catch (err) {
    console.error("[TTS] Server TTS error:", err.message);
  }

  // Fallback: tell frontend to use browser speechSynthesis
  res.json({ useBrowserTTS: true, text, language });
});

// ── Helper: split text into TTS-friendly chunks ──────────────────────────────
function splitTextForTTS(text, maxLen) {
  if (text.length <= maxLen) return [text];

  const chunks = [];
  // Split on sentence boundaries first
  const sentences = text.match(/[^.!?।。！？\n]+[.!?।。！？\n]?\s*/g) || [text];
  let current = "";

  for (const s of sentences) {
    if ((current + s).length > maxLen) {
      if (current.trim()) chunks.push(current.trim());
      // If a single sentence > maxLen, split on commas/spaces
      if (s.length > maxLen) {
        const words = s.split(/(\s+)/);
        let part = "";
        for (const w of words) {
          if ((part + w).length > maxLen) {
            if (part.trim()) chunks.push(part.trim());
            part = w;
          } else {
            part += w;
          }
        }
        if (part.trim()) current = part;
        else current = "";
      } else {
        current = s;
      }
    } else {
      current += s;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks.length ? chunks : [text];
}

// ── Scheduled Meetings Persistence Helper (FastAPI platform_store) ───────────
const SCHEDULE_STORE_PATH = path.join(path.dirname(fileURLToPath(import.meta.url)), "scheduled_meetings.json");
const backendBaseUrl = () => (process.env.CONNECTVEE_MEETING_BACKEND_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");

async function loadScheduledMeetingsForAuth(authorization) {
  const resp = await fetch(`${backendBaseUrl()}/scheduled-meetings`, {
    headers: { Authorization: authorization },
    signal: AbortSignal.timeout(12000),
  });
  if (!resp.ok) {
    const body = await resp.json().catch(() => ({}));
    const err = new Error(body.detail || `Schedule store unavailable (${resp.status})`);
    err.status = resp.status;
    throw err;
  }
  const data = await resp.json();
  return Array.isArray(data.meetings) ? data.meetings : [];
}

async function persistScheduledMeeting(authorization, meeting) {
  const resp = await fetch(`${backendBaseUrl()}/scheduled-meetings`, {
    method: "POST",
    headers: { Authorization: authorization, "Content-Type": "application/json" },
    body: JSON.stringify(meeting),
    signal: AbortSignal.timeout(12000),
  });
  if (!resp.ok) {
    const body = await resp.json().catch(() => ({}));
    const err = new Error(body.detail || `Could not save schedule (${resp.status})`);
    err.status = resp.status;
    throw err;
  }
  const data = await resp.json();
  return data.meeting || meeting;
}

async function deletePersistedScheduledMeeting(authorization, meetingId) {
  const resp = await fetch(`${backendBaseUrl()}/scheduled-meetings/${encodeURIComponent(meetingId)}`, {
    method: "DELETE",
    headers: { Authorization: authorization },
    signal: AbortSignal.timeout(10000),
  });
  if (!resp.ok && resp.status !== 404) {
    const body = await resp.json().catch(() => ({}));
    const err = new Error(body.detail || `Could not delete schedule (${resp.status})`);
    err.status = resp.status;
    throw err;
  }
  return resp.ok;
}

// Keep legacy local cache strictly empty at startup; durable store is FastAPI platform_store (PostgreSQL in prod).
const scheduledMeetings = [];
function saveScheduledMeetings() {
  // No-op: authoritative persistence moved to FastAPI /scheduled-meetings (PostgreSQL in prod / SQLite in dev).
}

// ── Email configuration ──────────────────────────────────────────────────────
// Uses Brevo HTTPS API / Brevo SMTP / configured SMTP for real delivery, with Ethereal fallback in dev preview
const emailService = createEmailService();
void emailService.initEmailTransporter();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeParticipants(raw) {
  if (raw === undefined) return { valid: true, emails: [] };
  if (!Array.isArray(raw)) return { valid: false, error: "Invalid participants list." };
  const seen = new Set();
  const emails = [];
  for (const entry of raw) {
    if (typeof entry !== "string") return { valid: false, error: "Invalid participant email." };
    const clean = entry.trim().toLowerCase();
    if (!clean) continue;
    if (!EMAIL_RE.test(clean) || clean.length > 254) {
      return { valid: false, error: `Invalid email address: ${entry}` };
    }
    if (!seen.has(clean)) {
      seen.add(clean);
      emails.push(clean);
    }
  }
  return { valid: true, emails };
}

function normalizeTimeZone(tz) {
  if (typeof tz === "string" && tz.trim()) {
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: tz.trim() }).format(new Date());
      return tz.trim();
    } catch { /* fall through */ }
  }
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}

function sanitizeHttpOrigin(candidate, fallback) {
  if (typeof candidate === "string" && candidate.trim()) {
    try {
      const parsed = new URL(candidate.trim());
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return parsed.origin;
      }
    } catch { /* fall through */ }
  }
  return fallback;
}

function escapeHtml(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatScheduledDateTime(dateTimeIso, timeZone) {
  const dateObj = new Date(dateTimeIso);
  if (Number.isNaN(dateObj.getTime())) return { dateLabel: String(dateTimeIso), timeLabel: "", zoneLabel: timeZone };
  const dateLabel = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(dateObj);
  const timeLabel = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(dateObj);
  return { dateLabel, timeLabel, zoneLabel: timeZone };
}

function buildInvitationHtml({
  kind = "invite", // "invite" | "update" | "cancelled"
  title,
  description,
  dateLabel,
  timeLabel,
  timeZone,
  durationMinutes,
  organizerName,
  organizerEmail,
  roomId,
  joinUrl,
  loginBase,
  participants,
}) {
  const heading =
    kind === "cancelled"
      ? "Meeting Cancelled"
      : kind === "update"
        ? "Meeting Updated"
        : kind === "admission"
          ? "Admission Update"
          : "Meeting Invitation";
  const subtitle =
    kind === "cancelled"
      ? "This scheduled ConnectVee meeting has been cancelled by the host."
      : kind === "update"
        ? "The host updated the details for this ConnectVee meeting."
        : kind === "admission"
          ? "Your request to join this ConnectVee meeting has been reviewed by the host."
          : "You're invited to join an inclusive ConnectVee meeting.";
  const badgeColor = kind === "cancelled" ? "#ef4444" : "#38bdf8";

  return `
    <div style="font-family: Inter, 'Segoe UI', Arial, sans-serif; max-width: 620px; margin: 0 auto; background: #04070B; color: #FFFFFF; border-radius: 20px; overflow: hidden; border: 1px solid #1E293B;">
      <div style="background: linear-gradient(135deg, #080D14 0%, #0F172A 100%); padding: 28px 28px 22px; border-bottom: 1px solid #1E293B;">
        <table role="presentation" style="width: 100%; border-collapse: collapse;">
          <tr>
            <td>
              <span style="display: inline-block; font-size: 18px; font-weight: 700; letter-spacing: -0.02em; color: #FFFFFF;">
                <span style="color: #6CE5FF;">∞</span> ConnectVee
              </span>
            </td>
            <td style="text-align: right;">
              <span style="display: inline-block; padding: 4px 12px; border-radius: 999px; font-size: 11px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; background: rgba(56,189,248,0.14); color: ${badgeColor}; border: 1px solid rgba(56,189,248,0.3);">
                ${escapeHtml(heading)}
              </span>
            </td>
          </tr>
        </table>
        <p style="color: #94A3B8; margin: 14px 0 0; font-size: 13.5px; line-height: 1.5;">${escapeHtml(subtitle)}</p>
      </div>

      <div style="padding: 28px;">
        <h2 style="color: #FFFFFF; margin: 0 0 8px; font-size: 22px; font-weight: 600;">${escapeHtml(title)}</h2>
        ${description ? `<p style="color: #94A3B8; margin: 0 0 22px; font-size: 14px; line-height: 1.55;">${escapeHtml(description)}</p>` : `<div style="height: 14px;"></div>`}

        <div style="background: #080D14; border-radius: 16px; padding: 18px 20px; margin-bottom: 22px; border: 1px solid #1E293B;">
          <table role="presentation" style="width: 100%; border-collapse: collapse; font-size: 13.5px;">
            <tr>
              <td style="padding: 6px 0; color: #94A3B8; width: 130px;">Date</td>
              <td style="padding: 6px 0; color: #FFFFFF; font-weight: 600;">${escapeHtml(dateLabel)}</td>
            </tr>
            <tr>
              <td style="padding: 6px 0; color: #94A3B8;">Start Time</td>
              <td style="padding: 6px 0; color: #6CE5FF; font-weight: 600;">${escapeHtml(timeLabel)} (${escapeHtml(timeZone)})</td>
            </tr>
            <tr>
              <td style="padding: 6px 0; color: #94A3B8;">Duration</td>
              <td style="padding: 6px 0; color: #FFFFFF;">${escapeHtml(String(durationMinutes))} minutes</td>
            </tr>
            <tr>
              <td style="padding: 6px 0; color: #94A3B8;">Host</td>
              <td style="padding: 6px 0; color: #FFFFFF;">${escapeHtml(organizerName || "ConnectVee Host")}${organizerEmail ? ` &lt;${escapeHtml(organizerEmail)}&gt;` : ""}</td>
            </tr>
            <tr>
              <td style="padding: 6px 0; color: #94A3B8;">Meeting ID</td>
              <td style="padding: 6px 0; color: #FFFFFF; font-family: monospace; font-weight: 700;">${escapeHtml(roomId)}</td>
            </tr>
            ${participants?.length ? `
            <tr>
              <td style="padding: 6px 0; color: #94A3B8; vertical-align: top;">Invited</td>
              <td style="padding: 6px 0; color: #CBD5E1; font-size: 12.5px;">${escapeHtml(participants.join(", "))}</td>
            </tr>` : ""}
          </table>
        </div>

        ${kind !== "cancelled" ? `
          <div style="text-align: center; margin: 24px 0 18px;">
            <a href="${escapeHtml(joinUrl)}" style="display: inline-block; padding: 14px 36px; background: #38BDF8; color: #04070B; text-decoration: none; border-radius: 999px; font-weight: 700; font-size: 14.5px; letter-spacing: 0.01em;">
              Join ConnectVee Meeting
            </a>
          </div>
          <div style="background: #101824; border: 1px solid #1E293B; border-radius: 12px; padding: 14px 16px; font-size: 12px; color: #94A3B8; line-height: 1.55;">
            <strong style="color: #FFFFFF;">Authentication Required:</strong> Sign in or create a ConnectVee account before joining. You will be taken directly to the Pre-Join Lobby to test your camera and microphone and select Normal or Inclusive Mode.
          </div>
          <p style="color: #64748B; font-size: 11px; word-break: break-all; margin: 14px 0 0; text-align: center;">
            Direct invite link: <a href="${escapeHtml(joinUrl)}" style="color: #38BDF8;">${escapeHtml(joinUrl)}</a>
          </p>
        ` : ""}
      </div>

      <div style="border-top: 1px solid #1E293B; padding: 14px 28px; background: #080D14; text-align: center;">
        <p style="color: #64748B; font-size: 11px; margin: 0;">
          ConnectVee • <a href="${escapeHtml(loginBase)}" style="color: #38BDF8; text-decoration: none;">Open ConnectVee Portal</a>
        </p>
      </div>
    </div>
  `;
}

async function dispatchScheduleEmails({
  kind = "invite",
  meeting,
  participants,
  loginBase,
  tokenMap = {},
}) {
  const results = [];
  const previewUrls = [];
  if (!participants || participants.length === 0) {
    return { emailResults: results, previewUrls, emailMode: emailService.getState().emailMode };
  }

  const timeZone = normalizeTimeZone(meeting.timeZone);
  const { dateLabel, timeLabel } = formatScheduledDateTime(meeting.dateTime, timeZone);

  const subjectPrefix =
    kind === "cancelled" ? "Cancelled" : kind === "update" ? "Updated" : "Meeting Invitation";

  for (const recipientEmail of participants) {
    const token = tokenMap[recipientEmail] || meeting.inviteToken || "";
    const joinUrl =
      `${loginBase}/signin?redirect=meeting&room=${encodeURIComponent(meeting.roomId)}` +
      `&meetingName=${encodeURIComponent(meeting.title)}` +
      (token ? `&invite=${encodeURIComponent(token)}` : "");
    const htmlBody = buildInvitationHtml({
      kind,
      title: meeting.title,
      description: meeting.description,
      dateLabel,
      timeLabel,
      timeZone,
      durationMinutes: meeting.durationMinutes || 60,
      organizerName: meeting.organizer?.name,
      organizerEmail: meeting.organizer?.email,
      roomId: meeting.roomId,
      joinUrl,
      loginBase,
      participants,
    });
    try {
      const { info, mode } = await emailService.sendMailWithRetry((senderAddress) => ({
        from: `"ConnectVee" <${senderAddress}>`,
        to: recipientEmail,
        subject: `${subjectPrefix}: ${meeting.title} (${timeLabel})`,
        html: htmlBody,
      }));

      const isRealProvider = mode === "brevo-api" || mode === "brevo" || mode === "smtp";
      const accepted = Array.isArray(info?.accepted) ? info.accepted.length > 0 : true;
      let previewUrl = null;
      if (mode === "ethereal") {
        previewUrl = nodemailer.getTestMessageUrl(info) || null;
        if (previewUrl) previewUrls.push(previewUrl);
      }

      if (isRealProvider && accepted) {
        results.push({ email: recipientEmail, sent: true, status: "sent", previewUrl: null });
      } else if (mode === "ethereal" && previewUrl) {
        results.push({
          email: recipientEmail,
          sent: false,
          status: "preview",
          previewUrl,
          error: "SMTP provider not configured; preview link generated only.",
        });
      } else {
        results.push({
          email: recipientEmail,
          sent: false,
          status: "failed",
          error: "Email provider did not accept recipient.",
        });
      }
    } catch (err) {
      results.push({
        email: recipientEmail,
        sent: false,
        status: "failed",
        error: formatEmailFailure(err),
      });
    }
  }

  return { emailResults: results, previewUrls, emailMode: emailService.getState().emailMode };
}

// POST /api/schedule — Create a scheduled meeting and email participants
app.post("/api/schedule", async (req, res) => {
  try {
    const {
      title,
      description,
      dateTime,
      durationMinutes: rawDuration,
      timeZone: rawTimeZone,
      participants: rawParticipants,
      loginUrl,
      meetingUrl,
    } = req.body;

    if (!title || typeof title !== "string" || !title.trim() || !dateTime) {
      return res.status(400).json({ error: "Meeting title and date/time are required." });
    }
    const parsedDate = new Date(dateTime);
    if (Number.isNaN(parsedDate.getTime())) {
      return res.status(400).json({ error: "Invalid scheduled date/time." });
    }

    const normalizedParticipants = normalizeParticipants(rawParticipants);
    if (!normalizedParticipants.valid) {
      return res.status(400).json({ error: normalizedParticipants.error });
    }
    const participants = normalizedParticipants.emails;
    const durationMinutes =
      Number.isFinite(Number(rawDuration)) && Number(rawDuration) >= 5 && Number(rawDuration) <= 480
        ? Math.round(Number(rawDuration))
        : 60;
    const timeZone = normalizeTimeZone(rawTimeZone);

    const meetingId = `mtg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const authorization = req.get("authorization");
    if (!authorization) return res.status(401).json({ error: "Sign in to schedule a meeting." });

    const roomInviteToken = crypto.randomBytes(18).toString("base64url");
    const tokenMap = {};
    const inviteTokenPayload = [{ token: roomInviteToken, email: null }];
    for (const participantEmail of participants) {
      const perUserToken = crypto.randomBytes(18).toString("base64url");
      tokenMap[participantEmail] = perUserToken;
      inviteTokenPayload.push({ token: perUserToken, email: participantEmail });
    }

    const admission = await fetch((process.env.CONNECTVEE_MEETING_BACKEND_URL || "http://127.0.0.1:8000") + "/create-room", {
      method: "POST",
      headers: { Authorization: authorization, "Content-Type": "application/json" },
      body: JSON.stringify({
        meeting_name: title.trim(),
        scheduled_at: parsedDate.toISOString(),
        duration_minutes: durationMinutes,
        invited_emails: participants,
        invite_tokens: inviteTokenPayload,
        require_auth: true,
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!admission.ok) return res.status(admission.status).json({ error: "Could not create an authenticated meeting." });
    const created = await admission.json();
    const roomId = created.room_id;

    const fallbackLogin = sanitizeHttpOrigin(loginUrl || req.get("origin"), `http://${LAN_IP}:5173`);
    const fallbackMeeting = sanitizeHttpOrigin(meetingUrl, `http://${LAN_IP}:5174`);
    const meetingBase = process.env.CONNECTVEE_MEETING_APP_URL || fallbackMeeting;
    const loginBase = process.env.CONNECTVEE_LOGIN_APP_URL || fallbackLogin;

    const joinUrl = `${loginBase}/signin?redirect=meeting&room=${encodeURIComponent(roomId)}&meetingName=${encodeURIComponent(title.trim())}&invite=${encodeURIComponent(roomInviteToken)}`;
    const hostUrl = `${meetingBase}/meeting?name=${encodeURIComponent(title.trim())}&room=${encodeURIComponent(roomId)}`;

    const meeting = {
      id: meetingId,
      roomId,
      title: title.trim(),
      description: typeof description === "string" ? description.trim() : "",
      dateTime: parsedDate.toISOString(),
      durationMinutes,
      timeZone,
      participants,
      organizer: { name: created.name, email: created.account_email },
      ownerUid: created.account_uid,
      inviteToken: roomInviteToken,
      inviteTokensByEmail: tokenMap,
      meetingUrl: joinUrl,
      joinUrl,
      hostUrl,
      loginBase,
      emailResults: [],
      createdAt: new Date().toISOString(),
    };

    const { emailResults, previewUrls, emailMode: providerMode } = await dispatchScheduleEmails({
      kind: "invite",
      meeting,
      participants,
      loginBase,
      tokenMap,
    });
    meeting.emailResults = emailResults;
    await persistScheduledMeeting(authorization, meeting);

    const { inviteTokensByEmail: _hiddenTokens, ownerUid: _hiddenUid, ...publicMeeting } = meeting;
    return res.json({
      success: true,
      meeting: publicMeeting,
      roomId,
      joinUrl,
      hostUrl,
      emailResults,
      emailMode: providerMode,
      previewUrls,
    });
  } catch (err) {
    console.error("Schedule error:", err?.message || err);
    return res.status(err?.status && err.status >= 400 && err.status < 600 ? err.status : 500).json({
      error: err?.message || "Failed to schedule meeting.",
    });
  }
});

// Retry failed/pending invitation emails for a scheduled meeting
app.post("/api/schedule/:id/retry-invites", async (req, res) => {
  const identity = await scheduleIdentity(req, res);
  if (!identity) return;
  let userMeetings;
  try {
    userMeetings = await loadScheduledMeetingsForAuth(req.get("authorization"));
  } catch (err) {
    return res.status(err?.status || 503).json({ error: err?.message || "Schedule storage unavailable." });
  }
  const meeting = userMeetings.find((m) => m.id === req.params.id && m.ownerUid === identity.uid);
  if (!meeting) return res.status(404).json({ error: "Scheduled meeting not found." });

  const requestedEmails = Array.isArray(req.body?.emails) ? req.body.emails : null;
  const retryList = requestedEmails
    ? meeting.participants.filter((p) => requestedEmails.includes(p))
    : meeting.participants.filter((p) => {
        const existing = meeting.emailResults?.find((r) => r.email === p);
        return !existing || !existing.sent;
      });
  if (retryList.length === 0) {
    return res.json({ emailResults: meeting.emailResults || [], emailMode: emailService.getState().emailMode, previewUrls: [] });
  }
  const loginBase = process.env.CONNECTVEE_LOGIN_APP_URL || meeting.loginBase || sanitizeHttpOrigin(req.get("origin"), `http://${LAN_IP}:5173`);
  const { emailResults, previewUrls, emailMode: providerMode } = await dispatchScheduleEmails({
    kind: "invite",
    meeting,
    participants: retryList,
    loginBase,
    tokenMap: meeting.inviteTokensByEmail || {},
  });
  const merged = new Map((meeting.emailResults || []).map((item) => [item.email, item]));
  for (const item of emailResults) merged.set(item.email, item);
  meeting.emailResults = Array.from(merged.values());
  try {
    await persistScheduledMeeting(req.get("authorization"), meeting);
  } catch (err) {
    return res.status(err?.status || 503).json({ error: err?.message || "Could not update schedule." });
  }
  return res.json({ emailResults: meeting.emailResults, emailMode: providerMode, previewUrls });
});

// PATCH /api/schedule/:id — Update scheduled meeting & notify invited participants
app.patch("/api/schedule/:id", async (req, res) => {
  const identity = await scheduleIdentity(req, res);
  if (!identity) return;
  let userMeetings;
  try {
    userMeetings = await loadScheduledMeetingsForAuth(req.get("authorization"));
  } catch (err) {
    return res.status(err?.status || 503).json({ error: err?.message || "Schedule storage unavailable." });
  }
  const meeting = userMeetings.find((m) => m.id === req.params.id && m.ownerUid === identity.uid);
  if (!meeting) return res.status(404).json({ error: "Scheduled meeting not found." });

  const nextTitle = typeof req.body?.title === "string" && req.body.title.trim() ? req.body.title.trim() : meeting.title;
  const nextDesc = typeof req.body?.description === "string" ? req.body.description.trim() : meeting.description;
  const nextDateIso = req.body?.dateTime ? new Date(req.body.dateTime) : new Date(meeting.dateTime);
  if (Number.isNaN(nextDateIso.getTime())) {
    return res.status(400).json({ error: "Invalid scheduled date/time." });
  }
  const nextDuration =
    req.body?.durationMinutes !== undefined && Number.isFinite(Number(req.body.durationMinutes))
      ? Math.min(480, Math.max(5, Math.round(Number(req.body.durationMinutes))))
      : meeting.durationMinutes || 60;
  const nextTz = req.body?.timeZone ? normalizeTimeZone(req.body.timeZone) : meeting.timeZone;

  let nextParticipants = meeting.participants || [];
  if (req.body?.participants !== undefined) {
    const normalized = normalizeParticipants(req.body.participants);
    if (!normalized.valid) return res.status(400).json({ error: normalized.error });
    nextParticipants = normalized.emails;
  }

  meeting.inviteTokensByEmail = meeting.inviteTokensByEmail || {};
  const addedTokens = [];
  for (const email of nextParticipants) {
    if (!meeting.inviteTokensByEmail[email]) {
      const tok = crypto.randomBytes(18).toString("base64url");
      meeting.inviteTokensByEmail[email] = tok;
      addedTokens.push({ token: tok, email });
    }
  }

  meeting.title = nextTitle;
  meeting.description = nextDesc;
  meeting.dateTime = nextDateIso.toISOString();
  meeting.durationMinutes = nextDuration;
  meeting.timeZone = nextTz;
  meeting.participants = nextParticipants;
  meeting.updatedAt = new Date().toISOString();

  await fetch((process.env.CONNECTVEE_MEETING_BACKEND_URL || "http://127.0.0.1:8000") + `/room/${encodeURIComponent(meeting.roomId)}/schedule`, {
    method: "PATCH",
    headers: { Authorization: req.get("authorization"), "Content-Type": "application/json" },
    body: JSON.stringify({
      meeting_name: meeting.title,
      scheduled_at: meeting.dateTime,
      duration_minutes: meeting.durationMinutes,
      invited_emails: meeting.participants,
      invite_tokens: addedTokens,
    }),
    signal: AbortSignal.timeout(5000),
  }).catch(() => {});

  const loginBase = process.env.CONNECTVEE_LOGIN_APP_URL || meeting.loginBase || sanitizeHttpOrigin(req.get("origin"), `http://${LAN_IP}:5173`);
  const { emailResults, previewUrls, emailMode: providerMode } = await dispatchScheduleEmails({
    kind: "update",
    meeting,
    participants: meeting.participants,
    loginBase,
    tokenMap: meeting.inviteTokensByEmail,
  });
  meeting.emailResults = emailResults;
  try {
    await persistScheduledMeeting(req.get("authorization"), meeting);
  } catch (err) {
    return res.status(err?.status || 503).json({ error: err?.message || "Could not update schedule." });
  }
  const { inviteTokensByEmail: _hiddenTokens, ownerUid: _hiddenUid, ...publicMeeting } = meeting;
  return res.json({ success: true, meeting: publicMeeting, emailResults, previewUrls, emailMode: providerMode });
});

// GET /api/schedule — List all scheduled meetings
async function scheduleIdentity(req, res) {
  const authorization = req.get("authorization");
  if (!authorization) { res.status(401).json({ error: "Sign in required." }); return null; }
  const identityUrl = (process.env.CONNECTVEE_MEETING_BACKEND_URL || "http://127.0.0.1:8000") + "/meeting-identity";
  let lastErr = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(identityUrl, {
        headers: { Authorization: authorization },
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        const msg = response.status >= 500
          ? (body.detail || "Firebase identity verification unavailable on meeting backend.")
          : (body.detail || "Sign in required.");
        res.status(response.status).json({ error: msg });
        return null;
      }
      return await response.json();
    } catch (err) {
      lastErr = err;
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 600));
      }
    }
  }
  console.warn("[scheduleIdentity] Meeting backend check failed:", lastErr?.message || lastErr);
  res.status(503).json({ error: "Identity verification unavailable. Check that the Python backend is running." });
  return null;
}
app.get("/api/schedule", async (req, res) => {
  const identity = await scheduleIdentity(req, res);
  if (!identity) return;
  try {
    const rawMeetings = await loadScheduledMeetingsForAuth(req.get("authorization"));
    const meetings = rawMeetings
      .filter((m) => m.ownerUid === identity.uid || (identity.email && m.participants.includes(identity.email.toLowerCase())))
      .map(({ ownerUid, inviteTokensByEmail, ...meeting }) => meeting);
    meetings.sort((a, b) => new Date(a.dateTime) - new Date(b.dateTime));
    return res.json({ meetings, emailMode: emailService.getState().emailMode });
  } catch (err) {
    return res.status(err?.status || 503).json({ error: err?.message || "Schedule storage unavailable." });
  }
});

app.delete("/api/schedule/:id", async (req, res) => {
  const identity = await scheduleIdentity(req, res);
  if (!identity) return;
  let userMeetings;
  try {
    userMeetings = await loadScheduledMeetingsForAuth(req.get("authorization"));
  } catch (err) {
    return res.status(err?.status || 503).json({ error: err?.message || "Schedule storage unavailable." });
  }
  const cancelledMeeting = userMeetings.find((m) => m.id === req.params.id && m.ownerUid === identity.uid);
  if (!cancelledMeeting) return res.status(404).json({ error: "Meeting not found" });
  try {
    const room = cancelledMeeting.roomId;
    const closed = await fetch(`${backendBaseUrl()}/room/` + encodeURIComponent(room), {
      method: "DELETE", headers: { Authorization: req.get("authorization") }, signal: AbortSignal.timeout(5000),
    });
    if (!closed.ok && closed.status !== 404) return res.status(closed.status).json({ error: "Could not cancel meeting." });
    await deletePersistedScheduledMeeting(req.get("authorization"), cancelledMeeting.id);

    let cancellationResults = [];
    if (cancelledMeeting.participants?.length > 0 && new Date(cancelledMeeting.dateTime).getTime() > Date.now() - 3600000) {
      const loginBase = process.env.CONNECTVEE_LOGIN_APP_URL || cancelledMeeting.loginBase || `http://${LAN_IP}:5173`;
      const dispatched = await dispatchScheduleEmails({
        kind: "cancelled",
        meeting: cancelledMeeting,
        participants: cancelledMeeting.participants,
        loginBase,
      });
      cancellationResults = dispatched.emailResults;
    }
    res.json({ success: true, cancellationResults });
  } catch {
    res.status(503).json({ error: "Meeting cancellation unavailable." });
  }
});

import { networkInterfaces } from "os";

function getLocalIP() {
  const nets = networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const iface of nets[name]) {
      if (iface.family === "IPv4" && !iface.internal) return iface.address;
    }
  }
  return "localhost";
}

// Bind to 0.0.0.0 so the server is reachable from other machines on the LAN
app.listen(PORT, "0.0.0.0", () => {
  const ip = getLocalIP();
  console.log(`\n✅ ConnectVee AI Backend running`);
  console.log(`   Local:   http://localhost:${PORT}`);
  console.log(
    `   Network: http://${ip}:${PORT}  ← share this with LAN clients`,
  );
  console.log(`   Model: ${MODEL} (Groq — ultra-fast inference)`);
  console.log(`   Search: SerpAPI (live Google results)`);
  console.log(`   Endpoints:`);
  console.log(`     POST /api/chat        (streaming SSE + live search)`);
  console.log(`     POST /api/chat-simple  (non-streaming + live search)`);
  console.log(`     POST /api/tts          (browser TTS info)`);
  console.log(`     POST /api/schedule     (schedule meeting + email invites)`);
  console.log(`     GET  /api/schedule     (list scheduled meetings)`);
  console.log(`     GET  /health\n`);
});
