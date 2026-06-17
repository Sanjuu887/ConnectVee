/**
 * API Service
 * Handles API calls to the backend
 */

import { API_BASE_URL } from '@/utils/runtimeConfig';

/**
 * Create a new meeting
 */
export async function createMeeting(): Promise<string> {
    const response = await fetch(`${API_BASE_URL}/create-meeting`, {
        method: 'POST',
    });

    if (!response.ok) {
        throw new Error('Failed to create meeting');
    }

    const data = await response.json();
    return data.code;
}

/**
 * Validate meeting code
 */
export async function validateCode(code: string): Promise<boolean> {
    const response = await fetch(`${API_BASE_URL}/validate-code`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
    });

    if (!response.ok) {
        throw new Error('Failed to validate code');
    }

    const data = await response.json();
    return data.valid;
}
