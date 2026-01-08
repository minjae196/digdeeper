#!/bin/bash

# Function to check if a command exists
command_exists() {
    command -v "$1" >/dev/null 2>&1
}

echo "==========================================="
echo "🎵 Hybrid Recommender System Launcher 🎵"
echo "==========================================="

# 1. Check Prerequisites
echo "[1/4] Checking Prerequisites..."

if ! command_exists java; then
    echo "❌ Java is not installed. Please install Java 17+."
    echo "   Mac: brew install openjdk@17"
    exit 1
fi

if ! command_exists node; then
    echo "❌ Node.js is not installed. Please install Node 18+."
    echo "   Mac: brew install node"
    exit 1
fi

if ! command_exists python3; then
    echo "❌ Python is not installed."
    exit 1
fi

if ! command_exists gradle; then
    echo "⚠️ Gradle is not installed. Attempting to run without wrapper..."
    echo "   It is recommended to install gradle: brew install gradle"
    # We will try to proceed, but Spring build might fail if no gradle
fi

echo "✅ All tools checked."
echo ""

# 2. Setup Python ML Backend
echo "[2/4] Setting up Python ML Server..."
cd backend-ml
if [ ! -d "venv" ]; then
    echo "   Creating virtual environment..."
    python3 -m venv venv
fi
source venv/bin/activate
echo "   Installing dependencies..."
pip install -r requirements.txt > /dev/null 2>&1
echo "   Starting Python Server in background..."
nohup uvicorn main:app --reload --port 8000 > ../ml-server.log 2>&1 &
ML_PID=$!
echo "   ✅ Python Server running (PID: $ML_PID)"
cd ..
echo ""

# 3. Setup Spring Boot Backend
echo "[3/4] Setting up Spring Boot Server..."
cd backend-spring
echo "   Building and Starting Spring Boot app..."
# Use gradle if available, otherwise fail
if command_exists gradle; then
    gradle bootRun > ../spring-server.log 2>&1 &
    SPRING_PID=$!
    echo "   ✅ Spring Server running (PID: $SPRING_PID)"
else
    echo "❌ Gradle not found. Cannot start Spring Server."
    kill $ML_PID
    exit 1
fi
cd ..
echo ""

# 4. Setup Frontend
echo "[4/4] Setting up Frontend..."
cd frontend
if [ ! -d "node_modules" ]; then
    echo "   Installing Node modules (this might take a while)..."
    npm install > /dev/null 2>&1
fi
echo "   Starting Frontend..."
npm run dev
