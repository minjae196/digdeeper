import sys
import os
import uvicorn
from fastapi.testclient import TestClient
from main import app

# Create a test client for the FastAPI app
client = TestClient(app)

def test_analyze_and_recommend():
    print("Testing /analyze-and-recommend endpoint...")
    
    # Sample tracks (mocking an imported playlist)
    sample_tracks = [
        {"name": "Alright", "artist": "Kendrick Lamar", "album": "To Pimp A Butterfly"},
        {"name": "King Kunta", "artist": "Kendrick Lamar", "album": "To Pimp A Butterfly"},
        {"name": "Pink + White", "artist": "Frank Ocean", "album": "Blonde"},
        {"name": "Nights", "artist": "Frank Ocean", "album": "Blonde"},
        {"name": "Gravity", "artist": "John Mayer", "album": "Continuum"}
    ]
    
    response = client.post("/analyze-and-recommend", json={"tracks": sample_tracks})
    
    if response.status_code == 200:
        data = response.json()
        print("\n✅ Success!")
        
        print("\n[User Profile]")
        print("Top Tags:", [t['tag'] for t in data['profile']['top_tags'][:5]])
        print("Top Artists:", [a['artist'] for a in data['profile']['top_artists'][:3]])
        
        print("\n[Recommendations]")
        for i, track in enumerate(data['recommendations'][:5]):
            print(f"{i+1}. {track['name']} - {track['artist']} (Score: {track['score']:.2f})")
            if track.get('id').startswith('lastfm-'):
                print(f"   (Not found on Spotify, ID: {track['id']})")
    else:
        print(f"\n❌ Failed: {response.status_code}")
        print(response.text)

if __name__ == "__main__":
    # Check if API Keys are set
    from config import LASTFM_API_KEY, SPOTIFY_CLIENT_ID
    if not LASTFM_API_KEY:
        print("❌ LASTFM_API_KEY is missing in configuration.")
    elif not SPOTIFY_CLIENT_ID:
        print("❌ SPOTIFY_CLIENT_ID is missing (Spotify search will fail/skip).")
    else:
        test_analyze_and_recommend()
