from ytmusicapi import YTMusic

def import_youtube_playlist(url: str):
    """
    Imports a YouTube Music playlist.
    URL Format: https://music.youtube.com/playlist?list=PL...
    """
    print(f"[YouTubeImporter] Fetching Playlist: {url}")
    
    # Extract Playlist ID
    import re
    match = re.search(r'list=([a-zA-Z0-9_-]+)', url)
    if not match:
        raise ValueError("Invalid YouTube Music Playlist URL. Must contain 'list=' parameter.")
    
    playlist_id = match.group(1)
    
    yt = YTMusic() # No auth needed for public playlists
    try:
        # fetch_from_google_cp option might be needed for some regions/IPs but try default first
        print(f"[YouTubeImporter] Attempting to fetch playlist: {playlist_id}")
        # limit=None to fetch all tracks (default is usually 100)
        playlist = yt.get_playlist(playlist_id, limit=None)
        
        tracks = []
        if 'tracks' not in playlist:
             print("[YouTubeImporter] No tracks found. Key 'tracks' missing.")
             return []

        for item in playlist.get('tracks', []):
            tracks.append({
                "name": item.get('title'),
                "artist": item.get('artists', [{}])[0].get('name', 'Unknown Artist'),
                "album": item.get('album', {}).get('name', 'Unknown Album') if item.get('album') else "Unknown Album"
            })
        
        print(f"[YouTubeImporter] Found {len(tracks)} tracks.")
        return tracks
    except Exception as e:
        print(f"[YouTubeImporter] Failed to fetch playlist. detailed error: {e}")
        print("Tip: Make sure the playlist is PUBLIC or UNLISTED (not private).")
        return []

if __name__ == "__main__":
    # Test stub
    import sys
    url = "https://music.youtube.com/playlist?list=PLukdazRLCQrir-dsuPTyTqVNXgO9HpCGg"
    if len(sys.argv) > 1:
        url = sys.argv[1]
    
    print(f"Testing with: {url}")
    print(import_youtube_playlist(url))
