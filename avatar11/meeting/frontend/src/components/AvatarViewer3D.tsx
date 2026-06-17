/**
 * 3D Avatar Viewer for Sign Language
 * Displays animated 3D avatar using FBX animations
 */

import React, { useEffect, useState, useRef, useMemo, Component, type ReactNode } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, useFBX, Environment, Html } from '@react-three/drei';
import { AnimationMixer, LoopOnce, Color, Mesh, Group } from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { BACKEND_URL } from '@/utils/runtimeConfig';

interface AvatarViewer3DProps {
    playlist: string[]; // List of animation URLs to play
    onComplete?: () => void;
    skinColor?: string; // Hex color for avatar skin (default: #F5F0E8)
}

interface ErrorBoundaryProps {
    children: ReactNode;
    fallback: ReactNode;
}

interface ErrorBoundaryState {
    hasError: boolean;
}

class CanvasErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
    public state: ErrorBoundaryState = {
        hasError: false
    };

    public static getDerivedStateFromError(): ErrorBoundaryState {
        return { hasError: true };
    }

    public componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
        console.error("Uncaught error inside CanvasErrorBoundary:", error, errorInfo);
    }

    public render() {
        if (this.state.hasError) {
            return this.props.fallback;
        }

        return this.props.children;
    }
}

// Separate component for the Avatar logic to use hooks
const AvatarController = ({ playlist, onComplete, skinColor = '#FFFFFF' }: AvatarViewer3DProps) => {
    // Load the base model
    const baseFbx = useFBX(`${BACKEND_URL}/dataset/default/first_BoyFBX.fbx`);

    // Create mixer only once for the base model
    const mixer = useMemo(() => new AnimationMixer(baseFbx), [baseFbx]);

    const [currentUrlIndex, setCurrentUrlIndex] = useState(0);
    const [isPlaying, setIsPlaying] = useState(false);
    const animationQueue = useRef<string[]>([]);
    const safetyTimeoutRef = useRef<NodeJS.Timeout | null>(null);
    const currentActionRef = useRef<any>(null);

    // Setup Base Model appearance
    useEffect(() => {
        if (baseFbx) {
            baseFbx.traverse((child) => {
                if ((child as Mesh).isMesh) {
                    const mesh = child as Mesh;

                    // Only apply skin color if the mesh name suggests it's skin
                    // Otherwise, keep original textures (clothing)
                    const isSkin = mesh.name.toLowerCase().includes('skin') ||
                        mesh.name.toLowerCase().includes('hand') ||
                        mesh.name.toLowerCase().includes('face');

                    if (isSkin) {
                        if (Array.isArray(mesh.material)) {
                            mesh.material.forEach(m => {
                                (m as any).color = new Color(skinColor);
                            });
                        } else {
                            (mesh.material as any).color = new Color(skinColor);
                        }
                    }
                }
            });
        }
    }, [baseFbx, skinColor]);

    // Handle updates to playlist (Queueing)
    useEffect(() => {
        console.log(`🎥 AvatarViewer3D - Playlist updated. Length: ${playlist.length}, Current Index: ${currentUrlIndex}`);
        if (playlist.length > 0) {
            // Reset and play all animations when playlist changes
            console.log(`🔄 Resetting animation queue and playing ${playlist.length} animations`);
            animationQueue.current = [];
            setCurrentUrlIndex(0);
            setIsPlaying(false);
            processQueue(playlist);
        }
    }, [playlist]);

    const processQueue = async (urls: string[]) => {
        console.log(`🎬 Processing queue with ${urls.length} URLs`);
        for (const url of urls) {
            animationQueue.current.push(url);
        }

        if (!isPlaying) {
            console.log(`▶️ Starting playback`);
            playNextInQueue();
        } else {
            console.log(`⏸️ Already playing, added to queue`);
        }
    };

    const playNextInQueue = () => {
        // Clear any existing safety timeout
        if (safetyTimeoutRef.current) {
            clearTimeout(safetyTimeoutRef.current);
            safetyTimeoutRef.current = null;
        }

        if (animationQueue.current.length === 0) {
            setIsPlaying(false);
            if (onComplete) onComplete();
            return;
        }

        setIsPlaying(true);
        const nextUrl = animationQueue.current.shift();
        if (!nextUrl) return;

        console.log(`🎬 Playing animation: ${nextUrl}`);

        // Load the animation file
        const loader = new FBXLoader();
        loader.load(
            nextUrl,
            (animObject: Group) => {
                if (animObject.animations.length > 0) {
                    const clip = animObject.animations[0];
                    
                    // Stop current action if any to prevent conflicts
                    if (currentActionRef.current) {
                        currentActionRef.current.stop();
                    }

                    const action = mixer.clipAction(clip);
                    currentActionRef.current = action;

                    action.reset();
                    action.setLoop(LoopOnce, 1);
                    action.clampWhenFinished = true;

                    // Fade into new animation
                    action.fadeIn(0.2);
                    action.play();

                    // Safety timeout: if animation doesn't finish in 10 seconds, move on
                    safetyTimeoutRef.current = setTimeout(() => {
                        console.warn(`⚠️ Animation timeout for ${nextUrl}, skipping to next`);
                        playNextInQueue();
                    }, 10000);

                    // Listen for finish
                    const onFinished = () => {
                        if (safetyTimeoutRef.current) {
                            clearTimeout(safetyTimeoutRef.current);
                            safetyTimeoutRef.current = null;
                        }
                        mixer.removeEventListener('finished', onFinished);
                        action.fadeOut(0.2);
                        currentActionRef.current = null;
                        playNextInQueue();
                    };
                    mixer.addEventListener('finished', onFinished);
                } else {
                    console.warn(`No animation found in ${nextUrl}`);
                    playNextInQueue();
                }
            },
            undefined,
            (error: unknown) => {
                console.error(`Error loading animation ${nextUrl}:`, error);
                playNextInQueue();
            }
        );
    };

    useFrame((_state, delta) => {
        mixer?.update(delta);
    });

    // Cleanup on unmount
    useEffect(() => {
        return () => {
            if (safetyTimeoutRef.current) {
                clearTimeout(safetyTimeoutRef.current);
            }
            if (currentActionRef.current) {
                currentActionRef.current.stop();
            }
            mixer.stopAllAction();
        };
    }, [mixer]);

    return <primitive object={baseFbx} scale={0.01} position={[0, -0.15, 0]} />;
};

