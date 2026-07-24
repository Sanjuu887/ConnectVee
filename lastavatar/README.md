# Real-Time Speech-to-Sign Language Avatar System

This project implements a pipeline to convert text/speech into sign language animation sequences for a 3D avatar.

## Project Structure

```
avatar/
├─ dataset/                  # Contains sign language animations (FBX)
│   ├─ hello/                # Example sign folder
│   │   └─ hello.fbx         # Animation file
│   └─ ...
├─ datasetScanner.ts         # Scans dataset and generates mapping
├─ animationLoader.ts        # Loads animations based on text input
├─ signMapping.json          # Generated mapping (Word -> File Path)
└─ README.md                 # This file
```

## Setup

1.  Install dependencies:
    ```bash
    npm install
    ```

## Usage

### 1. Scan Dataset

Run the scanner to detect new signs and generate/update `signMapping.json`.

```bash
npm run scan-dataset
```

*Note: If you encounter PowerShell execution policy errors, try using `npx ts-node datasetScanner.ts` or run via Command Prompt.*

### 2. Load Animations

You can use the `animationLoader` module in your application:

```typescript
import { textToAnimations, preloadAnimations } from './animationLoader';

// 1. Convert text to animation paths
const animations = textToAnimations("hello you");
console.log(animations); 
// Output: ['dataset/hello/hello.fbx', 'dataset/you/you.fbx']

// 2. Preload animations for performance
preloadAnimations(animations);
```

## features

-   **Dataset Scanning**: Automatically detects Valid sign folders, Missing FBX files, and Empty folders.
-   **Text Normalization**: Converts input text to a standard format for matching.
-   **Edge Case Handling**: skips unknown words and logs warnings.
-   **Caching**: Supports preloading animation files into memory.

