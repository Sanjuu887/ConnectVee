export interface SignMapping {
    [key: string]: string;
}

const API_BASE = 'http://localhost:3001';

export async function fetchMapping(): Promise<SignMapping> {
    try {
        const response = await fetch(`${API_BASE}/api/mapping`);
        if (!response.ok) throw new Error("Failed to fetch mapping");
        return await response.json();
    } catch (err) {
        console.error(err);
        return {};
    }
}

export function getAnimationUrl(relativePath: string): string {
    return `${API_BASE}/${relativePath}`;
}
