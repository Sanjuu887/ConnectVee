/**
 * WebRTC Peer Connection Setup
 * Handles peer-to-peer video/audio communication
 */

const STUN_SERVERS = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun3.l.google.com:19302' },
    { urls: 'stun:stun4.l.google.com:19302' },
];

export class PeerManager {
    private peers: Map<string, RTCPeerConnection> = new Map();
    private dataChannels: Map<string, RTCDataChannel> = new Map();
    private iceCandidateQueues: Map<string, RTCIceCandidate[]> = new Map();
    private remoteDescriptionSet: Map<string, boolean> = new Map();
    private localStream: MediaStream | null = null;
    private onRemoteStream?: (socketId: string, stream: MediaStream) => void;
    private onDataMessage?: (socketId: string, message: string) => void;

    constructor(private socket: any) { }

    /**
     * Initialize local media stream
     * Note: Always request both audio and video for permissions, then toggle states
     */
    async initLocalStream(
        audioEnabled: boolean,
        videoEnabled: boolean
    ): Promise<MediaStream> {
        try {
            console.log('🎬 Requesting media - audio:', audioEnabled, 'video:', videoEnabled);
            
            try {
                // Try to get both audio and video
                this.localStream = await navigator.mediaDevices.getUserMedia({
                    audio: true,
                    video: { width: { ideal: 1280 }, height: { ideal: 720 } },
                });
            } catch (mediaErr) {
                console.warn('⚠️ Failed to get both audio and video. Trying audio-only...', mediaErr);
                try {
                    // Try audio-only
                    this.localStream = await navigator.mediaDevices.getUserMedia({
                        audio: true,
                        video: false,
                    });
                } catch (audioErr) {
                    console.warn('⚠️ Failed to get audio. Trying video-only...', audioErr);
                    try {
                        // Try video-only
                        this.localStream = await navigator.mediaDevices.getUserMedia({
                            audio: false,
                            video: { width: { ideal: 1280 }, height: { ideal: 720 } },
                        });
                    } catch (videoErr) {
                        console.error('❌ Failed to get any media device. Creating empty stream...', videoErr);
                        // Fall back to empty media stream so the room still opens
                        this.localStream = new MediaStream();
                    }
                }
            }

            console.log('✓ Media stream obtained');
            console.log('  Audio tracks:', this.localStream.getAudioTracks().length);
            console.log('  Video tracks:', this.localStream.getVideoTracks().length);

            // Set initial states based on parameters
            this.toggleAudio(audioEnabled);
            this.toggleVideo(videoEnabled);

            return this.localStream;
        } catch (err) {
            console.error('❌ Unexpected error in initLocalStream:', err);
            this.localStream = new MediaStream();
            return this.localStream;
        }
    }

