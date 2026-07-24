/**
 * Home Page
 * Create or Join meeting
 */

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { createMeeting, validateCode } from '@/utils/api';

export default function Home() {
    const navigate = useNavigate();
    const [joinCode, setJoinCode] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    const handleCreateMeeting = async () => {
        setLoading(true);
        setError('');
        try {
            const code = await createMeeting();
            navigate(`/room/${code}`);
        } catch (err) {
            setError('Failed to create meeting. Please try again.');
            console.error(err);
        } finally {
            setLoading(false);
        }
    };

    const handleJoinMeeting = async () => {
        if (!joinCode.trim()) {
            setError('Please enter a meeting code');
            return;
        }

        setLoading(true);
        setError('');
        try {
            const valid = await validateCode(joinCode);
            if (valid) {
                navigate(`/room/${joinCode}`);
            } else {
                setError('Invalid meeting code. Please check and try again.');
            }
        } catch (err) {
            setError('Failed to validate code. Please try again.');
            console.error(err);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="min-h-screen bg-[#060816] text-white relative overflow-hidden">
            <div className="absolute inset-0 bg-[linear-gradient(rgba(90,110,255,0.08)_1px,transparent_1px),linear-gradient(90deg,rgba(90,110,255,0.08)_1px,transparent_1px)] bg-[size:36px_36px] pointer-events-none" />
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(99,102,241,0.18),transparent_45%)] pointer-events-none" />

            <div className="relative z-10 max-w-5xl mx-auto px-4 py-10">
                <div className="w-full rounded-2xl border border-[#28305e] bg-[#0a0f24]/80 backdrop-blur-sm px-6 py-4 flex items-center justify-between mb-12">
                    <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-500 to-blue-500 flex items-center justify-center text-sm">🤟</div>
                        <span className="font-semibold text-slate-200">ConnectVee</span>
                    </div>
                    <span className="text-sm text-slate-400">Start or join your meeting</span>
                </div>

                <div className="text-center mb-10 animate-fade-in-up">
                    <h1 className="text-5xl font-extrabold tracking-tight mb-3">
                        <span className="text-white">Good Afternoon, </span>
                        <span className="text-indigo-400">Guest</span>
                    </h1>
                    <p className="text-slate-400 text-lg">Start or join a meeting to connect with your team</p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-3xl mx-auto">
                    <div className="rounded-3xl border border-[#33408c] bg-[#0b1128]/90 shadow-[0_0_24px_rgba(79,70,229,0.2)] p-7 animate-fade-in-up-delay-1">
                        <div className="w-12 h-12 rounded-2xl bg-indigo-500/20 border border-indigo-400/40 flex items-center justify-center text-indigo-300 text-xl mb-5">＋</div>
                        <h2 className="text-3xl font-bold text-white mb-2">Create Meeting</h2>
                        <p className="text-slate-400 mb-6">Start a new meeting and invite others to collaborate in real time</p>
                        <button
                            onClick={handleCreateMeeting}
                            disabled={loading}
                            className="w-full h-12 rounded-xl bg-gradient-to-r from-blue-500 to-indigo-500 text-white font-semibold disabled:opacity-50"
                        >
                            {loading ? 'Creating...' : 'Start Now'}
                        </button>
                    </div>

                    <div className="rounded-3xl border border-[#33408c] bg-[#0b1128]/90 shadow-[0_0_24px_rgba(139,92,246,0.2)] p-7 animate-fade-in-up-delay-2">
                        <div className="w-12 h-12 rounded-2xl bg-violet-500/20 border border-violet-400/40 flex items-center justify-center text-violet-300 text-xl mb-5">→</div>
                        <h2 className="text-3xl font-bold text-white mb-2">Join Meeting</h2>
                        <p className="text-slate-400 mb-6">Enter a meeting code to join an existing session instantly</p>
                        <div className="flex gap-2">
                            <input
                                type="text"
                                placeholder="Enter meeting code"
                                value={joinCode}
                                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                                onKeyPress={(e) => e.key === 'Enter' && handleJoinMeeting()}
                                maxLength={6}
                                className="flex-1 h-12 px-4 rounded-xl bg-[#070b1c] border border-[#313d7a] text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                            />
                            <button
                                onClick={handleJoinMeeting}
                                disabled={loading || !joinCode.trim()}
                                className="h-12 px-6 rounded-xl bg-gradient-to-r from-violet-500 to-indigo-500 text-white font-semibold disabled:opacity-50"
                            >
                                {loading ? 'Joining...' : 'Join'}
                            </button>
                        </div>
                    </div>
                </div>

                {error && (
                    <div className="mt-6 max-w-3xl mx-auto p-4 rounded-xl border border-red-500/40 bg-red-900/20 text-red-200 text-sm text-center animate-fade-in-up">
                        {error}
                    </div>
                )}
            </div>
        </div>
    );
}
