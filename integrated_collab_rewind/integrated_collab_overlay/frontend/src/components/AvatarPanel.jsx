/**
 * Avatar Panel Component
 * Displays the sign language avatar
 */

import { forwardRef, useState, useEffect, useRef } from "react";
import { AvatarViewer3D } from "./AvatarViewer3D";
import {
  textToAnimationUrls,
  loadSignMapping,
  isMappingLoaded,
} from "../utils/animationConverter";

const AvatarPanel = forwardRef(({ incomingSpeech, inclusiveMode }, ref) => {
  const [animationPlaylist, setAnimationPlaylist] = useState([]);
  const [mappingReady, setMappingReady] = useState(false);
  const [speechId, setSpeechId] = useState(0);
  const [datasetStatus, setDatasetStatus] = useState({ exists: false, fbx_files_count: 0, is_ready: true });
  const lastProcessedSpeech = useRef("");

  // Load sign mapping on mount
  useEffect(() => {
    fetch("/api/dataset-status")
      .then((r) => r.json())
      .then((data) => {
        setDatasetStatus(data);
      })
      .catch((err) => console.error("Error checking dataset status:", err));

    loadSignMapping().then(() => {
      setMappingReady(isMappingLoaded());
    });
  }, []);

  // Convert incoming speech to animations
  useEffect(() => {
    console.log(
      `🎭 Avatar Panel - Speech: "${incomingSpeech}", Mode: ${inclusiveMode}, Ready: ${mappingReady}`
    );

    if (incomingSpeech && inclusiveMode && mappingReady) {
      // Only process if this is NEW speech (different from last processed)
      if (incomingSpeech !== lastProcessedSpeech.current) {
        console.log(`🎭 Converting NEW speech to animations: "${incomingSpeech}"`);
        lastProcessedSpeech.current = incomingSpeech;

        const urls = textToAnimationUrls(incomingSpeech);
        console.log(`📽️ Generated ${urls.length} animation URLs:`, urls);

        if (urls.length > 0) {
          // Increment speech ID to force avatar reset
          setSpeechId((prev) => prev + 1);
          setAnimationPlaylist(urls);
          console.log(`✓ Animation playlist updated with ${urls.length} animations (ID: ${speechId + 1})`);
        } else {
          console.warn("⚠️ No animation URLs generated for:", incomingSpeech);
        }
      }
    } else if (!incomingSpeech) {
      // Reset when speech is cleared
      lastProcessedSpeech.current = "";
    }
  }, [incomingSpeech, inclusiveMode, mappingReady]);

  const handleAnimationComplete = () => {
    console.log("✓ Animation sequence completed");
  };

  return (
    <div
      ref={ref}
      className={`avatar-panel w-full h-full min-h-0 rounded-2xl border border-white/[0.08] transition-all duration-300 overflow-hidden ${
        inclusiveMode ? "bg-[#111111] shadow-xl" : "bg-gray-50/80 opacity-60"
      }`}
    >
      <div className="h-full min-h-0 flex flex-col items-center p-4 gap-3">
        {/* Avatar Title */}
        <div
          className={`w-full shrink-0 flex items-center justify-between ${
            inclusiveMode ? "" : "opacity-60"
          }`}
        >
          <div className="flex items-center gap-2">
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center text-sm ${
                inclusiveMode
                  ? "bg-gradient-to-br from-indigo-500 to-purple-600 text-white shadow-md"
                  : "bg-gray-200 text-gray-400"
              }`}
            >
              🤟
            </div>
            <h3
              className={`text-sm font-bold truncate ${
                inclusiveMode ? "text-white/95" : "text-gray-400"
              }`}
            >
              Sign Language Avatar
            </h3>
          </div>
        </div>

        {/* Avatar 3D Viewer */}
        <div
          className="avatar-content flex-1 min-h-0 rounded-xl w-full overflow-hidden border border-white/[0.08] shadow-inner"
          style={{ backgroundColor: "#181a26" }}
        >
          {inclusiveMode && mappingReady && datasetStatus.is_ready ? (
            <AvatarViewer3D
              key={speechId}
              playlist={animationPlaylist}
              onComplete={handleAnimationComplete}
              skinColor="#FFFFFF"
            />
          ) : !datasetStatus.is_ready ? (
            <div className="h-full flex flex-col items-center justify-center p-6 text-center">
              <div className="w-12 h-12 rounded-full bg-amber-500/10 flex items-center justify-center mb-3 border border-amber-500/20">
                <span className="text-amber-400 text-xl font-bold">⚠️</span>
              </div>
              <h4 className="text-white text-xs font-bold mb-1">Dataset Disconnected</h4>
              <p className="text-slate-400 text-[10px] leading-relaxed max-w-[220px]">
                Please copy your sign language dataset folder containing the FBX model animations to:
              </p>
              <code className="bg-black/40 px-2 py-1 rounded text-indigo-300 text-[9px] mt-2 font-mono break-all max-w-[240px]">
                avatar11/dataset/
              </code>
              <p className="text-slate-400 text-[9px] mt-2 italic">
                Once connected, the 3D model animations will activate in the meeting.
              </p>
            </div>
          ) : (
            <div className="h-full flex flex-col items-center justify-center px-3">
              <svg
                viewBox="0 0 200 200"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                className="w-24 h-24"
              >
                <circle cx="100" cy="60" r="30" stroke="#4a5568" strokeWidth="2" />
                <line x1="100" y1="90" x2="100" y2="140" stroke="#4a5568" strokeWidth="2" />
                <line x1="100" y1="100" x2="60" y2="120" stroke="#4a5568" strokeWidth="2" />
                <line x1="100" y1="100" x2="140" y2="120" stroke="#4a5568" strokeWidth="2" />
                <line x1="100" y1="140" x2="80" y2="180" stroke="#4a5568" strokeWidth="2" />
                <line x1="100" y1="140" x2="120" y2="180" stroke="#4a5568" strokeWidth="2" />
              </svg>
              <p className="text-gray-500 text-xs mt-2 text-center">
                {!mappingReady ? "Loading animations..." : "Avatar Ready"}
              </p>
            </div>
          )}
        </div>

        {/* Incoming Speech Display */}
        {incomingSpeech && inclusiveMode && (
          <div className="w-full bg-gradient-to-r from-indigo-500/20 to-purple-600/20 border border-indigo-500/30 rounded-xl p-3 text-center shadow-md">
            <p className="text-indigo-400 text-[9px] font-semibold mb-1 uppercase tracking-wider">
              🎤 Live Speech
            </p>
            <p className="text-white text-xs font-bold break-words">{incomingSpeech}</p>
          </div>
        )}

        {/* Waiting Text */}
        {!incomingSpeech && inclusiveMode && (
          <div className="w-full shrink-0 text-center py-1">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/20">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
              <p className="text-emerald-400 text-[10px] font-medium">Listening for speech...</p>
            </div>
          </div>
        )}

        {/* Grayed out speech when inclusive mode is off */}
        {incomingSpeech && !inclusiveMode && (
          <div className="w-full bg-white/[0.02] border border-white/[0.04] rounded-xl p-3 text-center">
            <p className="text-gray-500 text-xs">Speech detected (enable avatar to view)</p>
          </div>
        )}

        {/* Status */}
        <p
          className={`shrink-0 text-[10px] text-center font-medium ${
            inclusiveMode ? "text-indigo-400" : "text-gray-500"
          }`}
        >
          {inclusiveMode ? "✓ Inclusive Mode Active" : "Click Accessibility button to activate"}
        </p>
      </div>
    </div>
  );
});

AvatarPanel.displayName = "AvatarPanel";

export default AvatarPanel;
