import urllib.parse
import re
from difflib import SequenceMatcher

from services.http_retry import request_with_retry


UNKNOWN_ARTIST_TOKENS = {"unknown artist", "unknown", "n/a", "none", ""}
VERSION_TERMS = {
    "live",
    "acoustic",
    "remix",
    "instrumental",
    "karaoke",
    "sped up",
    "slowed",
    "version",
    "edit",
    "remaster",
    "mono",
    "stereo",
    "demo",
}


def _normalize(value):
    if value is None:
        return ""
    return str(value).strip()


def _clean_string(value):
    value = _normalize(value)
    if not value:
        return ""
    value = re.sub(r'[\(\[].*?[\)\]]', '', value)
    value = re.sub(r'[^a-zA-Z0-9\s]', '', value)
    value = re.sub(r'\s+', ' ', value)
    return value.strip().lower()


def _similarity(a, b):
    clean_a = _clean_string(a)
    clean_b = _clean_string(b)
    if not clean_a or not clean_b:
        return 0.0
    return SequenceMatcher(None, clean_a, clean_b).ratio()


def _is_unknown_artist(artist_name):
    return _clean_string(artist_name) in UNKNOWN_ARTIST_TOKENS


def _version_terms(value):
    normalized = _clean_string(value)
    if not normalized:
        return set()
    found = set()
    for term in VERSION_TERMS:
        if term in normalized:
            found.add(term)
    return found


def _has_version_mismatch(target_title, candidate_title):
    target_terms = _version_terms(target_title)
    candidate_terms = _version_terms(candidate_title)
    # 원곡을 찾을 때 라이브/리믹스/어쿠스틱 등 파생 버전을 오매칭하는 것을 방지한다.
    if target_terms:
        return not target_terms.issubset(candidate_terms)
    return len(candidate_terms) > 0


def _candidate_score(candidate, track_name, artist_name, album_name):
    candidate_track = candidate.get("name", "")
    artists = candidate.get("artists") or []
    candidate_artist = artists[0].get("name") if artists and isinstance(artists[0], dict) else ""
    album = candidate.get("album") or {}
    candidate_album = album.get("name", "")
    track_sim = _similarity(track_name, candidate_track)
    artist_sim = _similarity(artist_name, candidate_artist) if artist_name else 0.0
    album_sim = _similarity(album_name, candidate_album) if album_name else 0.0

    if artist_name and album_name:
        combined = 0.62 * track_sim + 0.26 * artist_sim + 0.12 * album_sim
    elif artist_name:
        combined = 0.72 * track_sim + 0.28 * artist_sim
    elif album_name:
        combined = 0.86 * track_sim + 0.14 * album_sim
    else:
        combined = track_sim

    popularity = candidate.get("popularity")
    if isinstance(popularity, (int, float)):
        combined += min(float(popularity) / 1000.0, 0.04)

    return combined, track_sim, artist_sim, album_sim


def search_track_on_spotify(
    track_name,
    artist_name=None,
    album_name=None,
    access_token=None,
    *,
    limit=5,
    min_track_similarity=0.52,
    min_artist_similarity=0.40,
    min_album_similarity=0.0,
    min_combined_similarity=0.56,
    strict_version_match=False,
    allow_title_only_fallback=False,
):
    if access_token is None:
        print("Warning: Spotify access token not provided for search. Skipping Spotify search.")
        return None

    normalized_artist = _normalize(artist_name)
    if _is_unknown_artist(normalized_artist):
        normalized_artist = ""
    normalized_album = _normalize(album_name)

    headers = {"Authorization": f"Bearer {access_token}"}

    queries = []
    if normalized_artist:
        if normalized_album:
            queries.append(f"track:{track_name} artist:{normalized_artist} album:{normalized_album}")
        queries.append(f"track:{track_name} artist:{normalized_artist}")
    if normalized_album:
        queries.append(f"track:{track_name} album:{normalized_album}")
    if allow_title_only_fallback:
        queries.append(f"track:{track_name}")
    if not queries:
        return None

    best_candidate = None
    best_combined = -1.0

    for query in queries:
        url = f"https://api.spotify.com/v1/search?q={urllib.parse.quote(query)}&type=track&limit={max(1, min(limit, 10))}"
        response = request_with_retry(
            "GET",
            url,
            headers=headers,
            timeout=10,
            max_retries=2,
        )
        if response.status_code != 200:
            continue
        items = response.json().get("tracks", {}).get("items", [])
        for item in items:
            if strict_version_match and _has_version_mismatch(track_name, item.get("name", "")):
                continue

            combined, track_sim, artist_sim, album_sim = _candidate_score(
                item,
                track_name,
                normalized_artist,
                normalized_album,
            )
            if track_sim < min_track_similarity:
                continue
            if normalized_artist and artist_sim < min_artist_similarity:
                continue
            if normalized_album and album_sim < min_album_similarity:
                continue
            if combined < min_combined_similarity:
                continue
            if combined > best_combined:
                best_candidate = item
                best_combined = combined

        if best_candidate:
            break

    if best_candidate:
        return best_candidate
    return None

