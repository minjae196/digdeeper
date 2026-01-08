#!/bin/bash

# start_digging.sh: One command to rule them all (Run everything)

# Color variables
GREEN='\033[0;32m'
BLUE='\033[0;34m'
RED='\033[0;31m'
NC='\033[0m' # No Color

echo -e "${BLUE}===============================================${NC}"
echo -e "${BLUE}🎵 Starting Music Digging Recommender System 🎵${NC}"
echo -e "${BLUE}===============================================${NC}"

# 1. Kill ports if running (Optional but safer)
echo -e "${GREEN}[1/3] Ensuring ports 8000 and 8080 are free...${NC}"
lsof -ti:8000 | xargs kill -9 >/dev/null 2>&1
lsof -ti:8080 | xargs kill -9 >/dev/null 2>&1

# 2. Start Python ML Backend
echo -e "${GREEN}[2/3] Starting Python ML Service (Port 8000)...${NC}"
cd backend-ml
if [ ! -d "venv" ]; then
    echo -e "${RED}Virtual environment not found! Creating one...${NC}"
    python3 -m venv venv
fi
source venv/bin/activate
pip install -r requirements.txt > /dev/null 2>&1

# Run in background and save PID
nohup uvicorn main:app --reload --port 8000 > ../ml-server.log 2>&1 &
ML_PID=$!
echo "   -> Python ML Server PID: $ML_PID"
cd ..

# 3. Start Spring Boot Backend
echo -e "${GREEN}[3/3] Starting Spring Boot Backend (Port 8080)...${NC}"
cd backend-spring
# Run in background
nohup ./gradlew bootRun > ../spring-server.log 2>&1 &
SPRING_PID=$!
echo "   -> Spring Boot Server PID: $SPRING_PID"
cd ..

# 4. Wait for services to be ready
echo -e "${BLUE}Waiting for services to initialize...${NC}"
# Simple sleep, or we could loop check curl
sleep 15

# 5. Open Browser
echo -e "${GREEN}Services are up! Opening Browser...${NC}"
open "http://localhost:8080"

echo -e "${BLUE}===============================================${NC}"
echo -e "${BLUE}   System Running! Press Ctrl+C to stop.       ${NC}"
echo -e "${BLUE}===============================================${NC}"

# Cleanup function
cleanup() {
    echo ""
    echo -e "${RED}Stopping services...${NC}"
    kill $ML_PID
    kill $SPRING_PID
    # Double tap to be sure (gradle daemon sometimes sticks)
    pkill -f "BackendApplication"
    echo -e "${GREEN}Goodbye! 👋${NC}"
    exit
}

# Trap SIGINT (Ctrl+C)
trap cleanup SIGINT

# Keep script running to maintain PIDs
wait
