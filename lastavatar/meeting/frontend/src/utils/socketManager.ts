/**
 * Socket.IO Event Handlers
 * Manages all real-time communication
 */

import { io, Socket } from 'socket.io-client';
import { BACKEND_URL } from '@/utils/runtimeConfig';

export class SocketManager {
    private socket: Socket | null = null;

    /**
     * Initialize Socket.IO connection
     */
    connect(): Promise<Socket> {
        return new Promise((resolve, reject) => {
            this.socket = io(BACKEND_URL, {
                reconnectionDelay: 1000,
                reconnection: true,
                reconnectionAttempts: 100,
                transports: ['websocket'],
            });

            this.socket.on('connect', () => {
                console.log('✓ Connected to server');
                resolve(this.socket!);
            });

            this.socket.on('error', (error) => {
                console.error('Socket error:', error);
                reject(error);
            });
        });
    }

    /**
     * Get the socket instance
     */
    getSocket(): Socket {
        if (!this.socket) {
            throw new Error('Socket not connected');
        }
        return this.socket;
    }

    /**
     * Disconnect
     */
    disconnect() {
        if (this.socket) {
            this.socket.disconnect();
            this.socket = null;
        }
    }

    /**
     * Emit: Join meeting room
     */
    joinMeeting(code: string, userName: string, offer?: any, userType?: 'normal' | 'inclusive') {
        if (!this.socket) throw new Error('Socket not connected');
        this.socket.emit('join-meeting', { code, userName, offer, userType });
    }

    /**
     * Emit: Send WebRTC answer
     */
    sendAnswer(toPeerId: string, answer: any) {
        if (!this.socket) throw new Error('Socket not connected');
        this.socket.emit('send-answer', {
            fromPeerId: this.socket.id,
            toPeerId,
            answer,
        });
    }

    /**
     * Emit: Send ICE candidate
     */
    sendIceCandidate(toPeerId: string, candidate: any) {
        if (!this.socket) throw new Error('Socket not connected');
        this.socket.emit('ice-candidate', {
            fromPeerId: this.socket.id,
            toPeerId,
            candidate,
        });
    }

    /**
     * Emit: Toggle mic
     */
    toggleMic(micOn: boolean) {
        if (!this.socket) throw new Error('Socket not connected');
        this.socket.emit('toggle-mic', { micOn });
    }

    /**
     * Emit: Toggle camera
     */
    toggleCamera(cameraOn: boolean) {
        if (!this.socket) throw new Error('Socket not connected');
        this.socket.emit('toggle-camera', { cameraOn });
    }

    /**
     * Emit: Toggle inclusive mode
     */
    toggleInclusive(inclusiveMode: boolean) {
        if (!this.socket) throw new Error('Socket not connected');
        this.socket.emit('toggle-inclusive', { inclusiveMode });
    }

    /**
     * Emit: Send speech text (triggers avatar animation)
     */
    sendSpeechText(text: string, toPeerId?: string, messageId?: string) {
        if (!this.socket) throw new Error('Socket not connected');
        this.socket.emit('send-speech-text', {
            text,
            toPeerId,
            messageId,
            fromPeerId: this.socket.id,
        });
    }

    /**
     * Emit: Leave meeting
     */
    leaveMeeting() {
        if (!this.socket) throw new Error('Socket not connected');
        this.socket.emit('leave-meeting');
    }

    /**
     * Listen: Existing users in room
     */
    onExistingUsers(callback: (users: any[]) => void) {
        if (!this.socket) throw new Error('Socket not connected');
        this.socket.on('existing-users', callback);
    }

    /**
     * Listen: User joined
     */
    onUserJoined(callback: (data: any) => void) {
        if (!this.socket) throw new Error('Socket not connected');
        this.socket.on('user-joined', callback);
    }

    /**
     * Listen: User left
     */
    onUserLeft(callback: (data: any) => void) {
        if (!this.socket) throw new Error('Socket not connected');
        this.socket.on('user-left', callback);
    }

    /**
     * Listen: Receive WebRTC answer
     */
    onReceiveAnswer(callback: (data: any) => void) {
        if (!this.socket) throw new Error('Socket not connected');
        this.socket.on('receive-answer', callback);
    }

    /**
     * Listen: ICE candidate
     */
    onIceCandidate(callback: (data: any) => void) {
        if (!this.socket) throw new Error('Socket not connected');
        this.socket.on('ice-candidate', callback);
    }

    /**
     * Listen: User mic changed
     */
    onUserMicChanged(callback: (data: any) => void) {
        if (!this.socket) throw new Error('Socket not connected');
        this.socket.on('user-mic-changed', callback);
    }

    /**
     * Listen: User camera changed
     */
    onUserCameraChanged(callback: (data: any) => void) {
        if (!this.socket) throw new Error('Socket not connected');
        this.socket.on('user-camera-changed', callback);
    }

    /**
     * Listen: User inclusive mode changed
     */
    onUserInclusiveChanged(callback: (data: any) => void) {
        if (!this.socket) throw new Error('Socket not connected');
        this.socket.on('user-inclusive-changed', callback);
    }

    /**
     * Listen: Receive speech text (for avatar animation)
     */
    onReceiveSpeechText(callback: (data: any) => void) {
        if (!this.socket) throw new Error('Socket not connected');
        this.socket.on('receive-speech-text', callback);
    }

    /**
     * Emit: Send sign text 
     */
    sendSignText(roomCode: string, text: string) {
        if (!this.socket) throw new Error('Socket not connected');
        this.socket.emit('send-sign-text', {
            roomCode,
            text,
        });
    }

    /**
     * Listen: Receive sign text
     */
    onReceiveSignText(callback: (data: any) => void) {
        if (!this.socket) throw new Error('Socket not connected');
        this.socket.on('receive-sign-text', callback);
    }
}

export default new SocketManager();
