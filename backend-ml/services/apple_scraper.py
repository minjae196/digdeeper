import json
import re
import time
import urllib.parse
from base64 import urlsafe_b64decode

import requests
from bs4 import BeautifulSoup

APPLE_WEB_BASE_URL = "https://music.apple.com"
APPLE_AMP_API_BASE_URL = "https://amp-api.music.apple.com"
APPLE_WEB_BUNDLE_TIMEOUT = 10
APPLE_PAGE_TIMEOUT = 12
APPLE_PAGINATION_TIMEOUT = 10
APPLE_PAGINATION_MAX_PAGES = 80
APPLE_TOKEN_REGEX = re.compile(r"eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}")

_apple_web_token_cache: dict[str, str | int] = {"token": "", "exp": 0}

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
        response = requests.get(url, headers=headers, timeout=APPLE_PAGE_TIMEOUT)
        response.raise_for_status()
    except Exception as e:
        print(f"[AppleScraper] Error fetching URL: {e}")
        return []

    html = response.content.decode("utf-8", errors="replace")
    soup = BeautifulSoup(html, "html.parser")
    
    # Strategy 1: Look for the 'serialized-server-data' JSON blob
    script_tag = soup.find("script", id="serialized-server-data")
    if script_tag:
        try:
            script_content = script_tag.string if isinstance(script_tag.string, str) else script_tag.get_text()
            data = json.loads(script_content)
            tracks, next_path = extract_tracks_and_next_from_json(data)
            if tracks and next_path:
                paged_tracks = fetch_paginated_tracks(soup, headers, next_path, referer_url=url)
                if paged_tracks:
                    tracks = merge_tracks_deduplicated(tracks, paged_tracks)
            if tracks:
                print(f"[AppleScraper] Successfully extracted {len(tracks)} tracks via JSON.")
                return tracks
        except Exception as e:
            print(f"[AppleScraper] JSON parsing failed: {e}")

    # Strategy 2: Fallback to Meta Tags (Titles only usually, extracting Artist from URL if possible)
    print(f"[AppleScraper] Falling back to Meta Tags...")
    return extract_tracks_from_meta(soup)

def extract_tracks_from_json(data):
    tracks, _ = extract_tracks_and_next_from_json(data)
    return tracks


def extract_tracks_and_next_from_json(data):
    """
    Parses the massive JSON blob from Apple Music to find the track list.
    """
    payload = _extract_payload(data)
    if not payload:
        return [], None

    sections = payload.get("sections")
    if not isinstance(sections, list):
        return [], None

    tracks = []
    for section in sections:
        if not isinstance(section, dict):
            continue
        items = section.get("items")
        if not isinstance(items, list) or not items:
            continue

        song_rows = [item for item in items if _is_song_item(item)]
        if not song_rows:
            continue

        for item in song_rows:
            parsed = _parse_song_item(item)
            if parsed:
                tracks.append(parsed)

    next_intent = payload.get("nextIntent")
    next_path = None
    if isinstance(next_intent, dict):
        raw_next = next_intent.get("url")
        if isinstance(raw_next, str) and raw_next.strip():
            next_path = raw_next.strip()

    return tracks, next_path


def _extract_payload(data: object) -> dict | None:
    # Legacy shape: [ { data: { sections: [...] } } ]
    if isinstance(data, list) and data:
        first = data[0]
        if isinstance(first, dict):
            payload = first.get("data")
            if isinstance(payload, dict):
                return payload
        return None

    # Current shape: { data: [ { data: { sections: [...] } } ], ... }
    if isinstance(data, dict):
        outer_data = data.get("data")
        if isinstance(outer_data, list) and outer_data:
            first = outer_data[0]
            if isinstance(first, dict):
                payload = first.get("data")
                if isinstance(payload, dict):
                    return payload
        if isinstance(outer_data, dict):
            return outer_data
    return None


def _is_song_item(item: object) -> bool:
    if not isinstance(item, dict):
        return False
    descriptor = item.get("contentDescriptor")
    if not isinstance(descriptor, dict):
        return False
    return descriptor.get("kind") == "song"


