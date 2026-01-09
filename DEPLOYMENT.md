# Railway Deployment Guide

## Prerequisites
- Railway account (https://railway.app)
- GitHub repository with your code
- Last.fm API key
- Spotify Client ID & Secret

## Deployment Steps

### 1. Prepare Repository
```bash
# Make sure all changes are committed
git add .
git commit -m "Add multi-user support and Railway config"
git push origin main
```

### 2. Create Railway Project
1. Go to https://railway.app/new
2. Click "Deploy from GitHub repo"
3. Select your repository
4. Railway will detect two services

### 3. Configure Python ML Service

**Service Settings:**
- Root Directory: `backend-ml`
- Start Command: Auto-detected from `railway.toml`

**Environment Variables:**
```
LASTFM_API_KEY=your_lastfm_api_key
SPOTIFY_CLIENT_ID=your_spotify_client_id
SPOTIFY_CLIENT_SECRET=your_spotify_client_secret
PORT=${{PORT}}
```

### 4. Configure Spring Boot Service

**Service Settings:**
- Root Directory: `backend-spring`
- Build Command: `./mvnw clean package -DskipTests`
- Start Command: `java -jar target/*.jar --server.port=$PORT`

**Environment Variables:**
```
SERVER_PORT=${{PORT}}
ML_SERVICE_URL=https://your-python-service.railway.app
```

### 5. Update Frontend URL
After deployment, update `app.js`:
```javascript
// Change from localhost to Railway URL
const ML_API_BASE = 'https://your-ml-service.railway.app';
```

### 6. Test Deployment
1. Visit your Spring service URL
2. Create an account with username/password
3. Test all features:
   - Import Playlist
   - Genre Universe
   - My Taste
   - Liked songs

## Estimated Costs
- Python service: ~$3-4/month
- Spring service: ~$3-4/month
- **Total:** ~$6-8/month

Railway free tier: $5/month credit
**For 5 users: Should be FREE or $1-3/month**

## Troubleshooting

### Service Won't Start
- Check logs in Railway dashboard
- Verify environment variables are set
- Ensure build completed successfully

### 500 Errors
- Check Python service logs for missing API keys
- Verify ML_SERVICE_URL is correct in Spring config

### User Data Not Persisting
- Normal! File-based storage resets on redeploy
- For persistence, add PostgreSQL later