export const AvatarViewer3D: React.FC<AvatarViewer3DProps> = (props) => {
    return (
        <div className="w-full h-full relative">
            <CanvasErrorBoundary
                fallback={
                    <div className="h-full flex flex-col items-center justify-center p-6 bg-[#181a26] text-center border border-red-500/35 rounded-xl">
                        <div className="w-12 h-12 rounded-full bg-red-500/10 flex items-center justify-center mb-3">
                            <span className="text-red-500 text-2xl font-bold">⚠️</span>
                        </div>
                        <h4 className="text-white text-sm font-bold mb-1">
                            Failed to load 3D Avatar
                        </h4>
                        <p className="text-slate-400 text-[11px] leading-relaxed max-w-[200px]">
                            Please ensure the <code className="bg-black/40 px-1 py-0.5 rounded text-indigo-300">dataset</code> folder containing the FBX model animations is present at the project root.
                        </p>
                    </div>
                }
            >
                <Canvas
                    camera={{ position: [0, 1.6, 2.2], fov: 40 }}
                    gl={{ toneMappingExposure: 1.5 }}
                >
                    <ambientLight intensity={2.0} />
                    <directionalLight position={[2, 5, 2]} intensity={2.5} />
                    <directionalLight position={[-2, 1, -2]} intensity={1.5} color="#ffffff" />
                    <Environment preset="studio" />

                    <React.Suspense
                        fallback={
                            <Html center>
                                <div className="text-gray-500 text-sm font-medium flex items-center gap-2">
                                    <svg className="animate-spin w-4 h-4" viewBox="0 0 24 24" fill="none"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" /><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" /></svg>
                                    Loading Avatar...
                                </div>
                            </Html>
                        }
                    >
                        <AvatarController {...props} />
                    </React.Suspense>

                    <OrbitControls
                        target={[0, 1.2, 0]}
                        enableZoom={true}
                        enablePan={false}
                        minDistance={1.2}
                        maxDistance={6}
                        zoomSpeed={0.8}
                    />
                </Canvas>
            </CanvasErrorBoundary>
            {props.playlist.length > 0 && (
                <div className="absolute top-3 right-3 bg-blue-600 text-white text-[10px] font-bold px-2.5 py-1 rounded-full shadow-md">
                    Queue: {props.playlist.length}
                </div>
            )}
        </div>
    );
};
