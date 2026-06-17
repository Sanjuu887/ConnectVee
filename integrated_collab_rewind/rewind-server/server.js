const express = require("express");
const WebSocket = require("ws");
const cors = require("cors");
const http = require("http");
const os = require("os");

const app = express();

// CORS: allow all origins for LAN deployment (clients connect via host IP)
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
console.log(`[rewind-server] CORS origins: ${CORS_ORIGINS}`);

app.use(express.static("public"));

const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

// Store active connections and streaming data
const peers = new Map();
const streamBuffer = new Map(); // DVR buffer: stores video chunks with timestamps
const hostSessions = new Map(); // Track stream start time for each host
const meetingCodes = new Map(); // meetingCode -> hostId
const MAX_BUFFER_SIZE = 1800; // Keep last 30 minutes (60 chunks per minute)

// Generate a short readable meeting code like "ABC123"
function generateMeetingCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i++)
    code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

// Count participants connected to a host
function countParticipants(hostId) {
  let count = 1; // host itself
  peers.forEach((peer) => {
    if (peer.role === "client" && peer.hostId === hostId) count++;
  });
  return count;
}

// Broadcast participant count to all peers in a meeting
function broadcastParticipantCount(hostId) {
  const count = countParticipants(hostId);
  peers.forEach((peer) => {
    if (
      (peer.clientId === hostId ||
        (peer.role === "client" && peer.hostId === hostId)) &&
      peer.ws.readyState === WebSocket.OPEN
    ) {
      peer.ws.send(JSON.stringify({ type: "participant-count", count }));
    }
  });
}

class StreamBuffer {
  constructor(maxSize = MAX_BUFFER_SIZE) {
    this.chunks = [];
    this.audioChunks = [];
    this.maxSize = maxSize;
    this.timestamps = [];
    this.audioTimestamps = [];
    this.streamStartTime = Date.now();
    this.duration = 0; // Total duration in ms
    this.audioData = []; // Store all audio data for recording
  }

  addChunk(data, timestamp, type = "video") {
    if (type === "audio") {
      this.audioChunks.push(data);
      this.audioTimestamps.push(timestamp);
      this.audioData.push(data);

      if (this.audioChunks.length > this.maxSize) {
        this.audioChunks.shift();
        this.audioTimestamps.shift();
      }
    } else {
      this.chunks.push(data);
      this.timestamps.push(timestamp);

      if (this.chunks.length > this.maxSize) {
        this.chunks.shift();
        this.timestamps.shift();
      }
    }

    this.duration = timestamp - this.streamStartTime;
  }

  getChunks(fromTime = null) {
    if (fromTime === null) {
      return {
        chunks: this.chunks,
        timestamps: this.timestamps,
        audioChunks: this.audioChunks,
        audioTimestamps: this.audioTimestamps,
      };
    }

    const startIdx = this.timestamps.findIndex((t) => t >= fromTime);
    if (startIdx === -1)
      return {
        chunks: [],
        timestamps: [],
        audioChunks: [],
        audioTimestamps: [],
      };

    return {
      chunks: this.chunks.slice(startIdx),
      timestamps: this.timestamps.slice(startIdx),
      audioChunks: this.audioChunks,
      audioTimestamps: this.audioTimestamps,
    };
  }

  getChunkAtTime(relativeTime) {
    const targetTime = this.streamStartTime + relativeTime;
    const idx = this.timestamps.findIndex((t) => t >= targetTime);
    if (idx === -1) {
      return {
        chunk: this.chunks[this.chunks.length - 1],
        timestamp: this.timestamps[this.timestamps.length - 1],
      };
    }
    return { chunk: this.chunks[idx], timestamp: this.timestamps[idx] };
  }

  clear() {
    this.chunks = [];
    this.timestamps = [];
  }

  getStreamInfo() {
    return {
      streamStartTime: this.streamStartTime,
      duration: this.duration,
      bufferSize: this.chunks.length,
      maxBufferSize: this.maxSize,
    };
  }
}

