import * as fs from 'fs';
import * as path from 'path';

const MAPPING_FILE = path.join(__dirname, 'signMapping.json');

interface SignMapping {
    [key: string]: string;
}

let mapping: SignMapping = {};

function loadMapping() {
    if (fs.existsSync(MAPPING_FILE)) {
        try {
            const data = fs.readFileSync(MAPPING_FILE, 'utf-8');
            mapping = JSON.parse(data);
            console.log("Mapping loaded successfully.");
        } catch (err) {
            console.error("Error parsing signMapping.json:", err);
            mapping = {};
        }
    } else {
        console.warn("signMapping.json not found. Run 'npm run scan-dataset' first.");
        mapping = {};
    }
}

function textToAnimations(text: string): string[] {
    if (Object.keys(mapping).length === 0) {
        loadMapping();
    }

    // Normalize text: lowercase, remove punctuation (keep spaces)
    const normalized = text.toLowerCase().replace(/[^\w\s]|_/g, "").replace(/\s+/g, " ");
    const words = normalized.split(' ');

    const animationPaths: string[] = [];
    const missingWords: string[] = [];

    for (const word of words) {
        if (!word) continue; // Skip empty strings from split

        if (mapping[word]) {
            animationPaths.push(mapping[word]);
        } else {
            console.warn(`Word not found in mapping: "${word}"`);
            missingWords.push(word);
            // Optional: Backup mapping logic or synonyms could go here
        }
    }

    if (missingWords.length > 0) {
        console.log(`Missing words: ${missingWords.join(', ')}`);
    }

    return animationPaths;
}

// Example usage if run directly
if (require.main === module) {
    const inputText = process.argv[2] || "hello you";
    console.log(`Transforming: "${inputText}"`);
    const result = textToAnimations(inputText);
    console.log("Animation Sequence:", result);
}

const animationCache: { [path: string]: Buffer } = {};

function preloadAnimations(paths: string[]) {
    paths.forEach(p => {
        const fullPath = path.join(__dirname, p);
        if (fs.existsSync(fullPath) && !animationCache[p]) {
            try {
                animationCache[p] = fs.readFileSync(fullPath);
                console.log(`Preloaded: ${p}`);
            } catch (err) {
                console.error(`Failed to preload: ${p}`, err);
            }
        }
    });
}

function getCachedAnimation(path: string): Buffer | undefined {
    return animationCache[path];
}

export { textToAnimations, loadMapping, preloadAnimations, getCachedAnimation };
