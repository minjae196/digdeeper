#!/bin/bash

echo "🚀 Preparing for Railway Deployment"
echo "====================================="

# Check if git repo exists
if [ ! -d ".git" ]; then
    echo "❌ No git repository found. Initializing..."
    git init
    git add .
    git commit -m "Initial commit for Railway deployment"
fi

# Check for uncommitted changes
if [[ -n $(git status -s) ]]; then
    echo "📝 Uncommitted changes found. Committing..."
    git add .
    git commit -m "Prepare for Railway deployment"
fi

echo ""
echo "✅ Repository ready for deployment!"
echo ""
echo "Next steps:"
echo "1. Push to GitHub: git push origin main"
echo "2. Go to https://railway.app/new"
echo "3. Connect your GitHub repository"
echo "4. Follow the guide in DEPLOYMENT.md"
echo ""
echo "Environment variables you'll need:"
echo "  - LASTFM_API_KEY"
echo "  - SPOTIFY_CLIENT_ID"
echo "  - SPOTIFY_CLIENT_SECRET"
