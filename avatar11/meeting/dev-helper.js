#!/usr/bin/env node

/**
 * Development Helper Script
 * Run: node dev-helper.js
 */

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const isDev = process.argv[2] === 'dev';

console.log(`
╔════════════════════════════════════════════════════════════════╗
║  🎥 Inclusive Meeting - Development Helper                    ║
║  Speech to Sign Language Avatar System                        ║
╚════════════════════════════════════════════════════════════════╝
`);

function run(name, command, args, cwd) {
    return new Promise((resolve, reject) => {
        console.log(`\n📌 Starting ${name}...`);
        console.log(`   Command: ${command} ${args.join(' ')}`);
        console.log(`   Location: ${cwd}`);
        console.log('');

        const process = spawn(command, args, {
            cwd,
            stdio: 'inherit',
            shell: true,
        });

        process.on('exit', (code) => {
            if (code === 0) {
                console.log(`\n✓ ${name} is running`);
                resolve();
            } else {
                console.log(`\n✗ ${name} exited with code ${code}`);
                reject(code);
            }
        });

        process.on('error', (err) => {
            console.error(`✗ Failed to start ${name}:`, err);
            reject(err);
        });
    });
}

async function main() {
    const serverDir = path.join(__dirname, 'server');
    const frontendDir = path.join(__dirname, 'frontend');

    // Check if node_modules exist
    if (!fs.existsSync(path.join(serverDir, 'node_modules'))) {
        console.log('⚠️  Backend dependencies not installed. Installing...');
        await run('Backend Dependencies', 'npm', ['install'], serverDir);
    }

    if (!fs.existsSync(path.join(frontendDir, 'node_modules'))) {
        console.log('⚠️  Frontend dependencies not installed. Installing...');
        await run('Frontend Dependencies', 'npm', ['install'], frontendDir);
    }

    console.log(`
╔════════════════════════════════════════════════════════════════╗
║  🚀 Starting Services                                         ║
╚════════════════════════════════════════════════════════════════╝
`);

    // Start both servers in parallel
    const backend = run('Backend Server', 'npm', ['start'], serverDir);
    const frontend = run(
        'Frontend Dev Server',
        'npm',
        ['run', 'dev'],
        frontendDir
    );

    await Promise.all([backend, frontend]);
}

main().catch((err) => {
    console.error('Fatal error:', err);
    process.exit(1);
});
