const express = require('express');
const cors = require('cors');
const http = require('http');
const socketIo = require('socket.io');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { createProxyMiddleware } = require('http-proxy-middleware');
require('dotenv').config();

const app = express();
const server = http.createServer(app);

// HTTP Proxy for the Python Sign-To-Text WebSocket Server
const wsProxy = createProxyMiddleware({
    target: 'ws://127.0.0.1:3001',
    changeOrigin: true,
    ws: true,
    pathFilter: '/ws/sign'
});
app.use('/ws/sign', wsProxy);

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const BACKEND_URL = process.env.BACKEND_URL || `http://${HOST}:${PORT}`;

const corsOptions = {
    origin: (_origin, callback) => callback(null, true),
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    credentials: false
};

// Socket.IO with CORS enabled
const io = socketIo(server, {
    cors: {
        origin: true,
        methods: ['GET', 'POST', 'OPTIONS'],
        credentials: false
    }
});

// Middleware
app.use(cors(corsOptions));
app.use(express.json());
app.use(express.static(path.join(__dirname, '../frontend/dist')));

// Add healthcheck route
app.get('/health', (req, res) => res.json({ status: 'ok' }));

const MAX_PEERS_PER_ROOM = 4;

// ============================================
// ROOMS & USERS MANAGEMENT
// ============================================

const rooms = new Map(); // meetingCode -> { users: Map<socketId -> userData> }
const userToRoom = new Map(); // socketId -> meetingCode

/**
 * Generate random 6-digit meeting code
 */
function generateMeetingCode() {
    return Math.random().toString().substring(2, 8).padStart(6, '0');
}

/**
 * Check if code exists
 */
function codeExists(code) {
    return rooms.has(code);
}

function getLanIps() {
    const interfaces = os.networkInterfaces();
    return Object.values(interfaces)
        .flat()
        .filter((network) => network && network.family === 'IPv4' && !network.internal)
        .map((network) => network.address);
}

// ============================================
// REST API ENDPOINTS
// ============================================

/**
 * POST /api/create-meeting - Create a new meeting
 */
app.post('/api/create-meeting', (req, res) => {
    let code = generateMeetingCode();
    while (codeExists(code)) {
        code = generateMeetingCode();
    }

    rooms.set(code, { users: new Map() });
    res.json({ code });
    console.log(`✓ Meeting created: ${code}`);
});

/**
 * POST /api/validate-code - Check if code exists
 */
app.post('/api/validate-code', (req, res) => {
    const { code } = req.body;
    res.json({ valid: codeExists(code) });
});

/**
 * GET /api/sign-mapping - Get sign language mapping
 */
app.get('/api/sign-mapping', (req, res) => {
    const mappingPath = path.join(__dirname, '../../signMapping.json');
    if (fs.existsSync(mappingPath)) {
        const mapping = JSON.parse(fs.readFileSync(mappingPath, 'utf-8'));
        res.json(mapping);
    } else {
        res.status(404).json({ error: 'Sign mapping not found' });
    }
});

/**
 * Serve dataset files (FBX animations and textures)
 */
app.use('/dataset', express.static(path.join(__dirname, '../../dataset')));

// ============================================
// SOCKET.IO EVENTS
// ============================================

