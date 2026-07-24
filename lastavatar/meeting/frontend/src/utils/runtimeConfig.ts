const DEFAULT_BACKEND_PORT = 3000;

const runtimeHost = typeof window !== 'undefined' ? window.location.hostname : '127.0.0.1';

export const BACKEND_URL =
    import.meta.env.VITE_BACKEND_URL || `http://${runtimeHost}:${DEFAULT_BACKEND_PORT}`;

export const API_BASE_URL = `${BACKEND_URL}/api`;
