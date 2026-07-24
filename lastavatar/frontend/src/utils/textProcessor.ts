export function normalizeText(text: string, availableSigns: string[] = []): string[] {
    const rawWords = text
        .toLowerCase()
        .replace(/[^\w\s]|_/g, "")
        .replace(/\s+/g, " ")
        .trim()
        .split(' ');

    const result: string[] = [];
    let i = 0;

    // Create a Set for O(1) lookup
    const signSet = new Set(availableSigns.map(s => s.toLowerCase()));

    while (i < rawWords.length) {
        let matchFound = false;

        // Try to match longest phrase starting at i
        // Max phrase length could be assumed (e.g. 5) or unbound. 
        // For now, check all remaining length.
        for (let j = rawWords.length; j > i; j--) {
            const phrase = rawWords.slice(i, j).join(' ');
            if (signSet.has(phrase)) {
                result.push(phrase);
                i = j; // Advance past the phrase
                matchFound = true;
                break;
            }
        }

        if (!matchFound) {
            // Keep original word if not found (will fail lookup later but preserves order)
            // Or skip? Existing logic kept 'missing' keys effectively because map returned undefined.
            // Let's keep the word so we can warn about it.
            result.push(rawWords[i]);
            i++;
        }
    }

    return result;
}
