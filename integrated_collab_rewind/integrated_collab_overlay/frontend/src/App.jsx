import { lazy, Suspense } from "react";
import { Routes, Route, Navigate } from "react-router-dom";

const StartScreen = lazy(() => import("./components/StartScreen"));
const MeetingUI = lazy(() => import("./components/MeetingUI"));
const MeetingLobby = lazy(() => import("./components/MeetingLobby"));
const MeetingLockerPage = lazy(() => import("./components/MeetingLockerPage"));
const MeetingDetailPage = lazy(() => import("./components/MeetingDetailPage"));

export default function App() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen w-full bg-[#0a0a16] text-white flex items-center justify-center font-sans">
          <div className="flex flex-col items-center gap-3">
            <div className="w-8 h-8 rounded-full border-4 border-indigo-500 border-t-transparent animate-spin" />
            <p className="text-sm text-white/50 font-medium">Loading Page...</p>
          </div>
        </div>
      }
    >
      <Routes>
        <Route path="/" element={<StartScreen />} />
        <Route path="/meeting" element={<MeetingUI />} />
        <Route path="/meeting/:id" element={<MeetingDetailPage />} />
        <Route path="/lobby/:roomId" element={<MeetingLobby />} />
        <Route path="/join/:roomId" element={<MeetingUI />} />
        <Route path="/locker" element={<MeetingLockerPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
