#!/bin/bash

# Inclusive Meeting - Quick Start Script
# This script will:
# 1. Install dependencies for both frontend and backend
# 2. Start the backend server
# 3. Start the frontend dev server

echo "🚀 Starting Inclusive Meeting Application..."
echo ""

# Check if npm is installed
if ! command -v npm &> /dev/null; then
    echo "❌ npm is not installed. Please install Node.js and npm first."
    exit 1
fi

echo "📦 Installing backend dependencies..."
cd server
npm install
if [ $? -ne 0 ]; then
    echo "❌ Failed to install backend dependencies"
    exit 1
fi
echo "✓ Backend dependencies installed"
echo ""

echo "📦 Installing frontend dependencies..."
cd ../frontend
npm install
if [ $? -ne 0 ]; then
    echo "❌ Failed to install frontend dependencies"
    exit 1
fi
echo "✓ Frontend dependencies installed"
echo ""

echo "🎉 Setup complete!"
echo ""
echo "To start the application:"
echo "  1. Terminal 1 (Backend): cd server && npm start"
echo "  2. Terminal 2 (Frontend): cd frontend && npm run dev"
echo ""
echo "Then open: http://localhost:5173"
