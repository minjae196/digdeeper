import re
import urllib.parse
from difflib import SequenceMatcher

import requests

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


def _clean(value: str | None) -> str:
    if not value:
        return ""
    text = str(value).strip()
    text = re.sub(r"[\(\[].*?[\)\]]", "", text)
    text = re.sub(r"[^a-zA-Z0-9\s]", "", text)
    text = re.sub(r"\s+", " ", text)
    return text.strip().lower()


def _sim(a: str | None, b: str | None) -> float:
    left = _clean(a)
    right = _clean(b)
    if not left or not right:
        return 0.0
    return SequenceMatcher(None, left, right).ratio()


def _is_unknown_artist(value: str | None) -> bool:
    return _clean(value) in UNKNOWN_ARTIST_TOKENS


def _version_terms(value: str | None) -> set[str]:
    normalized = _clean(value)
    if not normalized:
        return set()
    found: set[str] = set()
    for term in VERSION_TERMS:
        if term in normalized:
            found.add(term)
    return found


def _has_version_mismatch(target_title: str | None, candidate_title: str | None) -> bool:
    target_terms = _version_terms(target_title)
    candidate_terms = _version_terms(candidate_title)
    if target_terms:
        return not target_terms.issubset(candidate_terms)
    return len(candidate_terms) > 0


def _build_queries(track_name: str, artist_name: str | None = None, album_name: str | None = None) -> list[str]:
    queries: list[str] = []

    with_artist_and_album = [f'track:"{track_name}"']
    if artist_name:
        with_artist_and_album.append(f'artist:"{artist_name}"')
    if album_name:
        with_artist_and_album.append(f'album:"{album_name}"')
    queries.append(" ".join(with_artist_and_album))

    if artist_name:
        queries.append(f'track:"{track_name}" artist:"{artist_name}"')
    queries.append(f'track:"{track_name}"')

    # Keep order, dedupe.
    return list(dict.fromkeys(queries))


def get_deezer_track_metadata(
    track_name: str,
    artist_name: str | None = None,
    album_name: str | None = None,
    *,
    require_preview: bool = True,
):
    """
    Returns best Deezer metadata candidate:
    {
      "preview_url": str | None,
      "artist": str | None,
      "album_cover_url": str | None
    }
    """
    if not track_name:
        return None

    try:
        best = None
        best_score = 0.0
        artist_is_known = not _is_unknown_artist(artist_name)

        for query in _build_queries(track_name, artist_name, album_name):
            url = f"https://api.deezer.com/search?q={urllib.parse.quote(query)}&limit=10"
            response = requests.get(url, timeout=6)
            response.raise_for_status()
            data = response.json()
            items = data.get("data", []) if isinstance(data, dict) else []
            if not isinstance(items, list) or not items:
                continue

            for item in items:
                if not isinstance(item, dict):
                    continue

                preview = item.get("preview")
                if require_preview and not preview:
                    continue

                item_title = item.get("title")
                if _has_version_mismatch(track_name, item_title):
                    continue
                item_artist = (item.get("artist") or {}).get("name") if isinstance(item.get("artist"), dict) else ""
                item_album = (item.get("album") or {}).get("title") if isinstance(item.get("album"), dict) else ""

                track_sim = _sim(track_name, item_title)
                artist_sim = _sim(artist_name, item_artist) if artist_name else 0.0
                album_sim = _sim(album_name, item_album) if album_name else 0.0

                score = 0.72 * track_sim
                if artist_is_known:
                    score += 0.22 * artist_sim
                if album_name:
                    score += 0.08 * album_sim

                if artist_is_known:
                    if track_sim < 0.72:
                        continue
                    if artist_sim < 0.68:
                        continue
                    if score < 0.76:
                        continue
                else:
                    # 아티스트 정보가 없으면 제목 단독 매칭을 매우 엄격하게 제한
                    if track_sim < 0.92:
                        continue
                    if score < 0.90:
                        continue

                if score > best_score:
                    best_score = score
                    album = item.get("album") if isinstance(item.get("album"), dict) else {}
                    cover = album.get("cover_xl") or album.get("cover_big") or album.get("cover_medium")
                    best = {
                        "preview_url": preview,
                        "artist": item_artist or None,
                        "album_cover_url": cover,
                    }

            if best:
                break

        return best
    except Exception as exc:
        print(f"[Deezer] track lookup failed: {exc}")
        return None


def get_deezer_preview(track_name: str, artist_name: str | None = None, album_name: str | None = None):
    return get_deezer_track_metadata(
        track_name,
        artist_name,
        album_name,
        require_preview=True,
    )
