import os
import sys

import spotipy
from spotipy.oauth2 import SpotifyClientCredentials

# Add parent directory to path to import config if run directly
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
try:
    from config import SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET
except ImportError:
    # Fallback/Mock for testing if config not found in expected path
    SPOTIFY_CLIENT_ID = os.getenv("SPOTIFY_CLIENT_ID")
    SPOTIFY_CLIENT_SECRET = os.getenv("SPOTIFY_CLIENT_SECRET")

def import_spotify_playlist(url: str, max_tracks: int | None = None):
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
    sp = spotipy.Spotify(
        client_credentials_manager=client_credentials_manager,
        requests_timeout=10,
        retries=3,
        status_retries=3,
        status_forcelist=(429, 500, 502, 503, 504),
        backoff_factor=0.5,
    )
    
    try:
        # url can be a direct ID or a full URL
        page_limit = 100
        results = sp.playlist_items(
            url,
            additional_types=["track"],
            limit=page_limit,
            fields="items(track(type,id,name,preview_url,popularity,artists(name),album(name,images))),next",
        )
        tracks = []
        while True:
            for item in results.get("items", []):
                track = item.get('track')
                if not track:
                    continue
                if track.get("type") != "track":
                    continue

                album = track.get("album") or {}
                album_images = album.get("images") or []
                cover = album_images[0]["url"] if album_images else None
                artists = track.get("artists") or []
                artist_name = artists[0].get("name") if artists and isinstance(artists[0], dict) else "Unknown Artist"

                tracks.append({
                    "id": track.get("id"),
                    "name": track.get('name'),
                    "artist": artist_name or "Unknown Artist",
                    "album": album.get("name", "Unknown Album"),
                    "preview_url": track.get("preview_url"),
                    "album_cover_url": cover,
                    "image": cover,
                    "popularity": track.get("popularity"),
                })

                if isinstance(max_tracks, int) and max_tracks > 0 and len(tracks) >= max_tracks:
                    print(f"[SpotifyImporter] Reached max_tracks={max_tracks}.")
                    return tracks

            if not results.get('next'):
                break
            results = sp.next(results)
            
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
