/**
 * Text to Animation Converter
 * Converts speech text into FBX animation URLs for the avatar
 */

import { BACKEND_URL } from '@/utils/runtimeConfig';

// Cache for sign mapping
let signMapping: { [key: string]: string } = {};
let mappingLoaded = false;

/**
 * Load sign mapping from server
 */
export async function loadSignMapping(): Promise<void> {
    if (mappingLoaded) return;

    try {
        const response = await fetch(`${BACKEND_URL}/api/sign-mapping`);
        if (response.ok) {
            signMapping = await response.json();
            mappingLoaded = true;
            console.log('✓ Sign mapping loaded:', Object.keys(signMapping).length, 'words');
        } else {
            console.error('Failed to load sign mapping');
        }
    } catch (error) {
        console.error('Error loading sign mapping:', error);
    }
}

/**
 * Convert text to animation URLs
 * @param text - The speech text to convert
 * @returns Array of FBX animation URLs
 */
export function textToAnimationUrls(text: string): string[] {
    // Ensure mapping is loaded (sync check - should be preloaded)
    if (!mappingLoaded || Object.keys(signMapping).length === 0) {
        console.warn('Sign mapping not loaded yet');
        return [];
    }

    // Normalize text: lowercase, remove punctuation
    const normalized = text
        .toLowerCase()
        .replace(/[^\w\s]|_/g, '')
        .replace(/\s+/g, ' ')
        .trim();

    const words = normalized.split(' ');
    const animationUrls: string[] = [];
    const missingWords: string[] = [];

    for (const word of words) {
        if (!word) continue;

        if (signMapping[word]) {
            // Convert relative path to full URL
            const url = `${BACKEND_URL}/${signMapping[word]}`;
            animationUrls.push(url);
        } else {
            console.warn(`Word not found in mapping: "${word}"`);
            missingWords.push(word);
        }
    }

    if (missingWords.length > 0) {
        console.log(`Missing words: ${missingWords.join(', ')}`);
    }

    console.log(`📝 Converted "${text}" to ${animationUrls.length} animations`);
    return animationUrls;
}

/**
 * Get animation URL for a specific word
 * @param word - The word to get animation for
 * @returns Animation URL or null if not found
 */
export function getAnimationUrl(word: string): string | null {
    const normalized = word.toLowerCase().replace(/[^\w]/g, '');
    if (signMapping[normalized]) {
        return `${BACKEND_URL}/${signMapping[normalized]}`;
    }
    return null;
}

/**
 * Check if mapping is loaded
 */
export function isMappingLoaded(): boolean {
    return mappingLoaded && Object.keys(signMapping).length > 0;
}

/**
 * Get available words in mapping
 */
export function getAvailableWords(): string[] {
    return Object.keys(signMapping);
}
