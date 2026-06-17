import { Routes, Route, Navigate } from "react-router-dom";
import StartScreen from "./components/StartScreen";
import MeetingUI from "./components/MeetingUI";
import MeetingLobby from "./components/MeetingLobby";
import MeetingLockerPage from "./components/MeetingLockerPage";
import MeetingDetailPage from "./components/MeetingDetailPage";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<StartScreen />} />
      <Route path="/meeting" element={<MeetingUI />} />
      <Route path="/meeting/:id" element={<MeetingDetailPage />} />
      <Route path="/lobby/:roomId" element={<MeetingLobby />} />
      <Route path="/join/:roomId" element={<MeetingUI />} />
      <Route path="/locker" element={<MeetingLockerPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