def _parse_song_item(item: dict) -> dict | None:
    title = item.get("title")
    if not isinstance(title, str) or not title.strip():
        return None

    artist = item.get("artistName")
    if not isinstance(artist, str) or not artist.strip():
        subtitle_links = item.get("subtitleLinks")
        if isinstance(subtitle_links, list) and subtitle_links:
            first = subtitle_links[0]
            if isinstance(first, dict):
                subtitle_title = first.get("title")
                if isinstance(subtitle_title, str) and subtitle_title.strip():
                    artist = subtitle_title
    if not isinstance(artist, str) or not artist.strip():
        artist = "Unknown Artist"

    album = "Unknown Album"
    tertiary_links = item.get("tertiaryLinks")
    if isinstance(tertiary_links, list) and tertiary_links:
        first = tertiary_links[0]
        if isinstance(first, dict):
            album_title = first.get("title")
            if isinstance(album_title, str) and album_title.strip():
                album = album_title

    cover = None
    artwork = item.get("artwork")
    if isinstance(artwork, dict):
        dictionary = artwork.get("dictionary")
        if isinstance(dictionary, dict):
            artwork_url = dictionary.get("url")
            if isinstance(artwork_url, str) and artwork_url.strip():
                cover = (
                    artwork_url
                    .replace("{w}", "1200")
                    .replace("{h}", "1200")
                    .replace("{f}", "jpg")
                )

    track_id = None
    descriptor = item.get("contentDescriptor")
    if isinstance(descriptor, dict):
        identifiers = descriptor.get("identifiers")
        if isinstance(identifiers, dict):
            store_adam_id = identifiers.get("storeAdamID")
            if isinstance(store_adam_id, str) and store_adam_id.strip():
                track_id = store_adam_id

    return {
        "id": track_id,
        "name": title.strip(),
        "artist": artist.strip(),
        "album": album.strip() if isinstance(album, str) else "Unknown Album",
        "album_cover_url": cover,
        "image": cover,
    }


def fetch_paginated_tracks(
    soup: BeautifulSoup,
    base_headers: dict[str, str],
    next_path: str,
    *,
    referer_url: str,
) -> list[dict]:
    token = fetch_apple_web_token(soup, base_headers)
    if not token:
        print("[AppleScraper] Could not acquire Apple web token; skipping pagination.")
        return []

    tracks: list[dict] = []
    cursor = next_path
    pages = 0
    while cursor and pages < APPLE_PAGINATION_MAX_PAGES:
        pages += 1
        page_url = build_amp_api_url(cursor)
        if not page_url:
            break

        headers = {
            "Accept": "application/json,text/plain,*/*",
            "Authorization": f"Bearer {token}",
            "Origin": APPLE_WEB_BASE_URL,
            "Referer": referer_url,
            "User-Agent": base_headers.get("User-Agent", "Mozilla/5.0"),
        }

        try:
            response = requests.get(page_url, headers=headers, timeout=APPLE_PAGINATION_TIMEOUT)
            if response.status_code != 200:
                print(f"[AppleScraper] Pagination request failed ({response.status_code}): {page_url}")
                break
            payload = response.json()
        except Exception as exc:
            print(f"[AppleScraper] Pagination request error: {exc}")
            break

        page_items = payload.get("data") if isinstance(payload, dict) else None
        if isinstance(page_items, list):
            parsed_items = [parsed for parsed in (_parse_amp_api_song(item) for item in page_items) if parsed]
            tracks.extend(parsed_items)

        raw_next = payload.get("next") if isinstance(payload, dict) else None
        cursor = raw_next.strip() if isinstance(raw_next, str) and raw_next.strip() else None

    if pages >= APPLE_PAGINATION_MAX_PAGES and cursor:
        print("[AppleScraper] Pagination reached safety page limit; stopping.")

    return tracks


