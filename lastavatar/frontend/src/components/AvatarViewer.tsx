import React, { useEffect, useState, useRef, useMemo } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, useFBX, Environment, Html } from '@react-three/drei';
import { AnimationMixer, LoopOnce, Color, Mesh, Vector3 } from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader';

interface AvatarViewerProps {
    playlist: string[]; // List of animation URLs to play
    onComplete: () => void;
}

// Separate component for the Avatar logic to use hooks
const AvatarController = ({ playlist, onComplete }: AvatarViewerProps) => {
    // Load the base model (using a fixed path that is known to exist)
    // Use full URL to avoid Vite 404
    const baseFbx = useFBX('http://localhost:3001/dataset/default/first_BoyFBX.fbx');

    // Create mixer only once for the base model
    const mixer = useMemo(() => new AnimationMixer(baseFbx), [baseFbx]);

    const [currentUrlIndex, setCurrentUrlIndex] = useState(0);
    const [isPlaying, setIsPlaying] = useState(false);
    const animationQueue = useRef<string[]>([]);

    // Setup Base Model appearance
    useEffect(() => {
        if (baseFbx) {
            baseFbx.traverse((child) => {
                if ((child as Mesh).isMesh) {
                    const mesh = child as Mesh;
                    // Force white skin/clothes for now as requested
                    // Setting color to white. Use emissive if needed for brightness.
                    if (Array.isArray(mesh.material)) {
                        mesh.material.forEach(m => {
                            (m as any).color = new Color(0xffffff);
                            // Optional: Remove map to ensure pure white if texture is dark
                            // (m as any).map = null; 
                        });
                    } else {
                        (mesh.material as any).color = new Color(0xffffff);
                        // (mesh.material as any).map = null;
                    }
                }
            });
        }
    }, [baseFbx]);

    // Handle updates to playlist (Queueing)
    useEffect(() => {
        if (playlist.length > currentUrlIndex) {
            // Add new items to processing queue
            const newItems = playlist.slice(currentUrlIndex);

            // We process one by one to ensure sequence. 
            // Ideally we could queue them all, but let's just trigger the player.
            processQueue(newItems);

            setCurrentUrlIndex(playlist.length);
        }
    }, [playlist, currentUrlIndex]);

    const processQueue = async (urls: string[]) => {
        // We can't easily async await inside effect without managing state carefully.
        // Instead, we just append to a ref queue and let the player loop handle it?
        // Or simpler: Load and play sequentially.

        for (const url of urls) {
            animationQueue.current.push(url);
        }

        if (!isPlaying) {
            playNextInQueue();
        }
    };

    const playNextInQueue = () => {
        if (animationQueue.current.length === 0) {
            setIsPlaying(false);
            onComplete();
            return;
        }

        setIsPlaying(true);
        const nextUrl = animationQueue.current.shift();
        if (!nextUrl) return;

        // Load the animation file
        const loader = new FBXLoader();
        loader.load(nextUrl, (animObject) => {
            if (animObject.animations.length > 0) {
                const clip = animObject.animations[0];
                const action = mixer.clipAction(clip);

                action.reset();
                action.setLoop(LoopOnce, 1);
                action.clampWhenFinished = true;

                // Fade into new animation
                action.fadeIn(0.2);
                action.play();

                // Listen for finish
                const onFinished = () => {
                    mixer.removeEventListener('finished', onFinished);
                    action.fadeOut(0.2);
                    playNextInQueue();
                };
                mixer.addEventListener('finished', onFinished);
            } else {
                // No animation found, skip
                console.warn(`No animation found in ${nextUrl}`);
                playNextInQueue();
            }
        }, undefined, (error) => {
            console.error(`Error loading animation ${nextUrl}:`, error);
            playNextInQueue();
        });
    };

    useFrame((state, delta) => {
        mixer?.update(delta);
    });

    return <primitive object={baseFbx} scale={0.01} />;
};

export const AvatarViewer: React.FC<AvatarViewerProps> = (props) => {
    return (
        <div className="canvas-container">
            <Canvas camera={{ position: [0, 1.5, 3] }}>
                <ambientLight intensity={0.8} />
                <directionalLight position={[5, 10, 5]} intensity={1} />
                <Environment preset="city" />

                <React.Suspense fallback={<Html center><div style={{ color: 'white' }}>Loading Avatar...</div></Html>}>
                    <AvatarController {...props} />
                </React.Suspense>

                <OrbitControls target={[0, 1, 0]} />
            </Canvas>
            <div className="status-bar" style={{ position: 'absolute', top: 20, right: 20, color: 'white' }}>
                {props.playlist.length > 0 ? `Sequence Length: ${props.playlist.length}` : 'Ready'}
            </div>
        </div>
    );
};
