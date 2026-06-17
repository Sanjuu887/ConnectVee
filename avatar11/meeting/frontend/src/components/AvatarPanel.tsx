/**
 * Avatar Panel Component
 * Displays the sign language avatar
 */

import { forwardRef, useState, useEffect, useRef } from 'react';
import { AvatarViewer3D } from './AvatarViewer3D';
import { textToAnimationUrls, loadSignMapping, isMappingLoaded } from '@/utils/animationConverter';

interface AvatarPanelProps {
    incomingSpeech: string;
    inclusiveMode: boolean;
}

const AvatarPanel = forwardRef<HTMLDivElement, AvatarPanelProps>(
    ({ incomingSpeech, inclusiveMode }, ref) => {
        const [animationPlaylist, setAnimationPlaylist] = useState<string[]>([]);
        const [mappingReady, setMappingReady] = useState(false);
        const [speechId, setSpeechId] = useState(0);
        const lastProcessedSpeech = useRef<string>("");

        // Load sign mapping on mount
        useEffect(() => {
            loadSignMapping().then(() => {
                setMappingReady(isMappingLoaded());
            });
        }, []);

        // Convert incoming speech to animations
        useEffect(() => {
            console.log(`🎭 Avatar Panel - Speech: "${incomingSpeech}", Mode: ${inclusiveMode}, Ready: ${mappingReady}`);

            if (incomingSpeech && inclusiveMode && mappingReady) {
                // Only process if this is NEW speech (different from last processed)
                if (incomingSpeech !== lastProcessedSpeech.current) {
                    console.log(`🎭 Converting NEW speech to animations: "${incomingSpeech}"`);
                    lastProcessedSpeech.current = incomingSpeech;
                    
                    const urls = textToAnimationUrls(incomingSpeech);
                    console.log(`📽️ Generated ${urls.length} animation URLs:`, urls);
                    
                    if (urls.length > 0) {
                        // Increment speech ID to force avatar reset
                        setSpeechId(prev => prev + 1);
                        setAnimationPlaylist(urls);
                        console.log(`✓ Animation playlist updated with ${urls.length} animations (ID: ${speechId + 1})`);
                    } else {
                        console.warn('⚠️ No animation URLs generated for:', incomingSpeech);
                    }
                }
            } else if (!incomingSpeech) {
                // Reset when speech is cleared
                lastProcessedSpeech.current = "";
            }
        }, [incomingSpeech, inclusiveMode, mappingReady]);

        const handleAnimationComplete = () => {
            console.log('✓ Animation sequence completed');
        };

        return (
            <div
                ref={ref}
                className={`avatar-panel w-64 h-full min-h-0 rounded-2xl border-2 border-black transition-all duration-300 overflow-hidden ${inclusiveMode
                    ? 'bg-white shadow-lg shadow-blue-50'
                    : 'bg-gray-50/80 opacity-60'
                    }`}
            >
                <div className="h-full min-h-0 flex flex-col items-center p-4 gap-3">
                    {/* Avatar Title */}
                    <div className={`w-full shrink-0 flex items-center justify-center gap-2 ${inclusiveMode ? '' : 'opacity-60'}`}>
                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center text-sm ${inclusiveMode
                            ? 'bg-gradient-to-br from-blue-500 to-indigo-600 text-white shadow-md shadow-blue-100'
                            : 'bg-gray-200 text-gray-400'}`}>
                            🤟
                        </div>
                        <h3 className={`text-base font-bold truncate ${inclusiveMode ? 'text-gray-900' : 'text-gray-400'}`}>
                            Sign Language Avatar
                        </h3>
                    </div>

                    {/* Avatar 3D Viewer */}
                    <div className="avatar-content flex-1 min-h-0 rounded-xl w-full overflow-hidden border-2 border-black" style={{ backgroundColor: '#D9D9D9' }}>
                        {inclusiveMode && mappingReady ? (
                            <AvatarViewer3D
                                key={speechId}
                                playlist={animationPlaylist}
                                onComplete={handleAnimationComplete}
                                skinColor="#FFFFFF"
                            />
                        ) : (
                            <div className="h-full flex flex-col items-center justify-center px-3">
                                <svg
                                    viewBox="0 0 200 200"
                                    fill="none"
                                    xmlns="http://www.w3.org/2000/svg"
                                    className="w-32 h-32"
                                >
                                    <circle cx="100" cy="60" r="30" stroke="#ccc" strokeWidth="2" />
                                    <line x1="100" y1="90" x2="100" y2="140" stroke="#ccc" strokeWidth="2" />
                                    <line x1="100" y1="100" x2="60" y2="120" stroke="#ccc" strokeWidth="2" />
                                    <line x1="100" y1="100" x2="140" y2="120" stroke="#ccc" strokeWidth="2" />
                                    <line x1="100" y1="140" x2="80" y2="180" stroke="#ccc" strokeWidth="2" />
                                    <line x1="100" y1="140" x2="120" y2="180" stroke="#ccc" strokeWidth="2" />
                                </svg>
                                <p className="text-gray-400 text-sm mt-2 text-center">
                                    {!mappingReady ? 'Loading animations...' : 'Avatar Ready'}
                                </p>
                            </div>
                        )}
                    </div>

                    {/* Incoming Speech Display */}
                    {incomingSpeech && inclusiveMode && (
                        <div className="w-full bg-gradient-to-r from-blue-500 to-indigo-600 rounded-xl p-4 text-center shadow-lg shadow-blue-100">
                            <p className="text-blue-100 text-[10px] font-semibold mb-1 uppercase tracking-wider">🎤 Live Speech</p>
                            <p className="text-white text-base font-bold break-words">{incomingSpeech}</p>
                        </div>
                    )}

                    {/* Waiting Text */}
                    {!incomingSpeech && inclusiveMode && (
                        <div className="w-full shrink-0 text-center py-1">
                            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-green-50 border border-green-100">
                                <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse"></span>
                                <p className="text-green-700 text-xs font-medium">Listening for incoming speech...</p>
                            </div>
                        </div>
                    )}

                    {/* Grayed out speech when inclusive mode is off */}
                    {incomingSpeech && !inclusiveMode && (
                        <div className="w-full bg-gray-50 border border-gray-100 rounded-xl p-3 text-center">
                            <p className="text-gray-400 text-sm">Speech detected (enable avatar to view)</p>
                        </div>
                    )}

                    {/* Status */}
                    <p className={`shrink-0 text-[11px] text-center font-medium ${inclusiveMode ? 'text-blue-600' : 'text-gray-400'
                        }`}>
                        {inclusiveMode
                            ? '✓ Inclusive Mode Active'
                            : 'Click Avatar button to activate'}
                    </p>
                </div>
            </div>
        );
    }
);

AvatarPanel.displayName = 'AvatarPanel';

export default AvatarPanel;

