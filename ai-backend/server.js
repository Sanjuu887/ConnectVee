// ai-backend/server.js — ConnectVee AI Assistant backend
// Uses SerpAPI for live Google search + Groq for ultra-fast LLM responses

import express from "express";
import cors from "cors";
import Groq from "groq-sdk";
import nodemailer from "nodemailer";
import os from "os";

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

const PORT = 3001;

// ── Groq configuration ──────────────────────────────────────────────────────
const GROQ_API_KEY =
  process.env.GROQ_API_KEY ||
  ""; // PLACEHOLDER: Enter your Groq API Key here (e.g., gsk_...)

const groq = new Groq({ apiKey: GROQ_API_KEY });
const MODEL = process.env.AI_MODEL || "llama-3.3-70b-versatile";

// ── SerpAPI configuration ────────────────────────────────────────────────────
const SERPAPI_KEY =
  process.env.SERPAPI_KEY ||
  ""; // PLACEHOLDER: Enter your SerpAPI Key here for live Google Search integration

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
    const resp = await groq.chat.completions.create({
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
      console.log(
        `[AI] (English keywords found) Translated for search → "${searchQuery.slice(0, 60)}"`,
      );
    } else {
      // Translate to English so we can: 1) check patterns  2) get better search results
      const englishQuery = await translateToEnglish(message);
      console.log(
        `[AI] Translated "${message.slice(0, 40)}..." → "${englishQuery.slice(0, 60)}"`,
      );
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

// CORS: allow all origins for LAN deployment where clients connect via host IP
const CORS_ORIGINS = process.env.CORS_ORIGINS || "*";
app.use(
  cors({
    origin:
      CORS_ORIGINS === "*"
        ? true
        : CORS_ORIGINS.split(",").map((o) => o.trim()),
    credentials: true,
  }),
);
console.log(`[ai-backend] CORS origins: ${CORS_ORIGINS}`);

app.use(express.json({ limit: "2mb" }));

// ── Health check ─────────────────────────────────────────────────────────────
app.get("/health", (_req, res) => res.json({ status: "ok", model: MODEL }));

// ── /api/chat  — streaming SSE endpoint ──────────────────────────────────────
app.post("/api/chat", async (req, res) => {
  const { message, language, systemOverride } = req.body;
  if (!message) return res.status(400).json({ error: "message is required" });

  // Set up SSE headers
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders();

  try {
    const messages = await buildMessages(message, systemOverride, language);

    const stream = await groq.chat.completions.create({
      model: MODEL,
      messages,
      stream: true,
      max_tokens: 1024,
      temperature: 0.7,
    });

    let fullReply = "";

    for await (const chunk of stream) {
      const text = chunk.choices?.[0]?.delta?.content || "";
      if (text) {
        fullReply += text;
        res.write(`data: ${JSON.stringify({ token: text })}\n\n`);
      }
    }

    if (!fullReply.trim()) {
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
    console.error("Groq error:", err.message);
    if (res.headersSent) {
      res.write(
        `data: ${JSON.stringify({ error: err.message || "AI request failed" })}\n\n`,
      );
      res.end();
    } else {
      res.status(500).json({ error: err.message || "AI request failed" });
    }
  }
});

// ── /api/chat-simple — non-streaming (for speak mode) ────────────────────────
app.post("/api/chat-simple", async (req, res) => {
  const { message, language, systemOverride } = req.body;
  if (!message) return res.status(400).json({ error: "message is required" });

  try {
    const messages = await buildMessages(message, systemOverride, language);

    const completion = await groq.chat.completions.create({
      model: MODEL,
      messages,
      max_tokens: 512,
      temperature: 0.7,
    });

    const reply = completion.choices?.[0]?.message?.content || "";
    res.json({ reply: reply || "No response from AI. Please try again." });
  } catch (err) {
    console.error("Groq error:", err.message);
    res.status(500).json({ error: err.message || "AI request failed" });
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

// ── Scheduled Meetings Store ─────────────────────────────────────────────────
const scheduledMeetings = [];

// ── Email configuration ──────────────────────────────────────────────────────
// Uses Brevo (Sendinblue) SMTP — free 300 emails/day, sends to any inbox
let emailTransporter = null;
let emailSender = "";
let emailMode = "none"; // "brevo" | "ethereal" | "none"

async function initEmailTransporter() {
  // 1. Brevo SMTP — free, sends to any real email address
  const brevoKey = process.env.BREVO_SMTP_KEY || ""; // PLACEHOLDER: Enter your Brevo SMTP key (e.g. master SMTP key)
  const brevoLogin = process.env.BREVO_LOGIN || ""; // PLACEHOLDER: Enter your Brevo SMTP login email address
  if (brevoKey) {
    emailTransporter = nodemailer.createTransport({
      host: "smtp-relay.brevo.com",
      port: 587,
      secure: false,
      auth: { user: brevoLogin, pass: brevoKey },
    });
    try {
      await emailTransporter.verify();
      emailSender = process.env.BREVO_SENDER || ""; // PLACEHOLDER: Enter your Brevo verified sender email address
      emailMode = "brevo";
      console.log(`   ✅ Email: Brevo SMTP (real delivery to any inbox)`);
      return;
    } catch (err) {
      console.error(`   ⚠️  Brevo SMTP failed: ${err.message}`);
      emailTransporter = null;
    }
  }

  // 2. Fallback: Ethereal test account (emails captured but not delivered)
  try {
    const testAccount = await nodemailer.createTestAccount();
    emailTransporter = nodemailer.createTransport({
      host: "smtp.ethereal.email",
      port: 587,
      secure: false,
      auth: { user: testAccount.user, pass: testAccount.pass },
    });
    emailSender = testAccount.user;
    emailMode = "ethereal";
    console.log(`   📧 Email: Ethereal test account (preview only)`);
  } catch (err) {
    console.error("   ⚠️  Email init failed:", err.message);
    emailMode = "none";
  }
}

// Initialize email on startup
initEmailTransporter();

// POST /api/schedule — Create a scheduled meeting and email participants
app.post("/api/schedule", async (req, res) => {
  try {
    const {
      title,
      description,
      dateTime,
      participants,
      organizer,
      meetingUrl,
    } = req.body;

    if (!title || !dateTime) {
      return res
        .status(400)
        .json({ error: "Title and date/time are required." });
    }

    const meetingId = `mtg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    // Generate a unique room ID (8-char UUID) so participants can join directly
    const roomId = `${Date.now().toString(36).slice(-4)}${Math.random().toString(36).slice(2, 6)}`;

    // Build meeting URLs with LAN IP so other laptops can join via email link.
    const meetingBase = `http://${LAN_IP}:5174`;
    const loginBase = `http://${LAN_IP}:5173`;
    // joinUrl → landing page (login first), then auto-redirect to meeting
    const joinUrl = `${loginBase}/signin?redirect=meeting&room=${roomId}&name=${encodeURIComponent(title)}`;
    // hostUrl → direct meeting link for the organizer (already logged in)
    const hostUrl = `${meetingBase}/meeting?name=${encodeURIComponent(title)}&room=${roomId}&host=true`;

    const meeting = {
      id: meetingId,
      roomId,
      title,
      description: description || "",
      dateTime,
      participants: participants || [],
      organizer: organizer || {},
      meetingUrl: meetingUrl || "",
      joinUrl,
      hostUrl,
      createdAt: new Date().toISOString(),
    };
    scheduledMeetings.push(meeting);

    // Try to send emails to all participants
    const emailResults = [];
    const previewUrls = [];
    const formattedDate = new Date(dateTime).toLocaleString("en-US", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZoneName: "short",
    });

    const emailHtml = (recipientEmail) => `
      <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #0a0a1a; border-radius: 16px; overflow: hidden; border: 1px solid #1e1e3a;">
        <div style="background: linear-gradient(135deg, #3b82f6, #8b5cf6); padding: 32px 24px; text-align: center;">
          <h1 style="color: white; margin: 0; font-size: 24px;">📹 Meeting Invitation</h1>
          <p style="color: rgba(255,255,255,0.8); margin: 8px 0 0; font-size: 14px;">You've been invited to a ConnectVee meeting</p>
        </div>
        <div style="padding: 32px 24px; color: #e0e0e0;">
          <h2 style="color: #60a5fa; margin-top: 0; font-size: 22px;">${title}</h2>
          ${description ? `<p style="color: #a0a0b0; margin-bottom: 24px;">${description}</p>` : ""}
          <div style="background: #111128; border-radius: 12px; padding: 20px; margin-bottom: 24px; border: 1px solid #1e1e3a;">
            <div style="margin-bottom: 12px;">
              <span style="color: #8b8ba0; font-size: 12px; text-transform: uppercase;">📅 When</span><br/>
              <span style="color: #fff; font-size: 16px; font-weight: 600;">${formattedDate}</span>
            </div>
            <div style="margin-bottom: 12px;">
              <span style="color: #8b8ba0; font-size: 12px; text-transform: uppercase;">👤 Organized by</span><br/>
              <span style="color: #fff; font-size: 14px;">${organizer?.name || "ConnectVee User"} (${organizer?.email || ""})</span>
            </div>
            <div style="margin-bottom: 12px;">
              <span style="color: #8b8ba0; font-size: 12px; text-transform: uppercase;">🔑 Meeting Code</span><br/>
              <span style="color: #fbbf24; font-size: 16px; font-weight: 700; letter-spacing: 1px;">${roomId}</span>
            </div>
            ${participants.length > 1 ? `<div><span style="color: #8b8ba0; font-size: 12px; text-transform: uppercase;">👥 Participants</span><br/><span style="color: #c0c0d0; font-size: 13px;">${participants.join(", ")}</span></div>` : ""}
          </div>
          <div style="text-align: center; margin: 28px 0;">
            <a href="${joinUrl}" style="display: inline-block; padding: 16px 48px; background: linear-gradient(135deg, #3b82f6, #2563eb); color: white; text-decoration: none; border-radius: 14px; font-weight: 700; font-size: 16px; box-shadow: 0 4px 20px rgba(59,130,246,0.4); letter-spacing: 0.5px;">🎥 Join Meeting</a>
          </div>
          <div style="background: #0d0d24; border: 2px dashed #fbbf24; border-radius: 12px; padding: 16px; margin: 20px 0; text-align: center;">
            <span style="color: #8b8ba0; font-size: 12px; text-transform: uppercase; display: block; margin-bottom: 6px;">📋 Meeting Code</span>
            <span style="color: #fbbf24; font-size: 28px; font-weight: 800; letter-spacing: 3px; font-family: monospace;">${roomId}</span>
            <p style="color: #8b8ba0; font-size: 11px; margin: 8px 0 0;">Share this code with anyone to join</p>
          </div>
          <p style="color: #8b8ba0; font-size: 12px; text-align: center; margin-top: 8px;">
            Click the button above to sign in and join, or enter the code in ConnectVee.
          </p>
          <div style="border-top: 1px solid #1e1e3a; margin-top: 24px; padding-top: 16px;">
            <p style="color: #6b6b80; font-size: 11px; text-align: center; margin: 0;">Sent via ConnectVee • <a href="${loginBase}" style="color: #60a5fa; text-decoration: none;">Open App</a></p>
          </div>
        </div>
      </div>
    `;

    if (emailTransporter && participants?.length > 0) {
      // ── Send via nodemailer (Brevo or Ethereal) ──
      for (const recipientEmail of participants) {
        try {
          const info = await emailTransporter.sendMail({
            from: `"ConnectVee" <${emailSender}>`,
            to: recipientEmail,
            subject: `📅 Meeting Invitation: ${title}`,
            html: emailHtml(recipientEmail),
          });

          // For Ethereal, get the preview URL
          let previewUrl = null;
          if (emailMode === "ethereal") {
            previewUrl = nodemailer.getTestMessageUrl(info) || null;
            if (previewUrl) previewUrls.push(previewUrl);
          }

          emailResults.push({ email: recipientEmail, sent: true, previewUrl });
          console.log(
            `   ✉️  Email sent to ${recipientEmail}${previewUrl ? ` → ${previewUrl}` : ""}`,
          );
        } catch (err) {
          console.error(
            `   ❌ Failed to email ${recipientEmail}:`,
            err.message,
          );
          emailResults.push({
            email: recipientEmail,
            sent: false,
            error: err.message,
          });
        }
      }
    } else if (participants?.length > 0) {
      console.log(`\n📅 Scheduled: "${title}" at ${formattedDate}`);
      console.log(`   Participants: ${participants.join(", ")}`);
      console.log(`   (No email transporter available)\n`);
      participants.forEach((e) =>
        emailResults.push({
          email: e,
          sent: false,
          error: "Email transporter not available",
        }),
      );
    }

    return res.json({
      success: true,
      meeting,
      roomId,
      joinUrl,
      hostUrl,
      emailResults,
      emailMode,
      previewUrls,
    });
  } catch (err) {
    console.error("Schedule error:", err);
    return res.status(500).json({ error: "Failed to schedule meeting." });
  }
});

// GET /api/schedule — List all scheduled meetings
app.get("/api/schedule", (req, res) => {
  const userEmail = req.query.email;
  let meetings = scheduledMeetings;
  if (userEmail) {
    meetings = scheduledMeetings.filter(
      (m) =>
        m.organizer?.email === userEmail || m.participants.includes(userEmail),
    );
  }
  // Sort by dateTime ascending
  meetings.sort((a, b) => new Date(a.dateTime) - new Date(b.dateTime));
  res.json({ meetings });
});

// DELETE /api/schedule/:id — Cancel a scheduled meeting
app.delete("/api/schedule/:id", (req, res) => {
  const idx = scheduledMeetings.findIndex((m) => m.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: "Meeting not found" });
  scheduledMeetings.splice(idx, 1);
  res.json({ success: true });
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