def fetch_apple_web_token(soup: BeautifulSoup, headers: dict[str, str]) -> str | None:
    now = int(time.time())
    cached_token = _apple_web_token_cache.get("token")
    cached_exp = _apple_web_token_cache.get("exp")
    if isinstance(cached_token, str) and cached_token and isinstance(cached_exp, int) and cached_exp > now + 60:
        return cached_token

    asset_url = find_apple_web_bundle_url(soup)
    if not asset_url:
        return None

    try:
        response = requests.get(asset_url, headers=headers, timeout=APPLE_WEB_BUNDLE_TIMEOUT)
        response.raise_for_status()
    except Exception as exc:
        print(f"[AppleScraper] Failed to fetch Apple bundle for token: {exc}")
        return None

    token_match = APPLE_TOKEN_REGEX.search(response.text)
    if not token_match:
        print("[AppleScraper] Apple web token not found in bundle.")
        return None

    token = token_match.group(0)
    exp = decode_jwt_exp(token)
    _apple_web_token_cache["token"] = token
    _apple_web_token_cache["exp"] = exp if exp else now + 300
    return token


def find_apple_web_bundle_url(soup: BeautifulSoup) -> str | None:
    candidates = []
    for script in soup.find_all("script"):
        src = script.get("src")
        if not isinstance(src, str) or not src.strip():
            continue
        if "/assets/index~" in src and src.endswith(".js"):
            candidates.append(src.strip())
        elif "/assets/index-legacy~" in src and src.endswith(".js"):
            candidates.append(src.strip())
    if not candidates:
        return None
    return urllib.parse.urljoin(APPLE_WEB_BASE_URL, candidates[0])


def decode_jwt_exp(token: str) -> int:
    try:
        parts = token.split(".")
        if len(parts) < 2:
            return 0
        payload = parts[1]
        padded = payload + "=" * ((4 - len(payload) % 4) % 4)
        decoded = urlsafe_b64decode(padded.encode("ascii")).decode("utf-8")
        data = json.loads(decoded)
        exp = data.get("exp")
        return int(exp) if isinstance(exp, int) else 0
    except Exception:
        return 0


def build_amp_api_url(path_or_url: str) -> str | None:
    if not isinstance(path_or_url, str) or not path_or_url.strip():
        return None
    raw = path_or_url.strip()
    if raw.startswith("https://"):
        return raw
    if raw.startswith("/"):
        return urllib.parse.urljoin(APPLE_AMP_API_BASE_URL, raw)
    return urllib.parse.urljoin(APPLE_AMP_API_BASE_URL + "/", raw)


def _parse_amp_api_song(item: object) -> dict | None:
    if not isinstance(item, dict):
        return None
    attributes = item.get("attributes")
    if not isinstance(attributes, dict):
        return None

    title = attributes.get("name")
    if not isinstance(title, str) or not title.strip():
        return None

    artist = attributes.get("artistName")
    if not isinstance(artist, str) or not artist.strip():
        artist = "Unknown Artist"

    album = attributes.get("albumName")
    if not isinstance(album, str) or not album.strip():
        album = "Unknown Album"

    preview_url = None
    previews = attributes.get("previews")
    if isinstance(previews, list) and previews:
        first_preview = previews[0]
        if isinstance(first_preview, dict):
            preview = first_preview.get("url")
            if isinstance(preview, str) and preview.strip():
                preview_url = preview.strip()

    cover = None
    artwork = attributes.get("artwork")
    if isinstance(artwork, dict):
        artwork_url = artwork.get("url")
        if isinstance(artwork_url, str) and artwork_url.strip():
            cover = (
                artwork_url
                .replace("{w}", "1200")
                .replace("{h}", "1200")
                .replace("{f}", "jpg")
            )

    item_id = item.get("id")
    track_id = item_id.strip() if isinstance(item_id, str) and item_id.strip() else None

    return {
        "id": track_id,
        "name": title.strip(),
        "artist": artist.strip(),
        "album": album.strip(),
        "preview_url": preview_url,
        "album_cover_url": cover,
        "image": cover,
    }


