import { textToAnimations } from './animationLoader';

const testCases = [
    "hello you",
    "hello missing",
    "Missing Hello",
    ""
];

testCases.forEach(input => {
    console.log(`\nInput: "${input}"`);
    const result = textToAnimations(input);
    console.log("Output:", result);
});
