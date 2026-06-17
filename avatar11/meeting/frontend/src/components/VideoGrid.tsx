/**
 * Video Grid Component
 * Displays local video and remote user videos in a grid layout
 */

import { useEffect, useRef } from 'react';

interface VideoGridProps {
    localStream: MediaStream | null;
    localUserName: string;
    localInclusiveMode: boolean;
    remoteUsers: Array<{
        socketId: string;
        userName: string;
        stream?: MediaStream;
        micOn: boolean;
        cameraOn: boolean;
        inclusiveMode: boolean;
    }>;
    micOn: boolean;
    cameraOn: boolean;
}

export default function VideoGrid({
    localStream,
    localUserName,
    localInclusiveMode,
    remoteUsers,
    micOn,
    cameraOn,
}: VideoGridProps) {
    const localVideoRef = useRef<HTMLVideoElement>(null);

    // Setup local video stream
    useEffect(() => {
        console.log('📹 VideoGrid: localStream updated', {
            hasStream: !!localStream,
            hasVideoRef: !!localVideoRef.current,
            cameraOn,
            videoTracks: localStream?.getVideoTracks().length || 0,
            videoTracksEnabled: localStream?.getVideoTracks()[0]?.enabled
        });
        
        if (localVideoRef.current && localStream) {
            localVideoRef.current.srcObject = localStream;
            console.log('✓ VideoGrid: srcObject attached to video element');
        }
    }, [localStream, cameraOn]);

    // Calculate grid layout
    const totalUsers = remoteUsers.length + 1; // +1 for local
    const gridClass =
        totalUsers <= 1
            ? 'grid-cols-1'
            : totalUsers === 2
                ? 'grid-cols-2'
                : totalUsers === 3
                    ? 'grid-cols-2 auto-rows-fr'
                    : 'grid-cols-2 grid-rows-2';

    return (
        <div
            className={`flex-1 min-h-0 grid gap-4 overflow-hidden ${gridClass}`}
        >
            {/* Local Video */}
            <div className="video-container relative min-h-0 border-[#2a356d] bg-[#0a0f24]">
                <video
                    ref={localVideoRef}
                    autoPlay
                    muted
                    playsInline
                    className={`video-element ${!cameraOn ? 'hidden' : ''}`}
                />
                {!cameraOn && (
                    <div className="absolute inset-0 w-full h-full bg-gradient-to-br from-[#101735] to-[#0a1028] flex items-center justify-center">
                        <div className="text-center">
                            <div className="w-20 h-20 rounded-full bg-slate-700/40 flex items-center justify-center mx-auto mb-3">
                                <svg className="w-10 h-10 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0" />
                                </svg>
                            </div>
                            <p className="text-slate-400 text-sm font-medium">Camera Off</p>
                        </div>
                    </div>
                )}
                <div className="absolute top-2 left-2 right-2 z-20 flex items-center justify-between gap-2 rounded-lg bg-black/55 text-white px-2 py-1 backdrop-blur-sm">
                    <span className="flex items-center min-w-0">
                        <span className={`inline-block w-2 h-2 rounded-full mr-2 ${micOn ? 'bg-green-500' : 'bg-red-500'
                            }`} />
                        <span className="truncate text-xs font-semibold">{(localUserName || 'User')} (You)</span>
                    </span>
                    {localInclusiveMode && (
                        <span className="text-[10px] ml-2 shrink-0 bg-blue-600 text-white px-2 py-0.5 rounded-full font-semibold">
                            Avatar On
                        </span>
                    )}
                </div>
            </div>

            {/* Remote Videos */}
            {remoteUsers.map((user) => (
                <RemoteVideoCard key={user.socketId} user={user} />
            ))}

            {/* Empty State */}
            {remoteUsers.length === 0 && (
                <div className="video-container flex items-center justify-center min-h-0 border-[#2a356d] bg-[#0a0f24]">
                    <div className="text-center p-6">
                        <div className="w-20 h-20 rounded-full bg-indigo-500/15 flex items-center justify-center mx-auto mb-4">
                            <svg className="w-10 h-10 text-indigo-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M18 18.72a9.094 9.094 0 003.741-.479 3 3 0 00-4.682-2.72m.94 3.198l.001.031c0 .225-.012.447-.037.666A11.944 11.944 0 0112 21c-2.17 0-4.207-.576-5.963-1.584A6.062 6.062 0 016 18.719m12 0a5.971 5.971 0 00-.941-3.197m0 0A5.995 5.995 0 0012 12.75a5.995 5.995 0 00-5.058 2.772m0 0a3 3 0 00-4.681 2.72 8.986 8.986 0 003.74.477m.94-3.197a5.971 5.971 0 00-.94 3.197M15 6.75a3 3 0 11-6 0 3 3 0 016 0zm6 3a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0zm-13.5 0a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0z" />
                            </svg>
                        </div>
                        <p className="text-slate-300 font-medium">Waiting for others to join...</p>
                        <p className="text-slate-500 text-xs mt-1">Share the meeting code to invite</p>
                    </div>
                </div>
            )}
        </div>
    );
}

/**
 * Remote Video Card Component
 */
function RemoteVideoCard({
    user,
}: {
    user: {
        socketId: string;
        userName: string;
        stream?: MediaStream;
        micOn: boolean;
        cameraOn: boolean;
        inclusiveMode: boolean;
    };
}) {
    const videoRef = useRef<HTMLVideoElement>(null);

    useEffect(() => {
        if (videoRef.current && user.stream) {
            videoRef.current.srcObject = user.stream;
        }
    }, [user.stream]);

    return (
        <div className="video-container relative min-h-0 border-[#2a356d] bg-[#0a0f24]">
            <video
                ref={videoRef}
                autoPlay
                playsInline
                className={`video-element ${!user.cameraOn ? 'hidden' : ''}`}
            />
            {!user.cameraOn && (
                <div className="absolute inset-0 w-full h-full bg-gradient-to-br from-[#101735] to-[#0a1028] flex items-center justify-center">
                    <div className="text-center">
                        <div className="w-20 h-20 rounded-full bg-slate-700/40 flex items-center justify-center mx-auto mb-3">
                            <svg className="w-10 h-10 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0" />
                            </svg>
                        </div>
                        <p className="text-slate-400 text-sm font-medium">Camera Off</p>
                    </div>
                </div>
            )}
            <div className="absolute top-2 left-2 right-2 z-20 flex items-center justify-between gap-2 rounded-lg bg-black/60 text-white px-2 py-1 backdrop-blur-sm">
                <span className="flex items-center min-w-0">
                    <span
                        className={`inline-block w-2 h-2 rounded-full mr-2 ${user.micOn ? 'bg-green-500' : 'bg-red-500'
                            }`}
                    />
                    <span className="truncate text-xs font-semibold">{(user.userName || 'User')}{user.inclusiveMode ? ' (Inclusive)' : ''}</span>
                </span>
                {user.inclusiveMode && (
                    <span className="text-[10px] ml-2 shrink-0 bg-blue-600 text-white px-2 py-0.5 rounded-full font-semibold">
                        Avatar On
                    </span>
                )}
            </div>
        </div>
    );
}
