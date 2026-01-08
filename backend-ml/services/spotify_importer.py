import spotipy
from spotipy.oauth2 import SpotifyClientCredentials
import sys
import os

# Add parent directory to path to import config if run directly
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
try:
    from config import SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET
except ImportError:
    # Fallback/Mock for testing if config not found in expected path
    SPOTIFY_CLIENT_ID = os.getenv("SPOTIFY_CLIENT_ID")
    SPOTIFY_CLIENT_SECRET = os.getenv("SPOTIFY_CLIENT_SECRET")

def import_spotify_playlist(url: str):
    """
    Imports a Spotify playlist.
    URL Format: https://open.spotify.com/playlist/...
    """
    print(f"[SpotifyImporter] Fetching Playlist: {url}")
    
    if not SPOTIFY_CLIENT_ID or not SPOTIFY_CLIENT_SECRET:
        raise ValueError("Spotify Client ID and Secret not configured.")

    # Authenticate with Client Credentials (sufficient for public playlists)
    client_credentials_manager = SpotifyClientCredentials(
        client_id=SPOTIFY_CLIENT_ID, 
        client_secret=SPOTIFY_CLIENT_SECRET
    )
    sp = spotipy.Spotify(client_credentials_manager=client_credentials_manager)
    
    try:
        # url can be a direct ID or a full URL
        results = sp.playlist_items(url, additional_types=['track'])
        tracks = []
        
        items = results['items']
        while results['next']:
            results = sp.next(results)
            items.extend(results['items'])
            
        for item in items:
            track = item.get('track')
            if not track:
                continue
                
            tracks.append({
                "name": track.get('name'),
                "artist": track['artists'][0]['name'] if track.get('artists') else "Unknown Artist",
                "album": track['album']['name'] if track.get('album') else "Unknown Album"
            })
            
        print(f"[SpotifyImporter] Found {len(tracks)} tracks.")
        return tracks

    except Exception as e:
        print(f"[SpotifyImporter] Error: {e}")
        raise e

if __name__ == "__main__":
    import sys
    # Test valid URL placeholder
    url = "https://open.spotify.com/playlist/5bBnfUsfS9yFd12EEdLXJW?si=414600a9dd26422e&nd=1&dlsi=31716fa371eb4c18"
    if len(sys.argv) > 1:
        url = sys.argv[1]
    
    print(f"Testing with: {url}")
    try:
        print(import_spotify_playlist(url)[:5]) # Print first 5
    except Exception as e:
        print(f"Failed: {e}")