    /**
     * Create peer connection with another user
     */
    async createPeerConnection(
        socketId: string,
        initiator: boolean
    ): Promise<RTCPeerConnection> {
        if (this.peers.has(socketId)) {
            console.log(`Peer connection already exists for ${socketId}`);
            return this.peers.get(socketId)!;
        }

        console.log(`🔗 Creating peer connection with ${socketId} (initiator: ${initiator})`);

        const peerConnection = new RTCPeerConnection({
            iceServers: STUN_SERVERS,
        });

        // Add local stream tracks
        if (this.localStream) {
            this.localStream.getTracks().forEach((track) => {
                peerConnection.addTrack(track, this.localStream!);
            });
        }

        // Handle remote stream
        peerConnection.ontrack = (event) => {
            console.log(`✓ Remote ${event.track.kind} track received from ${socketId}`);
            if (this.onRemoteStream) {
                this.onRemoteStream(socketId, event.streams[0]);
            }
        };

        // Handle ICE candidates
        peerConnection.onicecandidate = (event) => {
            if (event.candidate) {
                this.socket.emit('ice-candidate', {
                    fromPeerId: this.socket.id,
                    toPeerId: socketId,
                    candidate: event.candidate,
                });
            }
        };

        peerConnection.onconnectionstatechange = () => {
            if (
                peerConnection.connectionState === 'failed' ||
                peerConnection.connectionState === 'closed' ||
                peerConnection.connectionState === 'disconnected'
            ) {
                this.closePeerConnection(socketId);
            }
        };

        // Handle data channel for text messages
        if (initiator) {
            const dataChannel = peerConnection.createDataChannel('speech-text');
            this.setupDataChannel(socketId, dataChannel);
        } else {
            peerConnection.ondatachannel = (event) => {
                this.setupDataChannel(socketId, event.channel);
            };
        }

        // Create and send offer
        if (initiator) {
            try {
                console.log(`📤 Creating offer for ${socketId}`);
                const offer = await peerConnection.createOffer({
                    offerToReceiveAudio: true,
                    offerToReceiveVideo: true,
                });
                await peerConnection.setLocalDescription(offer);
                this.socket.emit('send-answer', {
                    fromPeerId: this.socket.id,
                    toPeerId: socketId,
                    answer: offer,
                });
                console.log(`✓ Sent offer to ${socketId}`);
            } catch (err) {
                console.error('Error creating offer:', err);
            }
        }

        this.peers.set(socketId, peerConnection);
        return peerConnection;
    }

    /**
     * Handle answer/offer from remote peer
     */
    async handleAnswer(socketId: string, answer: RTCSessionDescription) {
        let peer = this.peers.get(socketId);

        // If peer doesn't exist and this is an offer, create the connection first
        if (!peer && answer.type === 'offer') {
            console.log(`Creating peer connection for incoming offer from ${socketId}`);
            peer = await this.createPeerConnection(socketId, false);
        }

        if (!peer) {
            console.error(`No peer connection found for ${socketId}`);
            return;
        }

        try {
            await peer.setRemoteDescription(new RTCSessionDescription(answer));
            this.remoteDescriptionSet.set(socketId, true);

            // If this was an offer, create and send an answer
            if (answer.type === 'offer') {
                console.log(`Creating answer for offer from ${socketId}`);
                const answerSdp = await peer.createAnswer();
                await peer.setLocalDescription(answerSdp);

                this.socket.emit('send-answer', {
                    fromPeerId: this.socket.id,
                    toPeerId: socketId,
                    answer: answerSdp,
                });
                console.log(`Sent answer to ${socketId}`);
            }

            // Process any queued ICE candidates
            const queuedCandidates = this.iceCandidateQueues.get(socketId) || [];
            for (const candidate of queuedCandidates) {
                try {
                    await peer.addIceCandidate(candidate);
                } catch (err) {
                    console.error('Error adding queued ICE candidate:', err);
                }
            }
            this.iceCandidateQueues.delete(socketId);
        } catch (err) {
            console.error('Error setting remote description:', err);
        }
    }

    /**
     * Handle ICE candidate
     */
    async handleIceCandidate(socketId: string, candidate: RTCIceCandidate) {
        const peer = this.peers.get(socketId);
        if (!peer) return;

        // Check if remote description is set
        if (!this.remoteDescriptionSet.get(socketId)) {
            // Queue this candidate for later
            if (!this.iceCandidateQueues.has(socketId)) {
                this.iceCandidateQueues.set(socketId, []);
            }
            this.iceCandidateQueues.get(socketId)!.push(new RTCIceCandidate(candidate));
            return;
        }

        try {
            await peer.addIceCandidate(new RTCIceCandidate(candidate));
        } catch (err) {
            console.error('Error adding ICE candidate:', err);
        }
    }

    /**
     * Setup data channel for text communication
     */
    private setupDataChannel(socketId: string, channel: RTCDataChannel) {
        channel.onopen = () => {
            console.log(`Data channel open with ${socketId}`);
        };

        channel.onmessage = (event) => {
            if (this.onDataMessage) {
                this.onDataMessage(socketId, event.data);
            }
        };

        channel.onerror = (err) => {
            console.error('Data channel error:', err);
        };

        this.dataChannels.set(socketId, channel);
    }

