/**
 * Text to Animation Converter
 * Converts speech text into FBX animation URLs for the avatar
 */

import { BACKEND_URL } from "../config/networkConfig";

// Cache for sign mapping
let signMapping = {};
let mappingLoaded = false;

/**
 * Load sign mapping from server
 */
export async function loadSignMapping() {
  if (mappingLoaded) return;

  try {
    const response = await fetch(`${BACKEND_URL}/sign-mapping`);
    if (response.ok) {
      signMapping = await response.json();
      mappingLoaded = true;
      console.log("✓ Sign mapping loaded:", Object.keys(signMapping).length, "words");
    } else {
      console.error("Failed to load sign mapping");
    }
  } catch (error) {
    console.error("Error loading sign mapping:", error);
  }
}

/**
 * Convert text to animation URLs
 * @param {string} text - The speech text to convert
 * @returns {string[]} Array of FBX animation URLs
 */
export function textToAnimationUrls(text) {
  // Ensure mapping is loaded (sync check - should be preloaded)
  if (!mappingLoaded || Object.keys(signMapping).length === 0) {
    console.warn("Sign mapping not loaded yet");
    return [];
  }

  // Normalize text: lowercase, remove punctuation
  const normalized = text
    .toLowerCase()
    .replace(/[^\w\s]|_/g, "")
    .replace(/\s+/g, " ")
    .trim();

  const words = normalized.split(" ");
  const animationUrls = [];
  const missingWords = [];

  for (const word of words) {
    if (!word) continue;

    if (signMapping[word]) {
      // Convert relative path to full URL (using BACKEND_URL which Vite dev-server maps to backend port 8000)
      const url = `${BACKEND_URL}/${signMapping[word]}`;
      animationUrls.push(url);
    } else {
      console.warn(`Word not found in mapping: "${word}"`);
      missingWords.push(word);
    }
  }

  if (missingWords.length > 0) {
    console.log(`Missing words: ${missingWords.join(", ")}`);
  }

  console.log(`📝 Converted "${text}" to ${animationUrls.length} animations`);
  return animationUrls;
}

/**
 * Get animation URL for a specific word
 * @param {string} word - The word to get animation for
 * @returns {string|null} Animation URL or null if not found
 */
export function getAnimationUrl(word) {
  const normalized = word.toLowerCase().replace(/[^\w]/g, "");
  if (signMapping[normalized]) {
    return `${BACKEND_URL}/${signMapping[normalized]}`;
  }
  return null;
}

/**
 * Check if mapping is loaded
 * @returns {boolean}
 */
export function isMappingLoaded() {
  return mappingLoaded && Object.keys(signMapping).length > 0;
}

/**
 * Get available words in mapping
 * @returns {string[]}
 */
export function getAvailableWords() {
  return Object.keys(signMapping);
}
