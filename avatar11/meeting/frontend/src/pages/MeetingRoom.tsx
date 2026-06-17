/**
 * Meeting Room Page
 * Main meeting interface with video grid and avatar panel
 */

import { useState, useRef, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import socketManager from '@/utils/socketManager';
import { PeerManager } from '@/utils/peerManager';
import useSpeechRecognition from '@/hooks/useSpeechRecognition';
import VideoGrid from '@/components/VideoGrid';
import AvatarPanel from '@/components/AvatarPanel';
import Controls from '@/components/Controls';
import SignTicker, { type SignMessage } from '@/components/SignTicker';
import SignRecognition from '@/components/SignRecognition';

interface RemoteUser {
    socketId: string;
    peerId?: string;
    userType?: 'normal' | 'inclusive';
    userName: string;
    stream?: MediaStream;
    micOn: boolean;
    cameraOn: boolean;
    inclusiveMode: boolean;
}

export default function MeetingRoom() {
    const { code } = useParams<{ code: string }>();
    const navigate = useNavigate();

    // User & Meeting State
    const [userName, setUserName] = useState('');
    const [showNameInput, setShowNameInput] = useState(true);
    const [remoteUsers, setRemoteUsers] = useState<Map<string, RemoteUser>>(
        new Map()
    );

    // Controls State
    const [micOn, setMicOn] = useState(false);
    const [cameraOn, setCameraOn] = useState(false);
    const [avatarOn, setAvatarOn] = useState(true); // Default on for inclusive users
    const [localUserType, setLocalUserType] = useState<'normal' | 'inclusive'>('normal');
    const localUserTypeRef = useRef<'normal' | 'inclusive'>('normal');

    // Streams
    const [localStream, setLocalStream] = useState<MediaStream | null>(null);
    const peerManagerRef = useRef<PeerManager | null>(null);

    // Sign Detection State
    const [signModeOn, setSignModeOn] = useState(false);
    const [signMessages, setSignMessages] = useState<SignMessage[]>([]);

    // Avatar & Speech
    const avatarRef = useRef<HTMLDivElement>(null);
    const [incomingSpeech, setIncomingSpeech] = useState('');
    const speechTimeoutRef = useRef<NodeJS.Timeout | null>(null);
    const seenMessageIdsRef = useRef<Set<string>>(new Set());
    const {
        isListening,
        startListening,
        stopListening,
        resetTranscript,
    } = useSpeechRecognition(
        (text: string) => {
            console.log('🎤 Transcribed speech:', text);
            console.log('📤 Sending speech to other users...');

            const peerIds = peerManagerRef.current?.getPeerIds() || [];
            const senderPeerId = socketManager.getSocket().id || 'peer';
            const now = Date.now();
            const messageId = `${senderPeerId}-${now}`;

            peerIds.forEach((peerId) => {
                socketManager.sendSpeechText(text, peerId, messageId);
            });
        }
    );

    /**
     * Initialize meeting
     */
    const initializeMeeting = async (name: string) => {
        try {
            // Connect Socket.IO
            await socketManager.connect();
            const socket = socketManager.getSocket();

            const storedUserType =
                (sessionStorage.getItem('userType') as 'normal' | 'inclusive' | null) ||
                (localStorage.getItem('userType') as 'normal' | 'inclusive' | null);
            const resolvedUserType =
                storedUserType === 'inclusive' || storedUserType === 'normal'
                    ? storedUserType
                    : 'normal';
            localUserTypeRef.current = resolvedUserType;
            setLocalUserType(resolvedUserType);

            // Initialize Peer Manager
            peerManagerRef.current = new PeerManager(socket);

            // Get local media stream
            const stream = await peerManagerRef.current.initLocalStream(
                micOn,
                cameraOn
            );
            setLocalStream(stream);

            // Join meeting room
            socketManager.joinMeeting(code!, name, undefined, resolvedUserType);

            // Setup Socket.IO listeners
            setupSocketListeners(socket);

            console.log(`✓ ${name} joined room ${code}`);
        } catch (err) {
            console.error('Failed to initialize meeting:', err);
            alert(
                'Failed to initialize meeting. Check console for details.'
            );
        }
    };

    /**
     * Setup Socket.IO event listeners
     */
    const setupSocketListeners = (socket: any) => {
        // Existing users in room
        socketManager.onExistingUsers(async (users) => {
            console.log('📋 Existing users in room:', users);
            for (const user of users) {
                if (user.socketId !== socket.id) {
                    console.log(`👤 Adding existing user:`, user.userName);

                    // Add user to state
                    setRemoteUsers((prev) => {
                        const updated = new Map(prev);
                        updated.set(user.socketId, {
                            socketId: user.socketId,
                            peerId: user.peerId || user.socketId,
                            userType: user.userType || (user.inclusiveMode ? 'inclusive' : 'normal'),
                            userName: user.userName,
                            micOn: false,
                            cameraOn: false,
                            inclusiveMode: !!(user.inclusiveMode || user.userType === 'inclusive'),
                        });
                        return updated;
                    });

                    // Create peer connection
                    await createPeerConnection(user.socketId, true);
                }
            }
        });

        // New user joined
        socketManager.onUserJoined(async (data) => {
            const { socketId, peerId, userType, userName: remoteUserName, inclusiveMode } = data;
            console.log(`👋 New user joined:`, remoteUserName, socketId);

            setRemoteUsers((prev) => {
                const updated = new Map(prev);
                updated.set(socketId, {
                    socketId,
                    peerId: peerId || socketId,
                    userType: userType || 'normal',
                    userName: remoteUserName,
                    micOn: false,
                    cameraOn: false,
                    inclusiveMode: !!(inclusiveMode || userType === 'inclusive'),
                });
                console.log(`✓ Remote users now:`, Array.from(updated.keys()));
                return updated;
            });

            // Create peer connection
            await createPeerConnection(socketId, false);
        });

        // User left
        socketManager.onUserLeft((data) => {
            const { socketId } = data;
            peerManagerRef.current?.closePeerConnection(socketId);
            setRemoteUsers((prev) => {
                const updated = new Map(prev);
                updated.delete(socketId);
                return updated;
            });
        });

        // Receive answer
        socketManager.onReceiveAnswer(async (data) => {
            const { fromPeerId, from, answer } = data;
            peerManagerRef.current?.handleAnswer(fromPeerId || from, answer);
        });

        // ICE candidate
        socketManager.onIceCandidate(async (data) => {
            const { fromPeerId, from, candidate } = data;
            peerManagerRef.current?.handleIceCandidate(fromPeerId || from, candidate);
        });

        // User mic changed
        socketManager.onUserMicChanged((data) => {
            const { socketId, micOn: newMicOn } = data;
            setRemoteUsers((prev) => {
                const updated = new Map(prev);
                const user = updated.get(socketId);
                if (user) {
                    user.micOn = newMicOn;
                }
                return updated;
            });
        });

        // User camera changed
        socketManager.onUserCameraChanged((data) => {
            const { socketId, cameraOn: newCameraOn } = data;
            setRemoteUsers((prev) => {
                const updated = new Map(prev);
                const user = updated.get(socketId);
                if (user) {
                    user.cameraOn = newCameraOn;
                }
                return updated;
            });
        });

        // User inclusive mode changed
        socketManager.onUserInclusiveChanged((data) => {
            const { socketId, userType, inclusiveMode } = data;
            setRemoteUsers((prev) => {
                const updated = new Map(prev);
                const user = updated.get(socketId);
                if (user) {
                    user.userType = userType;
                    user.inclusiveMode = !!(inclusiveMode || userType === 'inclusive');
                }
                return updated;
            });
        });

        // Receive speech text
        socketManager.onReceiveSpeechText((data) => {
            const { text, socketId, messageId } = data;

            if (messageId && seenMessageIdsRef.current.has(messageId)) {
                return;
            }
            if (messageId) {
                seenMessageIdsRef.current.add(messageId);
            }

            console.log(`📢 Received speech from ${socketId}:`, text);
            console.log(`🎭 Local userType is: ${localUserTypeRef.current}`);

            // Clear any existing timeout to prevent stacking
            if (speechTimeoutRef.current) {
                clearTimeout(speechTimeoutRef.current);
                speechTimeoutRef.current = null;
            }

            // Update incoming speech regardless of inclusive mode
            setIncomingSpeech(text);
            // AvatarPanel reacts automatically to incomingSpeech prop — no extra call needed

            // Clear speech text after 8 seconds
            speechTimeoutRef.current = setTimeout(() => {
                setIncomingSpeech('');
                speechTimeoutRef.current = null;
            }, 8000);
        });

        socket.off('receive-sign-text');
        socket.on('receive-sign-text', (data: { text: string; sender: string }) => {
            if (!data?.text) {
                return;
            }

            setSignMessages((prev) => {
                const next: SignMessage = {
                    id: `${data.sender}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                    text: data.text,
                    sender: data.sender,
                    timestamp: Date.now(),
                };
                const updated = [...prev, next];
                return updated.length > 20 ? updated.slice(updated.length - 20) : updated;
            });
        });

        // Setup remote stream handler
        peerManagerRef.current?.onRemoteStreamReceived(
            (socketId, stream) => {
                setRemoteUsers((prev) => {
                    const updated = new Map(prev);
                    const user = updated.get(socketId);
                    if (user) {
                        user.stream = stream;
                    }
                    return updated;
                });
            }
        );
    };

    /**
     * Create peer connection with remote user
     */
    const createPeerConnection = async (socketId: string, initiator: boolean) => {
        try {
            await peerManagerRef.current?.createPeerConnection(
                socketId,
                initiator
            );
        } catch (err) {
            console.error(`Failed to create peer connection with ${socketId}:`, err);
        }
    };



    /**
     * Toggle mic on/off
     */
    const handleToggleMic = (enabled: boolean) => {
        console.log('🎤 handleToggleMic called with enabled:', enabled);
        setMicOn(enabled);
        peerManagerRef.current?.toggleAudio(enabled);
        socketManager.toggleMic(enabled);
        console.log('🎤 Audio toggled, starting speech recognition:', enabled);

        if (enabled) {
            startListening();
            resetTranscript();
        } else {
            stopListening();
        }
    };

    /**
     * Toggle camera on/off
     */
    const handleToggleCamera = (enabled: boolean) => {
        console.log('📹 handleToggleCamera called with enabled:', enabled);
        console.log('📹 Current state - cameraOn:', cameraOn, 'hasStream:', !!localStream);
        console.log('📹 Video tracks in stream:', localStream?.getVideoTracks().length || 0);
        
        setCameraOn(enabled);
        peerManagerRef.current?.toggleVideo(enabled);
        socketManager.toggleCamera(enabled);
        
        console.log('📹 Video state updated to:', enabled);
    };



    /**
     * Leave meeting
     */
    const handleLeaveMeeting = () => {
        // Clear speech timeout
        if (speechTimeoutRef.current) {
            clearTimeout(speechTimeoutRef.current);
            speechTimeoutRef.current = null;
        }
        
        socketManager.leaveMeeting();
        peerManagerRef.current?.closeAllConnections();
        socketManager.disconnect();
        navigate('/');
    };

    /**
     * Cleanup on unmount
     */
    useEffect(() => {
        return () => {
            if (speechTimeoutRef.current) clearTimeout(speechTimeoutRef.current);
        };
    }, []);

    /**
     * Toggle sign mode on/off
     */
    const toggleSignDetection = () => {
        setSignModeOn((prev) => !prev);
    };

    /**
     * Handle name submission
     */
    const handleSubmitName = (name: string) => {
        setUserName(name);
        setShowNameInput(false);
        initializeMeeting(name);
    };

    // Render name input dialog
    if (showNameInput) {
        return (
            <NameInputDialog onSubmit={handleSubmitName} code={code!} />
        );
    }

    return (
        <div className="h-screen bg-[#060816] text-white flex flex-col overflow-hidden relative">
            <div className="absolute inset-0 bg-[linear-gradient(rgba(90,110,255,0.07)_1px,transparent_1px),linear-gradient(90deg,rgba(90,110,255,0.07)_1px,transparent_1px)] bg-[size:36px_36px] pointer-events-none" />
            {/* Header */}
            <div className="relative z-10 bg-[#0a0f24]/90 backdrop-blur-lg border-b border-[#2a356d] px-6 py-3 flex items-center justify-between">
                <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 text-white flex items-center justify-center text-sm font-bold shadow-md shadow-blue-500/30">
                        🤟
                    </div>
                    <div>
                        <h1 className="text-lg font-bold text-slate-100">
                            Inclusive Meeting
                        </h1>
                    </div>
                </div>
                <div className="flex items-center gap-3">
                    <div className="px-4 py-1.5 rounded-full bg-blue-500/15 border border-blue-500/40">
                        <span className="text-sm font-bold text-blue-300 tracking-wider">{code}</span>
                    </div>
                    <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/30">
                        <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse"></span>
                        <span className="text-xs font-medium text-emerald-300">Live</span>
                    </div>
                </div>
            </div>

            {/* Main Content */}
            <div className="relative z-10 flex-1 flex gap-4 p-4 overflow-hidden">
                {/* Video Grid + Avatar Panel */}
                <div className="flex-1 flex gap-4 min-w-0">
                    <VideoGrid
                        localStream={localStream}
                        localUserName={userName}
                        localInclusiveMode={localUserType === 'inclusive'}
                        remoteUsers={Array.from(remoteUsers.values())}
                        micOn={micOn}
                        cameraOn={cameraOn}
                    />

                    {/* Side features panel: Avatar (inclusive only) + Sign Video */}
                    {(localUserType === 'inclusive' || signModeOn) && (
                        <div className="w-80 flex flex-col gap-4">
                            {localUserType === 'inclusive' && avatarOn && (
                                <AvatarPanel
                                    ref={avatarRef}
                                    incomingSpeech={incomingSpeech}
                                    inclusiveMode={true}
                                />
                            )}

                            {signModeOn && (
                                <div className="relative h-48">
                                    <SignRecognition roomCode={code!} fallbackStream={localStream} />
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>

            {/* Sign Ticker Panel (Global to room) */}
            <SignTicker messages={signMessages} />



            {/* Control Bar */}
            <Controls
                micOn={micOn}
                onToggleMic={handleToggleMic}
                cameraOn={cameraOn}
                onToggleCamera={handleToggleCamera}
                userType={localUserType}
                avatarOn={avatarOn}
                onToggleAvatar={() => setAvatarOn(!avatarOn)}
                signModeOn={signModeOn}
                onToggleSignMode={toggleSignDetection}
                onLeaveMeeting={handleLeaveMeeting}
                isListening={isListening}
            />
        </div>
    );
}

/**
 * Name Input Dialog Component
 */
function NameInputDialog({ onSubmit, code }: { onSubmit: (name: string) => void; code: string }) {
    const [name, setName] = useState('');
    const [role, setRole] = useState<'normal' | 'inclusive'>('normal');

    const handleSubmit = () => {
        if (name.trim()) {
            sessionStorage.setItem('userType', role);
            onSubmit(name.trim());
        }
    };

    return (
        <div className="h-screen bg-gradient-to-br from-blue-50/50 via-white to-indigo-50/30 flex items-center justify-center">
            {/* Decorative blobs */}
            <div className="fixed inset-0 overflow-hidden pointer-events-none">
                <div className="absolute -top-40 -right-40 w-80 h-80 bg-blue-100/40 rounded-full blur-3xl"></div>
                <div className="absolute -bottom-40 -left-40 w-80 h-80 bg-indigo-100/30 rounded-full blur-3xl"></div>
            </div>

            <div className="glass-card rounded-2xl p-8 max-w-md w-full relative z-10 animate-fade-in-up">
                <div className="text-center mb-6">
                    <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-br from-blue-500 to-indigo-600 text-white text-xl mb-4 shadow-lg shadow-blue-200">
                        🤟
                    </div>
                    <h2 className="text-2xl font-extrabold text-gray-900">
                        Welcome to Meeting
                    </h2>
                    <div className="mt-2 inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-50 border border-blue-100">
                        <span className="text-sm font-bold text-blue-600 tracking-wider">{code}</span>
                    </div>
                </div>

                <input
                    type="text"
                    placeholder="Enter your name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    onKeyPress={(e) => e.key === 'Enter' && handleSubmit()}
                    autoFocus
                    className="w-full px-4 py-3 rounded-xl bg-gray-50 border-2 border-black text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent mb-5 text-center text-lg font-medium transition-all duration-200"
                />

                <div className="mb-6 flex gap-3">
                    <button
                        onClick={() => setRole('normal')}
                        className={`flex-1 py-3 px-4 rounded-xl border-2 transition-all ${
                            role === 'normal' 
                            ? 'bg-blue-50 border-blue-500 text-blue-700 font-bold shadow-md shadow-blue-500/20' 
                            : 'bg-white border-gray-200 text-gray-500 hover:border-gray-300'
                        }`}
                    >
                        🎙️ Normal User
                    </button>
                    <button
                        onClick={() => setRole('inclusive')}
                        className={`flex-1 py-3 px-4 rounded-xl border-2 transition-all ${
                            role === 'inclusive' 
                            ? 'bg-indigo-50 border-indigo-500 text-indigo-700 font-bold shadow-md shadow-indigo-500/20' 
                            : 'bg-white border-gray-200 text-gray-500 hover:border-gray-300'
                        }`}
                    >
                        🤟 Inclusive
                    </button>
                </div>

                <button
                    onClick={handleSubmit}
                    disabled={!name.trim()}
                    className="w-full button-primary disabled:opacity-50 disabled:cursor-not-allowed"
                >
                    Join Meeting
                </button>
            </div>
        </div>
    );
}
