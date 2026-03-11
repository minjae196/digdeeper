from ytmusicapi import YTMusic

def import_youtube_playlist(url: str, max_tracks: int | None = None):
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
        # limit=None should fetch all tracks when available.
        # max_tracks를 주면 상한을 명시한다.
        fetch_limit = max_tracks if isinstance(max_tracks, int) and max_tracks > 0 else None
        playlist = yt.get_playlist(playlist_id, limit=fetch_limit)
        
        tracks = []
        if 'tracks' not in playlist:
             print("[YouTubeImporter] No tracks found. Key 'tracks' missing.")
             return []

        for item in playlist.get('tracks', []):
            artists = item.get("artists") or []
            first_artist = artists[0].get("name") if artists and isinstance(artists[0], dict) else None
            thumbnails = item.get("thumbnails") or []
            cover = thumbnails[-1].get("url") if thumbnails and isinstance(thumbnails[-1], dict) else None
            album_obj = item.get("album") or {}
            tracks.append({
                "id": item.get("videoId"),
                "name": item.get("title"),
                "artist": first_artist or "Unknown Artist",
                "album": album_obj.get("name", "Unknown Album"),
                "album_cover_url": cover,
                "image": cover,
            })
        
        if isinstance(max_tracks, int) and max_tracks > 0:
            tracks = tracks[:max_tracks]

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
