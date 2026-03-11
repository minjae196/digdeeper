import os
from dotenv import load_dotenv

# Load environment variables from .env file (for local development)
load_dotenv()

# Read from environment variables (works both locally and on Railway)
LASTFM_API_KEY = os.getenv('LASTFM_API_KEY')
SPOTIFY_CLIENT_ID = os.getenv('SPOTIFY_CLIENT_ID')
SPOTIFY_CLIENT_SECRET = os.getenv('SPOTIFY_CLIENT_SECRET')
SPOTIPY_REDIRECT_URI = os.getenv(
    "SPOTIPY_REDIRECT_URI",
    os.getenv("SPOTIFY_REDIRECT_URI", "http://localhost:3000/api/spotify/callback"),
)
SPOTIPY_SCOPE = os.getenv("SPOTIPY_SCOPE", "playlist-modify-private")
CORS_ALLOW_ORIGINS = [
    origin.strip()
    for origin in os.getenv(
        "CORS_ALLOW_ORIGINS",
        "http://localhost:3000,http://127.0.0.1:3000",
    ).split(",")
    if origin.strip()
]
# Allow local-network origins in development (e.g., phone testing on Wi-Fi)
CORS_ALLOW_ORIGIN_REGEX = os.getenv(
    "CORS_ALLOW_ORIGIN_REGEX",
    r"^https?://(localhost|127\.0\.0\.1|0\.0\.0\.0|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3})(:\d+)?$",
)
# Validate required environment variables
if not LASTFM_API_KEY:
    raise ValueError("LASTFM_API_KEY environment variable is required")
if not SPOTIFY_CLIENT_ID:
    raise ValueError("SPOTIFY_CLIENT_ID environment variable is required")
if not SPOTIFY_CLIENT_SECRET:
    raise ValueError("SPOTIFY_CLIENT_SECRET environment variable is required")
