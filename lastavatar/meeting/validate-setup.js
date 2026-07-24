#!/usr/bin/env node

/**
 * Validate Setup Script
 * Run: node validate-setup.js
 * Checks if everything is configured correctly
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

console.log(`
╔════════════════════════════════════════════════════════════════╗
║  ✓ Setup Validator - Inclusive Meeting                        ║
╚════════════════════════════════════════════════════════════════╝
`);

let allGood = true;

function check(name, fn) {
    process.stdout.write(`  Checking ${name}... `);
    try {
        const result = fn();
        if (result) {
            console.log('✓');
        } else {
            console.log('✗ FAILED');
            allGood = false;
        }
    } catch (err) {
        console.log('✗ ERROR');
        console.log(`    ${err.message}`);
        allGood = false;
    }
}

// 1. Node.js version
check('Node.js version', () => {
    const version = execSync('node --version', { encoding: 'utf-8' }).trim();
    console.log(`(${version})`);
    const major = parseInt(version.slice(1).split('.')[0]);
    return major >= 18;
});

// 2. NPM installed
check('npm installation', () => {
    execSync('npm --version', { encoding: 'utf-8' });
    return true;
});

// 3. Backend structure
check('Backend folder structure', () => {
    return (
        fs.existsSync(path.join(__dirname, 'server')) &&
        fs.existsSync(path.join(__dirname, 'server', 'package.json')) &&
        fs.existsSync(path.join(__dirname, 'server', 'server.js'))
    );
});

// 4. Frontend structure
check('Frontend folder structure', () => {
    return (
        fs.existsSync(path.join(__dirname, 'frontend')) &&
        fs.existsSync(path.join(__dirname, 'frontend', 'package.json'))
    );
});

// 5. Backend dependencies
check('Backend dependencies', () => {
    const serverNodeModules = path.join(__dirname, 'server', 'node_modules');
    return fs.existsSync(serverNodeModules);
});

// 6. Frontend dependencies
check('Frontend dependencies', () => {
    const frontendNodeModules = path.join(__dirname, 'frontend', 'node_modules');
    return fs.existsSync(frontendNodeModules);
});

// 7. Key backend files
check('Backend files (server.js, package.json)', () => {
    return (
        fs.existsSync(path.join(__dirname, 'server', 'server.js')) &&
        fs.existsSync(path.join(__dirname, 'server', 'package.json'))
    );
});

// 8. Key frontend files
check('Frontend files (package.json, index.html)', () => {
    return (
        fs.existsSync(path.join(__dirname, 'frontend', 'package.json')) &&
        fs.existsSync(path.join(__dirname, 'frontend', 'index.html')) &&
        fs.existsSync(path.join(__dirname, 'frontend', 'src', 'main.tsx'))
    );
});

// 9. Documentation
check('Documentation (README.md, QUICK_START.md)', () => {
    return (
        fs.existsSync(path.join(__dirname, 'README.md')) &&
        fs.existsSync(path.join(__dirname, 'QUICK_START.md'))
    );
});

console.log(`
╔════════════════════════════════════════════════════════════════╗
║  ${allGood ? '✓ Setup is Valid!' : '✗ Setup Incomplete'}                       
║  ${allGood ?
        'Ready to run: npm start (server) & npm run dev (frontend)' :
        'Run: npm install in server/ and frontend/ folders'}
╚════════════════════════════════════════════════════════════════╝
`);

process.exit(allGood ? 0 : 1);