    /**
     * Send text message via data channel
     */
    sendTextMessage(socketId: string, message: string) {
        const channel = this.dataChannels.get(socketId);
        if (channel && channel.readyState === 'open') {
            channel.send(message);
        }
    }

    /**
     * Get connected peer IDs
     */
    getPeerIds(): string[] {
        return Array.from(this.peers.keys());
    }

    /**
     * Toggle audio track
     */
    toggleAudio(enabled: boolean) {
        console.log('🎤 toggleAudio called with enabled:', enabled);
        if (this.localStream) {
            const audioTracks = this.localStream.getAudioTracks();
            console.log('🎤 Found', audioTracks.length, 'audio tracks');
            audioTracks.forEach((track) => {
                console.log('🎤 Setting audio track enabled:', enabled, 'track state before:', track.enabled);
                track.enabled = enabled;
                console.log('🎤 Audio track enabled now:', track.enabled);
            });
        } else {
            console.warn('⚠️ No local stream available for audio toggle');
        }
    }

    /**
     * Toggle video track
     */
    async toggleVideo(enabled: boolean) {
        console.log('📹 toggleVideo called with enabled:', enabled);
        if (this.localStream) {
            const videoTracks = this.localStream.getVideoTracks();
            console.log('📹 Found', videoTracks.length, 'video tracks');
            
            if (videoTracks.length === 0 && enabled) {
                // No video tracks exist, try to add one
                console.log('📹 No video tracks found, requesting camera access...');
                try {
                    const videoStream = await navigator.mediaDevices.getUserMedia({
                        video: { width: { ideal: 1280 }, height: { ideal: 720 } }
                    });
                    const videoTrack = videoStream.getVideoTracks()[0];
                    this.localStream.addTrack(videoTrack);
                    
                    // Add track to all existing peer connections
                    this.peers.forEach((peerConnection) => {
                        peerConnection.addTrack(videoTrack, this.localStream!);
                    });
                    
                    console.log('✓ Video track added successfully');
                } catch (err) {
                    console.error('❌ Failed to add video track:', err);
                }
            } else {
                videoTracks.forEach((track) => {
                    console.log('📹 Setting video track enabled:', enabled, 'track state before:', track.enabled);
                    track.enabled = enabled;
                    console.log('📹 Video track enabled now:', track.enabled);
                });
            }
        } else {
            console.warn('⚠️ No local stream available for video toggle');
        }
    }

    /**
     * Close peer connection
     */
    closePeerConnection(socketId: string) {
        const peer = this.peers.get(socketId);
        if (peer) {
            peer.close();
            this.peers.delete(socketId);
        }

        const channel = this.dataChannels.get(socketId);
        if (channel) {
            channel.close();
            this.dataChannels.delete(socketId);
        }

        this.iceCandidateQueues.delete(socketId);
        this.remoteDescriptionSet.delete(socketId);
    }

    /**
     * Close all connections
     */
    closeAllConnections() {
        this.peers.forEach((peer) => peer.close());
        this.dataChannels.forEach((channel) => channel.close());
        this.peers.clear();
        this.dataChannels.clear();

        if (this.localStream) {
            this.localStream.getTracks().forEach((track) => track.stop());
            this.localStream = null;
        }
    }

    /**
     * Get local stream
     */
    getLocalStream(): MediaStream | null {
        return this.localStream;
    }

    /**
     * Set callback for remote stream
     */
    onRemoteStreamReceived(
        callback: (socketId: string, stream: MediaStream) => void
    ) {
        this.onRemoteStream = callback;
    }

    /**
     * Set callback for data messages
     */
    onDataMessageReceived(
        callback: (socketId: string, message: string) => void
    ) {
        this.onDataMessage = callback;
    }
}

export default PeerManager;