def get_track_preview_url(track_id, access_token):
    """
    Fetches the preview URL for a given Spotify track ID.
    """
    url = f"https://api.spotify.com/v1/tracks/{track_id}"
    headers = {"Authorization": f"Bearer {access_token}"}
    response = request_with_retry("GET", url, headers=headers, timeout=10, max_retries=2)
    if response.status_code == 200:
        track_data = response.json()
        return track_data.get('preview_url')
    return None

def get_user_profile(access_token):
    """
    Fetches the current user's profile information, including product type (premium/free).
    """
    url = "https://api.spotify.com/v1/me"
    headers = {"Authorization": f"Bearer {access_token}"}
    response = request_with_retry("GET", url, headers=headers, timeout=10, max_retries=2)
    if response.status_code == 200:
        return response.json()
    else:
        print(f"Error fetching user profile: {response.status_code} - {response.text}")
        return None

def create_spotify_playlist(user_id, playlist_name, access_token):
    """
    Creates a new Spotify playlist for the given user.
    """
    _ = user_id
    url = "https://api.spotify.com/v1/me/playlists"
    headers = {
        "Authorization": f"Bearer {access_token}",
        "Content-Type": "application/json"
    }
    data = {
        "name": playlist_name,
        "public": False, # You can change this to True if you want public playlists
        "collaborative": False,
        "description": "Playlist created by Music Recommender"
    }
    response = request_with_retry(
        "POST",
        url,
        headers=headers,
        json=data,
        timeout=10,
        max_retries=2,
        retry_on_connection_errors=False,
    )
    if response.status_code == 201:
        return response.json().get('id')
    else:
        print(f"Error creating playlist: {response.status_code} - {response.text}")
        return None

def add_tracks_to_playlist(playlist_id, track_uris, access_token):
    """
    Adds tracks to an existing Spotify playlist.
    """
    url = f"https://api.spotify.com/v1/playlists/{playlist_id}/items"
    headers = {
        "Authorization": f"Bearer {access_token}",
        "Content-Type": "application/json"
    }
    data = {
        "uris": track_uris
    }
    response = request_with_retry(
        "POST",
        url,
        headers=headers,
        json=data,
        timeout=10,
        max_retries=2,
        retry_on_connection_errors=False,
    )
    if response.status_code in {200, 201}:
        return True
    if response.status_code in {404, 405}:
        # Backward compatibility while endpoint migration is in progress.
        legacy_response = request_with_retry(
            "POST",
            f"https://api.spotify.com/v1/playlists/{playlist_id}/tracks",
            headers=headers,
            json=data,
            timeout=10,
            max_retries=2,
            retry_on_connection_errors=False,
        )
        if legacy_response.status_code in {200, 201}:
            return True
        print(f"Error adding tracks to playlist: {legacy_response.status_code} - {legacy_response.text}")
        return False
    else:
        print(f"Error adding tracks to playlist: {response.status_code} - {response.text}")
        return False
