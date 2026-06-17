import * as fs from 'fs';
import * as path from 'path';

interface ScanResult {
    validEntries: ValidEntry[];
    errors: ValidationError[];
    emptyFolders: string[];
}

interface ValidEntry {
    sign: string;
    animationPath: string; // Relative path
}

interface ValidationError {
    folder: string;
    issue: string; // "Missing FBX", "Multiple FBX"
}

const DATASET_DIR = path.join(__dirname, 'dataset');
const OUTPUT_FILE = path.join(__dirname, 'signMapping.json');

async function scanDataset(dirPath: string): Promise<ScanResult> {
    const result: ScanResult = {
        validEntries: [],
        errors: [],
        emptyFolders: []
    };

    if (!fs.existsSync(dirPath)) {
        console.error(`Dataset directory not found: ${dirPath}`);
        return result;
    }

    const items = await fs.promises.readdir(dirPath, { withFileTypes: true });

    for (const item of items) {
        if (item.isDirectory()) {
            const signName = item.name;
            const signPath = path.join(dirPath, signName);
            const files = await fs.promises.readdir(signPath);

            const fbxFiles = files.filter(file => path.extname(file).toLowerCase() === '.fbx');

            if (fbxFiles.length === 0) {
                // Check if it's truly empty or just missing FBX
                if (files.length === 0) {
                    result.emptyFolders.push(signName);
                } else {
                    result.errors.push({ folder: signName, issue: "Missing FBX" });
                }
            } else if (fbxFiles.length > 1) {
                result.errors.push({ folder: signName, issue: "Multiple FBX files found" });
            } else {
                // Valid entry
                const relativePath = `dataset/${signName}/${fbxFiles[0]}`;
                result.validEntries.push({
                    sign: signName,
                    animationPath: relativePath
                });
            }
        }
    }

    return result;
}

function generateMappingJSON(validEntries: ValidEntry[]) {
    const mapping: { [key: string]: string } = {};
    validEntries.forEach(entry => {
        mapping[entry.sign] = entry.animationPath;
    });

    fs.writeFileSync(OUTPUT_FILE, JSON.stringify(mapping, null, 2));
    console.log(`Generated signMapping.json with ${validEntries.length} entries.`);
}

function printReport(result: ScanResult) {
    console.log("\n--- Dataset Scan Report ---");
    console.log(`✔ Valid Signs: ${result.validEntries.length}`);

    if (result.errors.length > 0) {
        console.log("\n⚠ Validation Errors:");
        result.errors.forEach(err => {
            console.log(`  - ${err.folder}: ${err.issue}`);
        });
    }

    if (result.emptyFolders.length > 0) {
        console.log("\n⚠ Empty Folders:");
        result.emptyFolders.forEach(folder => {
            console.log(`  - ${folder}`);
        });
    }
    console.log("---------------------------\n");
}

async function main() {
    console.log(`Scanning dataset at: ${DATASET_DIR}`);
    const result = await scanDataset(DATASET_DIR);
    printReport(result);
    generateMappingJSON(result.validEntries);
}

// Execute if run directly
if (require.main === module) {
    main().catch(err => console.error(err));
}

export { scanDataset, generateMappingJSON, ScanResult, ValidEntry };
