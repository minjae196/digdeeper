import requests
import urllib.parse

from difflib import SequenceMatcher
import re

def clean_string(s):
    """
    Normalizes string by removing special characters, content in brackets, 
    and converting to lowercase.
    e.g. "Hello (Remix)" -> "hello"
    """
    if not s:
        return ""
    # Remove content in brackets/parentheses
    s = re.sub(r'[\(\[].*?[\)\]]', '', s)
    # Remove non-alphanumeric characters (keep spaces)
    s = re.sub(r'[^a-zA-Z0-9\s]', '', s)
    return s.strip().lower()

def get_similarity(a, b):
    return SequenceMatcher(None, clean_string(a), clean_string(b)).ratio()

def get_itunes_preview(track_name, artist_name):
    """
    Searches iTunes API for a track to get a 30s preview URL.
    Uses strict fuzzy matching to ensure the correct track is found.
    """
    try:
        # Search for the track
        term = f"{track_name} {artist_name}"
        # limit=10 to check more candidates
        url = f"https://itunes.apple.com/search?term={urllib.parse.quote(term)}&limit=10&media=music"
        response = requests.get(url, timeout=5)
        
        if response.status_code == 200:
            data = response.json()
            if data['resultCount'] > 0:
                best_match = None
                best_score = 0.0
                has_artist = bool(clean_string(artist_name))
                
                print(f"[Preview Search] Target: '{track_name}' by '{artist_name}'")

                for result in data['results']:
                    res_track = result.get('trackName', '')
                    res_artist = result.get('artistName', '')
                    preview_url = result.get('previewUrl')
                    
                    if not preview_url:
                        continue
                    
                    # --- FILTERS FOR STUDIO VERSION ---
                    lower_res_track = clean_string(res_track)
                    lower_target = clean_string(track_name)
                    
                    # Keywords to avoid unless explicitly requested
                    avoid_terms = ["acoustic", "live", "remix", "cover", "karaoke", "instrumental"]
                    is_bad_match = False
                    
                    for term in avoid_terms:
                        # If result has term (e.g. "Creep (Acoustic)") BUT target didn't ask for it
                        if term in lower_res_track and term not in lower_target:
                            is_bad_match = True
                            print(f"   -> Skipping '{res_track}' due to unwanted term: '{term}'")
                            break
                    
                    if is_bad_match:
                        continue
                    # ----------------------------------

                    # Calculate similarities
                    track_sim = get_similarity(track_name, res_track)
                    artist_sim = get_similarity(artist_name, res_artist)
                    
                    # Combined score (giving slight weight to artist)
                    combined_score = (track_sim + artist_sim) / 2
                    
                    print(f"   -> Candidate: '{res_track}' by '{res_artist}' | T_Sim: {track_sim:.2f}, A_Sim: {artist_sim:.2f}")

                    # 제목+아티스트 중심 매칭을 우선한다.
                    # 아티스트가 있으면 둘 다 충분히 유사해야 통과시킨다.
                    is_track_ok = track_sim >= 0.72
                    is_artist_ok = artist_sim >= 0.68
                    is_combined_ok = combined_score >= 0.75
                    is_track_strict = track_sim >= 0.92

                    passes_threshold = False
                    if has_artist:
                        passes_threshold = is_track_ok and is_artist_ok and is_combined_ok
                    else:
                        # 아티스트 정보가 없는 경우는 오매칭 위험이 커서 거의 exact에 가깝게 제한
                        passes_threshold = is_track_strict

                    if passes_threshold and combined_score > best_score:
                        best_score = combined_score
                        best_match = preview_url
                
                if best_match:
                    print(f"   => MATCH FOUND! Score: {best_score:.2f}")
                    return best_match
                else:
                    print("   => No close match found.")

    except Exception as e:
        print(f"Error fetching iTunes preview for {track_name}: {e}")
    
    return None