def merge_tracks_deduplicated(primary_tracks: list[dict], extra_tracks: list[dict]) -> list[dict]:
    merged: list[dict] = []
    seen: set[str] = set()

    for track in [*primary_tracks, *extra_tracks]:
        if not isinstance(track, dict):
            continue
        track_id = track.get("id")
        if isinstance(track_id, str) and track_id.strip():
            dedupe_key = f"id::{track_id.strip()}"
        else:
            name = str(track.get("name") or "").strip().lower()
            artist = str(track.get("artist") or "").strip().lower()
            dedupe_key = f"name::{name}::artist::{artist}"
        if dedupe_key in seen:
            continue
        seen.add(dedupe_key)
        merged.append(track)

    return merged

def extract_tracks_from_meta(soup):
    """
    Fallback: Extract from <meta property="music:song" ...>
    URL format: https://music.apple.com/kr/song/<name>/<id>
    This only gives us the Song Name (from URL) and ID. Artist is hard.
    """
    tracks = []
    meta_tags = soup.find_all("meta", property="music:song")
    country = "us"
    og_url_tag = soup.find("meta", property="og:url")
    if og_url_tag and isinstance(og_url_tag.get("content"), str):
        parsed_og = urllib.parse.urlparse(og_url_tag.get("content"))
        path_parts = [part for part in parsed_og.path.split("/") if part]
        if path_parts:
            country = path_parts[0]

    song_ids = []
    for meta in meta_tags:
        url = meta.get("content", "")
        # url like https://music.apple.com/kr/song/alright/1440829463
        match = re.search(r'/song/([^/]+)/(\d+)', url)
        if match:
            raw_name = match.group(1)
            name = urllib.parse.unquote(raw_name).replace("-", " ").title()
            song_id = match.group(2)
            song_ids.append(song_id)
            
            tracks.append({
                "id": song_id,
                "name": name,
                "artist": "Unknown Artist", # Limitation of meta tag method
                "album": "Unknown Album"
            })
    if tracks:
        tracks = enrich_tracks_with_itunes_lookup(tracks, song_ids, country)
    return tracks


def enrich_tracks_with_itunes_lookup(tracks: list[dict], song_ids: list[str], country: str) -> list[dict]:
    if not tracks or not song_ids:
        return tracks

    result_map: dict[str, dict] = {}
    chunk_size = 200
    unique_ids = list(dict.fromkeys(song_ids))

    for index in range(0, len(unique_ids), chunk_size):
        chunk = unique_ids[index:index + chunk_size]
        lookup_url = (
            "https://itunes.apple.com/lookup"
            f"?id={','.join(chunk)}&entity=song&country={urllib.parse.quote(country)}"
        )
        try:
            response = requests.get(lookup_url, timeout=8)
            response.raise_for_status()
            payload = response.json()
        except Exception as exc:
            print(f"[AppleScraper] iTunes lookup failed: {exc}")
            continue

        items = payload.get("results", []) if isinstance(payload, dict) else []
        for item in items:
            if not isinstance(item, dict):
                continue
            track_id = str(item.get("trackId") or "").strip()
            if not track_id:
                continue
            result_map[track_id] = item

    merged_tracks = []
    for track in tracks:
        track_id = str(track.get("id") or "").strip()
        metadata = result_map.get(track_id)
        if not metadata:
            merged_tracks.append(track)
            continue

        cover = (
            metadata.get("artworkUrl100")
            or metadata.get("artworkUrl60")
            or metadata.get("artworkUrl30")
        )
        if isinstance(cover, str):
            cover = cover.replace("100x100bb.jpg", "1200x1200bb.jpg")

        merged_tracks.append({
            "id": track_id,
            "name": metadata.get("trackName") or track.get("name"),
            "artist": metadata.get("artistName") or track.get("artist"),
            "album": metadata.get("collectionName") or track.get("album"),
            "preview_url": metadata.get("previewUrl"),
            "album_cover_url": cover,
            "image": cover,
        })

    return merged_tracks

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
