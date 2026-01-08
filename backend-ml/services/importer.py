import plistlib
from typing import List, Dict, Any

def parse_apple_music_xml(file_content: bytes) -> List[Dict[str, Any]]:
    """
    Parses Apple Music Library XML content and returns a list of tracks.
    """
    try:
        plist_data = plistlib.loads(file_content)
        tracks_dict = plist_data.get('Tracks', {})
        
        parsed_tracks = []
        for track_id, track_info in tracks_dict.items():
            # Basic validation: Must have Name and Artist
            if 'Name' not in track_info or 'Artist' not in track_info:
                continue
                
            parsed_tracks.append({
                "source": "apple_music",
                "source_id": str(track_info.get('Track ID', '')),
                "name": track_info.get('Name'),
                "artist": track_info.get('Artist'),
                "album": track_info.get('Album', ''),
                "genre": track_info.get('Genre', ''),
                "rating": track_info.get('Rating', 0) / 20.0 if 'Rating' in track_info else 0.0, # Convert 0-100 to 0-5
                "play_count": track_info.get('Play Count', 0),
                "date_added": track_info.get('Date Added', None)
            })
            
        return parsed_tracks
    except Exception as e:
        print(f"Error parsing Apple Music XML: {e}")
        return []