wss.on("connection", (ws, req) => {
  const clientId = Math.random().toString(36).substr(2, 9);
  let role = null; // 'host' or 'client'
  let hostId = null;

  console.log(`Client connected: ${clientId}`);

  ws.on("message", (message) => {
    try {
      const data = JSON.parse(message);

      // ===== Create a new meeting (generates code) =====
      if (data.type === "create-meeting") {
        role = "host";
        const meetingCode = generateMeetingCode();
        peers.set(clientId, { ws, role: "host", clientId, meetingCode });
        const buffer = new StreamBuffer();
        streamBuffer.set(clientId, buffer);
        hostSessions.set(clientId, {
          startTime: Date.now(),
          streamStartTime: buffer.streamStartTime,
        });
        meetingCodes.set(meetingCode, clientId);

        ws.send(
          JSON.stringify({
            type: "meeting-created",
            meetingCode,
            hostId: clientId,
            message: "Meeting created. Share the code with others.",
          }),
        );

        console.log(`Meeting created: ${meetingCode} by host ${clientId}`);
      }

      // ===== Join an existing meeting by code =====
      else if (data.type === "join-meeting") {
        const code = (data.meetingCode || "").trim().toUpperCase();
        const targetHostId = meetingCodes.get(code);

        if (!targetHostId || !peers.has(targetHostId)) {
          ws.send(
            JSON.stringify({
              type: "error",
              message: "Meeting not found. Check the code and try again.",
            }),
          );
          return;
        }

        role = "client";
        hostId = targetHostId;
        peers.set(clientId, {
          ws,
          role: "client",
          clientId,
          hostId,
          meetingCode: code,
        });

        const buffer = streamBuffer.get(hostId);
        const streamInfo = buffer ? buffer.getStreamInfo() : null;

        ws.send(
          JSON.stringify({
            type: "client-joined-meeting",
            clientId,
            hostId,
            meetingCode: code,
            streamStartTime: buffer ? buffer.streamStartTime : Date.now(),
            streamInfo,
            message: "Joined the meeting",
          }),
        );

        // Send initial DVR buffer
        if (buffer && buffer.chunks.length > 0) {
          ws.send(
            JSON.stringify({
              type: "dvr-buffer-init",
              chunks: buffer.chunks,
              timestamps: buffer.timestamps,
              audioChunks: buffer.audioChunks,
              audioTimestamps: buffer.audioTimestamps,
              streamStartTime: buffer.streamStartTime,
              streamDuration: buffer.duration,
            }),
          );
        }

        broadcastParticipantCount(hostId);
        console.log(`Client ${clientId} joined meeting ${code}`);
      }

      // Host initiates streaming (legacy)
      else if (data.type === "host-join") {
        role = "host";
        peers.set(clientId, {
          ws,
          role: "host",
          clientId,
        });
        const buffer = new StreamBuffer();
        streamBuffer.set(clientId, buffer);
        hostSessions.set(clientId, {
          startTime: Date.now(),
          streamStartTime: buffer.streamStartTime,
        });

        ws.send(
          JSON.stringify({
            type: "host-joined",
            hostId: clientId,
            message: "You are now the host. Streaming started.",
          }),
        );

        console.log(`Host joined: ${clientId}`);
      }

      // Client joins to watch
      else if (data.type === "client-join") {
        role = "client";
        hostId = data.hostId;

        if (!peers.has(hostId)) {
          ws.send(
            JSON.stringify({
              type: "error",
              message: "Host not found",
            }),
          );
          return;
        }

        peers.set(clientId, {
          ws,
          role: "client",
          clientId,
          hostId,
        });

        // Send stream info for timeline
        const buffer = streamBuffer.get(hostId);
        const streamInfo = buffer ? buffer.getStreamInfo() : null;

        ws.send(
          JSON.stringify({
            type: "client-joined",
            clientId,
            hostId,
            streamInfo: streamInfo,
            message: "Connected to host stream",
          }),
        );

        // Send initial buffer to client for DVR (last few chunks)
        if (buffer && buffer.chunks.length > 0) {
          ws.send(
            JSON.stringify({
              type: "dvr-buffer-init",
              chunks: buffer.chunks,
              timestamps: buffer.timestamps,
              audioChunks: buffer.audioChunks,
              audioTimestamps: buffer.audioTimestamps,
              streamStartTime: buffer.streamStartTime,
              streamDuration: buffer.duration,
            }),
          );
        }

        console.log(`Client joined: ${clientId} to host ${hostId}`);
      }

      // Any participant sends video/audio frames → broadcast to all OTHERS in same meeting
      else if (data.type === "video-frame" || data.type === "audio-chunk") {
        const senderPeer = peers.get(clientId);
        if (!senderPeer) return;

        // Determine which meeting host this sender belongs to
        const meetingHostId =
          senderPeer.role === "host" ? clientId : senderPeer.hostId || hostId;

        // Store in the meeting's DVR buffer
        const buffer = streamBuffer.get(meetingHostId);
        if (buffer) {
          const chunkType = data.type === "audio-chunk" ? "audio" : "video";
          buffer.addChunk(data.frame || data.audio, data.timestamp, chunkType);
        }

        // Broadcast to all OTHER participants in the same meeting
        peers.forEach((peer, peerId) => {
          if (peerId === clientId) return; // don't echo back to sender

          // Check if this peer is in the same meeting
          const peerMeetingHost = peer.role === "host" ? peerId : peer.hostId;
          if (peerMeetingHost !== meetingHostId) return;

          if (peer.ws.readyState === WebSocket.OPEN) {
            if (data.type === "audio-chunk") {
              peer.ws.send(
                JSON.stringify({
                  type: "audio-chunk",
                  audio: data.audio,
                  timestamp: data.timestamp,
                  from: clientId,
                }),
              );
            } else {
              peer.ws.send(
                JSON.stringify({
                  type: "video-frame",
                  frame: data.frame,
                  timestamp: data.timestamp,
                  from: clientId,
                }),
              );
            }
          }
        });
      }

      // Client seeks to specific time in stream (YouTube-style)
      else if (data.type === "seek-to-time" && role === "client") {
        const buffer = streamBuffer.get(hostId);
        if (buffer) {
          // data.relativeTime is milliseconds from start of stream
          const { chunk, timestamp } = buffer.getChunkAtTime(data.relativeTime);
          if (chunk) {
            ws.send(
              JSON.stringify({
                type: "seek-frame",
                frame: chunk,
                timestamp: timestamp,
                relativeTime: data.relativeTime,
              }),
            );
          }
        }
      }

      // Client requests stream timeline info
      else if (data.type === "get-stream-info" && role === "client") {
        const buffer = streamBuffer.get(hostId);
        if (buffer) {
          ws.send(
            JSON.stringify({
              type: "stream-info",
              streamInfo: buffer.getStreamInfo(),
            }),
          );
        }
      }

      // Client requests live stream (jump back to live)
      else if (data.type === "switch-to-live" && role === "client") {
        ws.send(
          JSON.stringify({
            type: "live-resumed",
            message: "Switched back to live stream",
          }),
        );
      }

      // List active hosts
      else if (data.type === "list-hosts") {
        const hosts = Array.from(peers.values())
          .filter((p) => p.role === "host")
          .map((p) => p.clientId);

        ws.send(
          JSON.stringify({
            type: "hosts-list",
            hosts,
          }),
        );
      }
    } catch (error) {
      console.error("Message processing error:", error);
      ws.send(
        JSON.stringify({
          type: "error",
          message: "Server error processing message",
        }),
      );
    }
  });

  ws.on("close", () => {
    const peer = peers.get(clientId);
    if (peer) {
      // If host leaves, remove meeting code
      if (peer.role === "host" && peer.meetingCode) {
        meetingCodes.delete(peer.meetingCode);
      }
      // If client leaves, update participant count for host
      if (peer.role === "client" && peer.hostId) {
        peers.delete(clientId);
        broadcastParticipantCount(peer.hostId);
      } else {
        peers.delete(clientId);
      }
    } else {
      peers.delete(clientId);
    }
    streamBuffer.delete(clientId);
    hostSessions.delete(clientId);
    console.log(`Client disconnected: ${clientId}`);
  });

  ws.on("error", (error) => {
    console.error(`WebSocket error for ${clientId}:`, error);
  });
});

const PORT = process.env.PORT || 9000;

function getLocalIP() {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      if (iface.family === "IPv4" && !iface.internal) {
        return iface.address;
      }
    }
  }
  return "localhost";
}

// Bind to 0.0.0.0 so the server is reachable from other machines on the LAN
server.listen(PORT, "0.0.0.0", () => {
  const localIP = getLocalIP();
  console.log(`\n=== Rewind Server running ===`);
  console.log(`Local:    http://localhost:${PORT}`);
  console.log(
    `Network:  http://${localIP}:${PORT}  ← share this with LAN clients`,
  );
  console.log(`WebSocket: ws://${localIP}:${PORT}`);
  console.log(
    `\nOther laptops on the same WiFi should connect using the Network URL.\n`,
  );
});
