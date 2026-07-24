import { useEffect, useRef } from 'react';

export interface SignMessage {
    id: string;
    text: string;
    sender: string;
    timestamp: number;
}

interface SignTickerProps {
    messages: SignMessage[];
}

export default function SignTicker({ messages }: SignTickerProps) {
    const containerRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (containerRef.current) {
            containerRef.current.scrollTop = containerRef.current.scrollHeight;
        }
    }, [messages]);

    if (messages.length === 0) return null;

    return (
        <div className="absolute bottom-24 left-1/2 -translate-x-1/2 w-full max-w-3xl z-50 pointer-events-none">
            <div className="bg-black/60 backdrop-blur-md border border-white/10 p-4 rounded-2xl shadow-2xl">
                <div className="text-xs text-blue-400 font-semibold uppercase tracking-wider mb-2">Live Sign Detection</div>
                <div
                    ref={containerRef}
                    className="flex flex-wrap gap-2 max-h-[100px] overflow-y-auto scrollbar-hide pointer-events-auto"
                >
                    {messages.map((msg) => (
                        <div key={msg.id} className="bg-white/10 px-3 py-1.5 rounded-lg border border-white/5 animate-fade-in-up">
                            <span className="text-slate-400 text-sm font-medium mr-2">[{msg.sender.slice(0, 6)}]:</span>
                            <span className="text-white font-bold tracking-wide">{msg.text}</span>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
