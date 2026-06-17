# WebRTC Meeting Platform with DVR

A modern low-latency meeting platform built with WebRTC that allows hosts to stream live video/audio and clients to watch, rewind, seek through recorded segments, and jump back to live.

## Features

✅ **Live Streaming** - Real-time low-latency video/audio streaming from host to clients
✅ **DVR (Digital Video Recorder)** - Rewind and watch previous segments from the stream
✅ **Seek & Playback** - Navigate through recorded segments with timeline slider
✅ **Jump to Live** - Resume watching live broadcast at any time
✅ **Real-time Frame Capture** - Host streams video frames at 10 FPS for DVR buffer
✅ **WebSocket Communication** - Efficient signaling and data transfer
✅ **Responsive Design** - Works on desktop and mobile devices

## Architecture

### Backend (Node.js + Express + WebSocket)
- **server.js**: Main server handling WebSocket connections, stream buffering, and client management
- Maintains a circular DVR buffer (300 frames = ~5 minutes at 10 FPS)
- Routes video frames to connected clients
- Handles DVR seek requests

### Frontend
- **host.html**: Host interface with camera/microphone access and streaming controls
- **client.html**: Client interface with live view and DVR playback controls
- **index.html**: Landing page with role selection

### Communication Protocol
Uses JSON-based WebSocket messages:
- `host-join`: Host initiates streaming
- `client-join`: Client connects to host stream
- `video-frame`: Raw frame data from host to clients
- `dvr-seek`: Client requests specific segment from DVR buffer
- `switch-to-live`: Client resumes live watching

## Installation

### Prerequisites
- Node.js (v14 or higher)
- npm (comes with Node.js)
- Modern web browser with WebRTC support
- Camera and microphone (for host)

### Setup Steps

1. **Install Dependencies**
   ```bash
   npm install
   ```

2. **Start the Server**
   ```bash
   `npm start`
   ```
   Server will run on `http://localhost:3000`

3. **Access the Platform**
   - Open browser to `http://localhost:3000`
   - Choose your role (Host or Client)

## Usage

### As a Host

1. Navigate to `http://localhost:3000/host.html`
2. Click **"Start Streaming"**
3. Allow browser access to camera and microphone
4. Your **Host ID** will be displayed
5. Share this ID with clients

### As a Client

1. Navigate to `http://localhost:3000/client.html`
2. Enter the Host ID you received
3. Click **"Connect"**
4. Watch the live stream
5. Use DVR controls to:
   - **Rewind**: Jump to oldest available frames
   - **Seek**: Drag timeline slider to specific point
   - **Play DVR**: Play back recorded segment
   - **Back to Live**: Resume watching live broadcast

## DVR Features Explained

### Buffer Management
- Maintains last 300 frames of video (~5 minutes at 10 FPS)
- Frames older than 5 minutes are automatically discarded
- New clients connecting receive the current buffer state

### Timeline Slider
- Ranges from oldest (left) to newest (right) frames
- Drag to seek through recorded segments
- Displays current frame timestamp

### Playback
- Click "Play DVR" to play recorded segments sequentially
- 100ms per frame = 10 FPS playback
- Can pause by seeking or switching to live

## Configuration

Edit `server.js` to customize:

```javascript
const MAX_BUFFER_SIZE = 300;  // Number of frames to keep (adjust for more/less DVR time)
```

At 10 FPS (100ms per frame):
- 300 frames = ~5 minutes
- 600 frames = ~10 minutes
- 60 frames = ~1 minute

Edit frame capture rate in `host.html`:

```javascript
setTimeout(sendFrame, 100);  // 100ms = 10 FPS
```

Reduce for higher FPS (uses more bandwidth) or increase for lower FPS.

## Technical Details

### Video Streaming
- Frames captured from `<video>` element using Canvas API
- Encoded as JPEG data URLs (70% quality for compression)
- Sent over WebSocket to minimize latency

### DVR Buffer
- Circular buffer implementation in `StreamBuffer` class
- Stores frame data and timestamps
- Automatic overflow handling (FIFO)
- Supports seeking from any timestamp

### Client Playback
- Frames rendered to canvas for display
- Aspect ratio maintained with black letterboxing
- Smooth playback at configurable FPS

## Performance Tips

1. **Lower Frame Size**: Reduce host.html canvas size if bandwidth limited
2. **Decrease FPS**: Increase timeout in `captureAndSendFrames()` 
3. **JPEG Quality**: Adjust quality parameter in `canvas.toDataURL()`
4. **DVR Buffer**: Reduce `MAX_BUFFER_SIZE` for less memory usage

## Limitations & Future Improvements

Current Implementation:
- Frame-based streaming (not true video codec)
- Single host, multiple clients architecture
- No audio streaming (WebRTC audio would require peer connections)
- Canvas rendering on client side

Potential Enhancements:
- Implement proper H.264/VP8 video codec streaming
- Add audio streaming support
- Multi-host support
- Persistent storage of streams
- User authentication
- Stream recording to disk
- Quality/bitrate adaptation
- Chat functionality

## Troubleshooting

**"Host not found" error**
- Verify Host ID is correct
- Ensure host is still streaming
- Check both are connected to same server

**Frames not displaying**
- Check browser console for errors
- Verify WebSocket connection is active
- Confirm camera/microphone permissions granted

**High latency**
- Reduce frame size in host capture
- Increase frame interval (lower FPS)
- Reduce JPEG quality
- Check network bandwidth

**DVR buffer is small**
- Increase `MAX_BUFFER_SIZE` in server.js
- Note: Uses ~100KB per frame with quality=0.7

## Browser Compatibility

- Chrome/Chromium: ✅ Full support
- Firefox: ✅ Full support
- Safari: ✅ Full support (iOS 14.5+)
- Edge: ✅ Full support

## License

MIT

## Author

WebRTC Meeting Platform - 2024
"# dvr" 
"# dvr" 
