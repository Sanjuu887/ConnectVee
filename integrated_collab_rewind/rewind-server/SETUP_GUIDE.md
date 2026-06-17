# WebRTC Meeting Platform - Multi-Device Setup Guide

## Quick Start

### 1. Start the Server
```bash
npm start
```

The server will output something like:
```
=== Server running ===
Local:    http://localhost:9000
Network:  http://192.168.x.x:9000

Use Network URL to access from mobile devices
```

### 2. Connect PC (Host)
- Open a browser on your PC
- Go to: `http://localhost:9000` (or use the Network URL)
- Click "🎤 Host" button
- Click "Start Streaming" to begin broadcasting
- Note your **Host ID** (displayed on screen)

### 3. Connect Mobile (Client)
- Open a browser on your mobile device (same WiFi network)
- Go to: `http://192.168.x.x:9000` (use the Network URL from step 1)
- Click "👁️ Client" button
- Enter the **Host ID** from step 2
- Click "Connect"
- You'll now see the live stream from the PC

## Features Available

### On Host (PC)
- ✅ Live video and audio streaming
- ✅ View connected client count
- ✅ Stop streaming anytime

### On Client (Mobile)
- ✅ Watch live stream in real-time
- ✅ Rewind using the timeline slider
- ✅ Play/Pause DVR playback
- ✅ Jump to start of stream
- ✅ Return to live stream
- ✅ Audio playback during DVR

## Network Requirements

- **Same WiFi Network**: PC and mobile must be on the same WiFi
- **No Firewall Blocking**: Ensure port 9000 is not blocked
- **Stable Connection**: WebRTC and WebSocket require stable network

## Troubleshooting

### Can't connect from mobile?
1. Verify both devices are on the same WiFi
2. Check if you're using the correct Network IP (not localhost)
3. Ensure port 3000 is accessible
4. Try disabling VPN if connected

### No audio?
- Check microphone permissions in browser
- Ensure audio is enabled in both browser and OS
- Try refreshing the page

### Video not loading?
- Check camera permissions in browser
- Verify stable internet connection
- Try restarting the server

## Device Recommendations

- **Host (PC)**: Desktop/Laptop with camera and microphone
- **Client (Mobile)**: Smartphone or tablet on same network
- Both devices should have modern browsers (Chrome, Firefox, Safari, Edge)
