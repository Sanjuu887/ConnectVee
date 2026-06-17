import '@/styles/index.css';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import Home from '@/pages/Home';
import MeetingRoom from '@/pages/MeetingRoom';

ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
        <Router future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
            <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/room/:code" element={<MeetingRoom />} />
            </Routes>
        </Router>
    </React.StrictMode>,
);
