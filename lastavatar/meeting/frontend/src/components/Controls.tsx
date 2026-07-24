/**
 * Controls Component
 * Meeting controls: Mic, Camera, Inclusive Mode, Leave
 */

interface ControlsProps {
    micOn: boolean;
    onToggleMic: (enabled: boolean) => void;
    cameraOn: boolean;
    onToggleCamera: (enabled: boolean) => void;
    userType: 'normal' | 'inclusive';
    avatarOn: boolean;
    onToggleAvatar: () => void;
    signModeOn: boolean;
    onToggleSignMode: () => void;
    onLeaveMeeting: () => void;
    isListening: boolean;
}

export default function Controls({
    micOn,
    onToggleMic,
    cameraOn,
    onToggleCamera,
    userType,
    avatarOn,
    onToggleAvatar,
    signModeOn,
    onToggleSignMode,
    onLeaveMeeting,
    isListening,
}: ControlsProps) {
    return (
        <div className="relative z-10 bg-[#0a0f24]/90 backdrop-blur-lg border-t border-[#2a356d] px-6 py-4 flex items-center justify-center gap-6">
            {/* Mic Button */}
            <div className="flex flex-col items-center gap-1.5">
                <button
                    onClick={() => onToggleMic(!micOn)}
                    title={micOn ? 'Turn off microphone' : 'Turn on microphone'}
                    className={`button-control ${micOn ? 'active' : 'inactive'
                        } ${isListening ? 'ring-2 ring-blue-400 ring-offset-2' : ''}`}
                >
                    {micOn ? (
                        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
                        </svg>
                    ) : (
                        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                            <path strokeLinecap="round" strokeLinejoin="round" d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2" />
                        </svg>
                    )}
                </button>
                <span className="text-[10px] font-medium text-slate-400">{micOn ? 'Mute' : 'Unmute'}</span>
            </div>

            {/* Camera Button */}
            <div className="flex flex-col items-center gap-1.5">
                <button
                    onClick={() => onToggleCamera(!cameraOn)}
                    title={cameraOn ? 'Turn off camera' : 'Turn on camera'}
                    className={`button-control ${cameraOn ? 'active' : 'inactive'}`}
                >
                    {cameraOn ? (
                        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                        </svg>
                    ) : (
                        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" />
                        </svg>
                    )}
                </button>
                <span className="text-[10px] font-medium text-slate-400">{cameraOn ? 'Stop' : 'Video'}</span>
            </div>

            {/* Avatar Button (Inclusive Only) */}
            {userType === 'inclusive' && (
                <div className="flex flex-col items-center gap-1.5 animate-fade-in-up">
                    <button
                        onClick={onToggleAvatar}
                        title={avatarOn ? 'Turn off Avatar' : 'Turn on Avatar'}
                        className={`button-control ${avatarOn ? 'active !bg-blue-600 shadow-blue-100' : 'inactive'}`}
                    >
                        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
                        </svg>
                    </button>
                    <span className="text-[10px] font-medium text-slate-400">Avatar</span>
                </div>
            )}

            {/* Sign Detect Button */}
            <div className="flex flex-col items-center gap-1.5 animate-fade-in-up">
                <button
                    onClick={onToggleSignMode}
                    title={signModeOn ? 'Disable Sign Mode' : 'Enable Sign Mode'}
                    className={`button-control ${signModeOn ? 'active !bg-indigo-600 shadow-indigo-100' : 'inactive'}`}
                >
                    {signModeOn ? (
                        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                    ) : (
                        <div className="text-xl">🤟</div>
                    )}
                </button>
                <span className="text-[10px] font-medium text-slate-400">Enable Sign Mode</span>
            </div>

            {/* Divider */}
            <div className="w-px h-10 bg-slate-700 mx-1"></div>

            {/* Leave Meeting Button */}
            <div className="flex flex-col items-center gap-1.5">
                <button
                    onClick={onLeaveMeeting}
                    title="Leave meeting"
                    className="button-control !bg-slate-800 text-white shadow-slate-200 shadow-md hover:shadow-lg"
                >
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                    </svg>
                </button>
                <span className="text-[10px] font-medium text-slate-500">Leave</span>
            </div>

            {/* Listening Indicator */}
            {isListening && (
                <div className="flex items-center gap-2 ml-3 px-3 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/30">
                    <div className="flex gap-0.5 items-end h-4">
                        <div className="w-1 h-2 bg-green-500 rounded-full animate-pulse" />
                        <div className="w-1 h-3.5 bg-green-500 rounded-full animate-pulse" style={{ animationDelay: '0.15s' }} />
                        <div className="w-1 h-2.5 bg-green-500 rounded-full animate-pulse" style={{ animationDelay: '0.3s' }} />
                    </div>
                    <span className="text-xs font-semibold text-emerald-300">Listening</span>
                </div>
            )}
        </div>
    );
}
