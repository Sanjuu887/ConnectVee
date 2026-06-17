/**
 * Speech Recognition Hook
 * Converts user speech to text in real-time
 */

import { useState, useEffect, useRef } from 'react';

interface SpeechRecognitionEvent extends Event {
    resultIndex: number;
    results: SpeechRecognitionResultList;
}

interface Window {
    SpeechRecognition?: any;
    webkitSpeechRecognition?: any;
}

export function useSpeechRecognition(
    onTextReceived?: (text: string) => void
) {
    const [isListening, setIsListening] = useState(false);
    const [transcript, setTranscript] = useState('');
    const [error, setError] = useState<string | null>(null);
    const recognitionRef = useRef<any>(null);
    const shouldBeListeningRef = useRef(false);
    const isStartingRef = useRef(false);
    const restartTimeoutRef = useRef<NodeJS.Timeout | null>(null);
    const onTextReceivedRef = useRef(onTextReceived);
    const lastFinalTextRef = useRef('');

    // Update ref when callback changes
    useEffect(() => {
        onTextReceivedRef.current = onTextReceived;
    }, [onTextReceived]);

    useEffect(() => {
        const SpeechRecognition =
            (window as Window).SpeechRecognition ||
            (window as Window).webkitSpeechRecognition;

        if (!SpeechRecognition) {
            setError('Speech recognition not supported in this browser');
            return;
        }

        recognitionRef.current = new SpeechRecognition();
        const recognition = recognitionRef.current;

        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = 'en-US';

        recognition.onstart = () => {
            isStartingRef.current = false;
            setIsListening(true);
            setError(null);
            console.log('🎤 Listening...');
        };

        recognition.onresult = (event: SpeechRecognitionEvent) => {
            let interimTranscript = '';
            const finalSegments: string[] = [];

            for (let i = event.resultIndex; i < event.results.length; i++) {
                const transcriptSegment = event.results[i][0].transcript;

                if (event.results[i].isFinal) {
                    finalSegments.push(transcriptSegment.trim());
                } else {
                    interimTranscript += transcriptSegment;
                }
            }

            if (finalSegments.length > 0) {
                const text = finalSegments.join(' ').trim();
                if (text && text !== lastFinalTextRef.current) {
                    lastFinalTextRef.current = text;
                    setTranscript(text);
                    if (onTextReceivedRef.current) {
                        onTextReceivedRef.current(text);
                    }
                }
            } else {
                setTranscript(interimTranscript.trim());
            }
        };

        recognition.onerror = (event: any) => {
            console.log('🚨 Speech recognition error event:', event.error);

            // Ignore 'aborted' errors - they happen when we stop listening
            if (event.error === 'aborted') {
                return;
            }

            // Don't stop on no-speech - just continue listening
            if (event.error === 'no-speech') {
                console.warn('⚠️ No speech detected, but continuing to listen...');
                return;
            }

            console.error('Speech recognition error:', event.error);
            setError(event.error);
        };

        recognition.onend = () => {
            console.log('🛑 Speech recognition ended. shouldBeListening:', shouldBeListeningRef.current, 'isStarting:', isStartingRef.current);

            // Clear any existing restart timeout
            if (restartTimeoutRef.current) {
                clearTimeout(restartTimeoutRef.current);
                restartTimeoutRef.current = null;
            }

            // If we're supposed to be listening and not already trying to start, restart after a brief delay
            if (shouldBeListeningRef.current && !isStartingRef.current) {
                console.log('🔄 Scheduling auto-restart in 100ms...');
                restartTimeoutRef.current = setTimeout(() => {
                    if (shouldBeListeningRef.current && !isStartingRef.current) {
                        try {
                            console.log('🔄 Auto-restarting speech recognition...');
                            isStartingRef.current = true;
                            recognition.start();
                        } catch (err) {
                            console.error('Failed to restart recognition:', err);
                            isStartingRef.current = false;
                            setIsListening(false);
                            shouldBeListeningRef.current = false;
                        }
                    }
                }, 100);
            } else {
                setIsListening(false);
                console.log('🛑 Stopped listening');
            }
        };

        return () => {
            if (restartTimeoutRef.current) {
                clearTimeout(restartTimeoutRef.current);
            }
            if (recognition) {
                shouldBeListeningRef.current = false;
                isStartingRef.current = false;
                recognition.abort();
            }
        };
    }, []); // Empty dependency array - recognition setup only runs once

    const startListening = () => {
        if (!recognitionRef.current) {
            console.error('Speech recognition not initialized');
            return;
        }

        if (shouldBeListeningRef.current) {
            console.log('Already listening, skipping start');
            return;
        }

        if (isStartingRef.current) {
            console.log('Already starting, skipping duplicate start');
            return;
        }

        try {
            console.log('🎤 Starting speech recognition...');
            shouldBeListeningRef.current = true;
            isStartingRef.current = true;
            recognitionRef.current.start();
            setIsListening(true);
        } catch (err: any) {
            console.error('Error starting recognition:', err);
            isStartingRef.current = false;
            // If already started, ignore the error
            if (err.message && err.message.includes('already started')) {
                console.log('Recognition already started, continuing...');
                shouldBeListeningRef.current = true;
                setIsListening(true);
            } else {
                shouldBeListeningRef.current = false;
                setIsListening(false);
            }
        }
    };

    const stopListening = () => {
        console.log('🛑 Stopping speech recognition...');

        // Clear any pending restart
        if (restartTimeoutRef.current) {
            clearTimeout(restartTimeoutRef.current);
            restartTimeoutRef.current = null;
        }

        shouldBeListeningRef.current = false;
        isStartingRef.current = false;
        setIsListening(false);

        if (recognitionRef.current) {
            recognitionRef.current.stop();
        }
    };

    const resetTranscript = () => {
        setTranscript('');
        lastFinalTextRef.current = '';
    };

    return {
        isListening,
        transcript,
        error,
        startListening,
        stopListening,
        resetTranscript,
    };
}

export default useSpeechRecognition;
