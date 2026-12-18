import { lazy, Suspense } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import ConnectVeeLoader from "./components/ConnectVeeLoader";

const StartScreen = lazy(() => import("./pages/StartScreen"));
const MeetingUI = lazy(() => import("./components/MeetingUI"));
const MeetingLobby = lazy(() => import("./pages/MeetingLobby"));
const MeetingLockerPage = lazy(() => import("./pages/MeetingLockerPage"));
const MeetingDetailPage = lazy(() => import("./pages/MeetingDetailPage"));

export default function App() {
  return (
    <Suspense
      fallback={
        <ConnectVeeLoader
          fullscreen
          size="lg"
          message="Preparing your ConnectVee workspace..."
        />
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
