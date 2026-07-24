#!/usr/bin/env node

/**
 * Environment Information Script
 * Run: node env-info.js
 * Shows system and project information
 */

const os = require('os');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

console.log(`
╔════════════════════════════════════════════════════════════════╗
║  ℹ️  Environment Information                                   ║
╚════════════════════════════════════════════════════════════════╝
`);

// System Info
console.log('\n📊 SYSTEM INFORMATION:');
console.log(`  OS: ${os.type()} ${os.release()}`);
console.log(`  Platform: ${os.platform()}`);
console.log(`  Architecture: ${os.arch()}`);
console.log(`  Node.js: ${process.version}`);
console.log(`  npm: ${execSync('npm --version', { encoding: 'utf-8' }).trim()}`);

const lanIps = Object.values(os.networkInterfaces())
	.flat()
	.filter((network) => network && network.family === 'IPv4' && !network.internal)
	.map((network) => network.address);

// Project Info
console.log('\n📁 PROJECT STRUCTURE:');
const serverPkg = JSON.parse(fs.readFileSync(path.join(__dirname, 'server', 'package.json'), 'utf-8'));
const frontendPkg = JSON.parse(fs.readFileSync(path.join(__dirname, 'frontend', 'package.json'), 'utf-8'));

console.log(`\n  Backend:`);
console.log(`    Name: ${serverPkg.name}`);
console.log(`    Version: ${serverPkg.version}`);
console.log(`    Dependencies: ${Object.keys(serverPkg.dependencies || {}).length}`);
console.log(`    Dev Dependencies: ${Object.keys(serverPkg.devDependencies || {}).length}`);

console.log(`\n  Frontend:`);
console.log(`    Name: ${frontendPkg.name}`);
console.log(`    Version: ${frontendPkg.version}`);
console.log(`    Dependencies: ${Object.keys(frontendPkg.dependencies || {}).length}`);
console.log(`    Dev Dependencies: ${Object.keys(frontendPkg.devDependencies || {}).length}`);

// Ports
console.log('\n🌐 NETWORK CONFIGURATION:');
console.log(`  Backend Port: 3000`);
console.log(`  Frontend Port: 5173`);
console.log(`  Backend URL: http://127.0.0.1:3000`);
console.log(`  Frontend URL: http://localhost:5173`);
if (lanIps.length > 0) {
	console.log(`  LAN URL: http://${lanIps[0]}:3000`);
}

// Browser Support
console.log('\n🌍 BROWSER SUPPORT:');
console.log(`  ✓ Chrome/Chromium 90+`);
console.log(`  ✓ Firefox 88+`);
console.log(`  ✓ Safari 14.1+`);
console.log(`  ✓ Edge 90+`);

// Features
console.log('\n✨ FEATURES:');
console.log(`  ✓ WebRTC Video/Audio (P2P)`);
console.log(`  ✓ Web Speech API (Speech Recognition)`);
console.log(`  ✓ Socket.IO (Real-time Communication)`);
console.log(`  ✓ React + TypeScript (Frontend)`);
console.log(`  ✓ Express + Node.js (Backend)`);
console.log(`  ✓ Tailwind CSS (Styling)`);

console.log('\n');