io.on('connection', (socket) => {
    console.log(`🔗 User connected: ${socket.id}`);

    /**
     * Event: User joins a meeting room
     */
    socket.on('join-meeting', (data) => {
        const { code, userName, offer, userType } = data;

        if (!rooms.has(code)) {
            socket.emit('error', 'Invalid meeting code');
            return;
        }

        const room = rooms.get(code);
        const users = room.users;

        if (users.size >= MAX_PEERS_PER_ROOM) {
            socket.emit('error', 'Room is full (max 4 peers)');
            return;
        }

        // Store this user
        users.set(socket.id, {
            socketId: socket.id,
            peerId: socket.id,
            userName,
            offer,
            micOn: false,
            cameraOn: false,
            inclusiveMode: userType === 'inclusive',
            userType: userType === 'inclusive' ? 'inclusive' : 'normal'
        });

        userToRoom.set(socket.id, code);

        // Join socket to the room
        socket.join(code);

        // Send existing users to the new user (exclude self)
        const existingUsers = Array.from(users.entries())
            .filter(([sId]) => sId !== socket.id)
            .map(([sId, userData]) => ({
                socketId: sId,
                peerId: userData.peerId || sId,
                userType: userData.userType || (userData.inclusiveMode ? 'inclusive' : 'normal'),
                userName: userData.userName,
                micOn: userData.micOn,
                cameraOn: userData.cameraOn,
                inclusiveMode: userData.inclusiveMode
            }));

        socket.emit('existing-users', existingUsers);
        console.log(`✓ ${userName} joined room ${code} (${existingUsers.length} existing users)`);

        // Notify others in the room about the new user
        socket.broadcast.to(code).emit('user-joined', {
            socketId: socket.id,
            peerId: socket.id,
            userType: userType === 'inclusive' ? 'inclusive' : 'normal',
            userName,
            micOn: false,
            cameraOn: false,
            inclusiveMode: userType === 'inclusive'
        });
    });

    /**
     * Event: Send WebRTC answer
     */
    socket.on('send-answer', (data) => {
        const { fromPeerId, toPeerId, answer } = data;
        if (!toPeerId) return;

        socket.to(toPeerId).emit('receive-answer', {
            from: fromPeerId || socket.id,
            fromPeerId: fromPeerId || socket.id,
            answer
        });
    });

    /**
     * Event: ICE candidate
     */
    socket.on('ice-candidate', (data) => {
        const { fromPeerId, toPeerId, candidate } = data;
        if (!toPeerId) return;

        socket.to(toPeerId).emit('ice-candidate', {
            from: fromPeerId || socket.id,
            fromPeerId: fromPeerId || socket.id,
            candidate
        });
    });

    /**
     * Event: Toggle mic status
     */
    socket.on('toggle-mic', (data) => {
        const { micOn } = data;
        const code = userToRoom.get(socket.id);
        if (!code) return;

        const room = rooms.get(code);
        const user = room.users.get(socket.id);
        if (user) user.micOn = micOn;

        socket.broadcast.to(code).emit('user-mic-changed', {
            socketId: socket.id,
            micOn
        });
    });

    /**
     * Event: Toggle camera status
     */
    socket.on('toggle-camera', (data) => {
        const { cameraOn } = data;
        const code = userToRoom.get(socket.id);
        if (!code) return;

        const room = rooms.get(code);
        const user = room.users.get(socket.id);
        if (user) user.cameraOn = cameraOn;

        socket.broadcast.to(code).emit('user-camera-changed', {
            socketId: socket.id,
            cameraOn
        });
    });

    /**
     * Event: Toggle inclusive mode (avatar)
     */
    socket.on('toggle-inclusive', (data) => {
        const { inclusiveMode } = data;
        const code = userToRoom.get(socket.id);
        if (!code) return;

        const room = rooms.get(code);
        const user = room.users.get(socket.id);
        if (user) {
            user.inclusiveMode = inclusiveMode;
            user.userType = inclusiveMode ? 'inclusive' : 'normal';
        }

        socket.broadcast.to(code).emit('user-inclusive-changed', {
            socketId: socket.id,
            peerId: socket.id,
            userType: inclusiveMode ? 'inclusive' : 'normal',
            inclusiveMode
        });
    });

    /**
     * Event: Broadcast speech text for avatar animation
     * When a user speaks (speech → text), send to others
     */
    socket.on('send-speech-text', (data) => {
        const { text, toPeerId, messageId, fromPeerId } = data;
        const code = userToRoom.get(socket.id);
        if (!code) return;

        console.log(`📢 [${socket.id}] sent speech: "${text}"`);

        if (toPeerId) {
            socket.to(toPeerId).emit('receive-speech-text', {
                socketId: socket.id,
                peerId: fromPeerId || socket.id,
                messageId,
                text
            });
        } else {
            socket.broadcast.to(code).emit('receive-speech-text', {
                socketId: socket.id,
                peerId: fromPeerId || socket.id,
                messageId,
                text
            });
        }

        console.log(`✓ Broadcasted speech to room ${code}`);
    });

    /**
     * Event: Broadcast sign prediction word
     */
    socket.on('send-sign-text', (data) => {
        const { roomCode, text } = data;
        const code = roomCode || userToRoom.get(socket.id);
        if (!code || !text) return;

        socket.to(code).emit('receive-sign-text', {
            text,
            sender: socket.id,
        });
    });

    /**
     * Event: Route generic peer signal payloads by peerId
     */
    socket.on('peer-signal', (data) => {
        const { fromPeerId, toPeerId, signalType, payload } = data;
        if (!toPeerId || !signalType) return;

        socket.to(toPeerId).emit('peer-signal', {
            fromPeerId: fromPeerId || socket.id,
            toPeerId,
            signalType,
            payload
        });
    });

    /**
     * Event: User leaves or disconnects
     */
    socket.on('leave-meeting', () => {
        const code = userToRoom.get(socket.id);
        if (code && rooms.has(code)) {
            const room = rooms.get(code);
            const user = room.users.get(socket.id);
            const userName = user?.userName || 'Unknown';

            room.users.delete(socket.id);
            socket.broadcast.to(code).emit('user-left', { socketId: socket.id, userName });

            // Clean up empty rooms
            if (room.users.size === 0) {
                rooms.delete(code);
                console.log(`✗ Room ${code} deleted (empty)`);
            }
        }
        userToRoom.delete(socket.id);
    });

    socket.on('disconnect', () => {
        const code = userToRoom.get(socket.id);
        if (code && rooms.has(code)) {
            const room = rooms.get(code);
            const user = room.users.get(socket.id);
            const userName = user?.userName || 'Unknown';

            room.users.delete(socket.id);
            socket.broadcast.to(code).emit('user-left', { socketId: socket.id, userName });

            // Clean up empty rooms
            if (room.users.size === 0) {
                rooms.delete(code);
            }
        }
        userToRoom.delete(socket.id);
        console.log(`✗ User disconnected: ${socket.id}`);
    });
});

// ============================================
// START SERVER
// ============================================

// Handle WebSocket upgrade manually for http-proxy-middleware
server.on('upgrade', (req, socket, head) => {
    if (req.url.startsWith('/ws/sign')) {
        wsProxy.upgrade(req, socket, head);
    }
});

server.listen(PORT, HOST, () => {
    const lanIps = getLanIps();
    const primaryLanUrl = lanIps.length > 0 ? `http://${lanIps[0]}:${PORT}` : `http://127.0.0.1:${PORT}`;

    console.log(`
╔══════════════════════════════════════════════╗
║  🎥 Meeting Server Running                   ║
║  📍 ${BACKEND_URL}                     ║
║  🌐 LAN: ${primaryLanUrl}               ║
╚══════════════════════════════════════════════╝
    `);

    if (lanIps.length > 1) {
        console.log('Available LAN URLs:');
        lanIps.forEach((ip) => console.log(`  - http://${ip}:${PORT}`));
    }
});
