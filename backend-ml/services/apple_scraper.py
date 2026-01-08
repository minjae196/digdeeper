import requests
from bs4 import BeautifulSoup
import json
import re

def scrape_apple_music_playlist(url: str):
    """
    Scrapes an Apple Music playlist URL to extract track information.
    Returns a list of dictionaries: {"name": str, "artist": str, "album": str}
    """
    print(f"[AppleScraper] Fetching URL: {url}")
    
    headers = {
        "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
    }
    
    try:
        response = requests.get(url, headers=headers, timeout=10)
        response.raise_for_status()
    except Exception as e:
        print(f"[AppleScraper] Error fetching URL: {e}")
        return []

    soup = BeautifulSoup(response.text, "html.parser")
    
    # Strategy 1: Look for the 'serialized-server-data' JSON blob
    script_tag = soup.find("script", id="serialized-server-data")
    if script_tag:
        try:
            data = json.loads(script_tag.string)
            tracks = extract_tracks_from_json(data)
            if tracks:
                print(f"[AppleScraper] Successfully extracted {len(tracks)} tracks via JSON.")
                return tracks
        except Exception as e:
            print(f"[AppleScraper] JSON parsing failed: {e}")

    # Strategy 2: Fallback to Meta Tags (Titles only usually, extracting Artist from URL if possible)
    print(f"[AppleScraper] Falling back to Meta Tags...")
    return extract_tracks_from_meta(soup)

def extract_tracks_from_json(data):
    """
    Parses the massive JSON blob from Apple Music to find the track list.
    """
    tracks = []
    
    # Helper to traverse sections
    def parse_section(section):
        items = section.get('items', [])
        for item in items:
            # We look for items that have a 'title' key
            if 'title' in item:
                track = {
                    "name": item.get('title'),
                    "artist": "Unknown Artist", # Default
                    "album": "Unknown Album"
                }
                
                # Artist and Album are often in 'tertiaryLinks' or 'metrics'
                # Let's try to find them
                
                # 1. Check tertiaryLinks (usually [Album, Artist] or similar)
                t_links = item.get('tertiaryLinks', [])
                
                # Heuristic: Scan links for artist-like metadata
                # Usually link to /artist/...
                for link in t_links:
                    link_type = link.get('segue', {}).get('destination', {}).get('kind')
                    # 'music:artist' or 'catalogItemDetailPage' (could be album or artist)
                    
                    # If we can't determine, we guess:
                    # Often the first one is Album, second is Artist?
                    # Or check 'subtitle' if it exists
                    pass
                
                # BETTER: Check 'keywordDescription' or 'artistName' if available (MusicKit standard)
                if 'artistName' in item:
                    track['artist'] = item['artistName']
                
                # Check for "subtitle" -> often "Artist Name" or "Artist - Album"
                if 'subtitle' in item:
                    # sometimes "Artist Name"
                    track['artist'] = item['subtitle']
                
                # Logic for tertiary links fallback
                # Often index 0 is Album, index 1 is Artist
                if len(t_links) > 0:
                     track['album'] = t_links[0].get('title', 'Unknown Album')
                if len(t_links) > 1:
                     # This is a risky guess, but common in some layouts
                     if track['artist'] == "Unknown Artist":
                         track['artist'] = t_links[1].get('title', 'Unknown Artist')

                tracks.append(track)
                
    # Root is usually list -> item -> data -> sections
    if isinstance(data, list) and len(data) > 0:
        root_data = data[0].get('data', {})
        sections = root_data.get('sections', [])
        for sec in sections:
            # We want the section that has many items (the playlist)
            # Usually section index 1, or check itemKind?
            if len(sec.get('items', [])) > 10: # Simple heuristic
                parse_section(sec)
                
    return tracks

def extract_tracks_from_meta(soup):
    """
    Fallback: Extract from <meta property="music:song" ...>
    URL format: https://music.apple.com/kr/song/<name>/<id>
    This only gives us the Song Name (from URL) and ID. Artist is hard.
    """
    tracks = []
    meta_tags = soup.find_all("meta", property="music:song")
    for meta in meta_tags:
        url = meta.get("content", "")
        # url like https://music.apple.com/kr/song/alright/1440829463
        match = re.search(r'/song/([^/]+)/(\d+)', url)
        if match:
            # URL decoding needed for encoded names
            import urllib.parse
            raw_name = match.group(1)
            name = urllib.parse.unquote(raw_name).replace("-", " ").title()
            
            tracks.append({
                "name": name,
                "artist": "Unknown Artist", # Limitation of meta tag method
                "album": "Unknown Album"
            })
    return tracks

if __name__ == "__main__":
    # Test with the debug HTML file if run directly
    import os
    if os.path.exists("apple_playlist_debug.html"):
        print("Testing with local debug file...")
        with open("apple_playlist_debug.html", "r", encoding="utf-8") as f:
            soup = BeautifulSoup(f.read(), "html.parser")
            script_tag = soup.find("script", id="serialized-server-data")
            if script_tag:
                 data = json.loads(script_tag.string)
                 results = extract_tracks_from_json(data)
                 for i, t in enumerate(results[:5]):
                     print(f"{i+1}. {t['name']} - {t['artist']} ({t['album']})")
