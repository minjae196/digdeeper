import os

from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Literal
from lastfm_client import LastFMClient
from recommender import Recommender
from bandit.thompson_sampling import ThompsonSampling
from spotify_player import search_track_on_spotify
from config import (
    CORS_ALLOW_ORIGINS,
    CORS_ALLOW_ORIGIN_REGEX,
    SPOTIFY_CLIENT_ID,
    SPOTIFY_CLIENT_SECRET,
    SPOTIPY_REDIRECT_URI,
    SPOTIPY_SCOPE,
)
from spotify_auth import SpotifyAuthManager
from supabase_client import get_supabase_client
from services.dig_engine import DigEngine

MAX_TRACKS_PER_JOB = 100
ML_INTERNAL_API_KEY = os.getenv("ML_INTERNAL_API_KEY")


def require_internal_api_key(x_internal_api_key: str | None = Header(default=None)) -> None:
    if not ML_INTERNAL_API_KEY:
        return
    if x_internal_api_key != ML_INTERNAL_API_KEY:
        raise HTTPException(status_code=401, detail="Invalid internal API key")

# Initialize Auth Manager (needed for Spotify Search)
spotify_auth_manager = SpotifyAuthManager(
    client_id=SPOTIFY_CLIENT_ID,
    client_secret=SPOTIFY_CLIENT_SECRET,
    redirect_uri=SPOTIPY_REDIRECT_URI,
    scope=SPOTIPY_SCOPE
)

# Initialize Core Components
app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ALLOW_ORIGINS,
    allow_origin_regex=CORS_ALLOW_ORIGIN_REGEX,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

lastfm_client = LastFMClient()

# User-specific instances storage
user_instances = {}  # {username: {bandit: ..., recommender: ...}}

def get_user_instance(user: str):
    """Get or create user-specific bandit and recommender instances"""
    if user not in user_instances:
        print(f"[Multi-User] Creating new instance for user: {user}")
        bandit = ThompsonSampling(user=user)
        recommender = Recommender(lastfm_client, bandit)
        user_instances[user] = {"bandit": bandit, "recommender": recommender}
    return user_instances[user]

# --- Request Models ---
class RecommendRequest(BaseModel):
    track_name: str
    artist_name: str
    num_recommendations: int = 15
    spotify_access_token: str | None = None

class FeedbackRequest(BaseModel):
    track_id: str
    rating: float

class ResetRequest(BaseModel):
    pass

class XrayTrack(BaseModel):
    title: str
    artist: str
    isrc: str | None = None
    spotify_id: str | None = None
    preview_url: str | None = None
    cover_url: str | None = None
    popularity: int | None = None
    tags: list[dict] | None = None
    credits: list[dict] | None = None

class XrayRequest(BaseModel):
    tracks: list[XrayTrack]

# Health check endpoint for Railway
@app.get("/health")
def health_check():
    return {"status": "healthy", "service": "Music Digging ML"}

# --- Routes ---
@app.post("/recommendations")
def get_recommendations(request: RecommendRequest):
    print(f"[ML-Server] Recommending based on: {request.track_name} - {request.artist_name}")
    
    try:
        instances = get_user_instance("default")
        user_recommender = instances["recommender"]
        # 1. Get raw candidates from Last.fm
        lastfm_tracks = user_recommender.recommend_bulk(
            mode="track",
            track_name=request.track_name,
            artist_name=request.artist_name,
            limit=request.num_recommendations
        )
        
        # 2. Enrich with Spotify Data
        # User token is optional here; if missing, use app-scoped client credentials only.
        token = request.spotify_access_token
        if not token:
            token = spotify_auth_manager.get_client_credentials_token()

        results = []
        for track in lastfm_tracks:
            # Map Last.fm track to Spotify 
            s_info = search_track_on_spotify(track['name'], track['artist']['name'], access_token=token)
            if s_info:
                 preview_url = s_info.get("preview_url")
                 deezer_match = None
                 if not preview_url:
                     preview_url, deezer_match = _resolve_preview_with_fallback(
                         s_info["name"],
                         s_info["artists"][0]["name"],
                         (s_info.get("album") or {}).get("name"),
                     )
                 album_cover_url = s_info['album']['images'][0]['url'] if s_info['album']['images'] else None
                 if not album_cover_url and deezer_match:
                     album_cover_url = deezer_match.get("album_cover_url")
                 results.append({
                     "id": s_info['id'],
                     "name": s_info['name'],
                     "artist": s_info['artists'][0]['name'],
                     "preview_url": preview_url,
                     "album_cover_url": album_cover_url,
                     "popularity": s_info.get("popularity"),
                     "score": track.get('score', 0.0)
                 })
        
        return {"recommendations": results}

    except Exception as e:
        print(f"Error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/feedback")
def give_feedback(request: FeedbackRequest):
    # Normalize rating 0-5 -> 0.0-1.0
    reward = request.rating / 5.0
    instances = get_user_instance("default")
    user_recommender = instances["recommender"]
    user_recommender.give_feedback(request.track_id, reward)
    return {"message": "Feedback received", "updated_score": instances["bandit"].get_score(request.track_id)}

@app.post("/reset")
def reset_bandit():
    instances = get_user_instance("default")
    state_file = getattr(instances.get("bandit"), "state_file", "bandit_state.json")

    if os.path.exists(state_file):
        try:
            os.remove(state_file)
        except Exception as e:
            print(f"Error removing state file: {e}")

    # Cleanup legacy filename if it exists.
    if state_file != "bandit_state.json" and os.path.exists("bandit_state.json"):
        try:
            os.remove("bandit_state.json")
        except Exception as e:
            print(f"Error removing legacy state file: {e}")

    instances["bandit"] = ThompsonSampling(user="default")
    instances["recommender"] = Recommender(lastfm_client, instances["bandit"])
    return {"message": "Bandit model reset"}

@app.post("/analysis/playlist-xray")
async def analyze_playlist_xray(request: XrayRequest, _: None = Depends(require_internal_api_key)):
    payload = [track.model_dump() for track in request.tracks]
    supabase = get_supabase_client()
    if supabase is None:
        raise HTTPException(status_code=500, detail="SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY/ANON_KEY are required")

    job_ids = []
    total_count = len(payload)
    for idx in range(0, total_count, MAX_TRACKS_PER_JOB):
        chunk = payload[idx:idx + MAX_TRACKS_PER_JOB]
        job_payload = {
            "status": "queued",
            "payload": chunk,
            "total_count": len(chunk),
            "processed_count": 0,
        }
        response = supabase.table("analysis_jobs").insert(job_payload).execute()
        if not response.data:
            raise HTTPException(status_code=500, detail="Failed to create analysis job")

        job_id = response.data[0].get("id")
        if not job_id:
            raise HTTPException(status_code=500, detail="Failed to create analysis job")
        job_ids.append(job_id)

    response_payload = {"status": "queued", "job_ids": job_ids, "count": total_count}
    if len(job_ids) == 1:
        response_payload["job_id"] = job_ids[0]
    return response_payload


@app.get("/analysis/playlist-xray/{job_id}")
def get_playlist_xray_status(job_id: str, _: None = Depends(require_internal_api_key)):
    supabase = get_supabase_client()
    if supabase is None:
        raise HTTPException(status_code=500, detail="SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY/ANON_KEY are required")

    response = supabase.table("analysis_jobs").select("*").eq("id", job_id).execute()
    if not response.data:
        raise HTTPException(status_code=404, detail="Job not found")

    return response.data[0]


@app.get("/analysis/health")
def analysis_health(_: None = Depends(require_internal_api_key)):
    supabase = get_supabase_client()
    if supabase is None:
        raise HTTPException(status_code=500, detail="SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY/ANON_KEY are required")
    try:
        supabase.table("analysis_jobs").select("id").limit(1).execute()
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Supabase error: {exc}")
    return {"status": "ok", "supabase": True}


def _normalize_artist_name(artist):
    if isinstance(artist, dict):
        return artist.get("name", "")
    return artist


def _fetch_audio_features(supabase, title: str, artist: str):
    if not title or not artist:
        return None
    song_response = (
        supabase.table("songs")
        .select("id")
        .eq("title", title)
        .eq("artist", artist)
        .limit(1)
        .execute()
    )
    if not song_response.data:
        return None
    song_id = song_response.data[0].get("id")
    if not song_id:
        return None
    feature_response = (
        supabase.table("audio_features")
        .select("bpm,key_tonal,key_scale,energy,valence,analysis_status")
        .eq("song_id", song_id)
        .limit(1)
        .execute()
    )
    if not feature_response.data:
        return None
    return feature_response.data[0]


def _chunk(items: list, size: int):
    for idx in range(0, len(items), size):
        yield items[idx:idx + size]


def _attach_audio_features(tracks: list, supabase) -> None:
    """Attach audio features from Supabase to tracks. Fails silently on connection errors."""
    if supabase is None:
        return
    
    try:
        pairs = []
        for track in tracks:
            if not isinstance(track, dict):
                continue
            title = track.get("name") or track.get("title")
            artist = _normalize_artist_name(track.get("artist"))
            if not title or not artist:
                continue
            pairs.append((title, artist))

        unique_pairs = set(pairs)
        if not unique_pairs:
            return

        titles = list({title for title, _ in unique_pairs})
        artists = list({artist for _, artist in unique_pairs})

        songs = []
        for title_chunk in _chunk(titles, 100):
            for artist_chunk in _chunk(artists, 100):
                response = (
                    supabase.table("songs")
                    .select("id,title,artist")
                    .in_("title", title_chunk)
                    .in_("artist", artist_chunk)
                    .execute()
                )
                if response.data:
                    songs.extend(response.data)

        song_map = {}
        for song in songs:
            key = (song.get("title"), song.get("artist"))
            if key in unique_pairs and song.get("id"):
                song_map[key] = song.get("id")

        song_ids = list(song_map.values())
        if not song_ids:
            return

        feature_map = {}
        for id_chunk in _chunk(song_ids, 200):
            response = (
                supabase.table("audio_features")
                .select("song_id,bpm,key_tonal,key_scale,energy,valence,analysis_status")
                .in_("song_id", id_chunk)
                .execute()
            )
            if response.data:
                for feature in response.data:
                    feature_map[feature.get("song_id")] = feature

        for track in tracks:
            if not isinstance(track, dict):
                continue
            title = track.get("name") or track.get("title")
            artist = _normalize_artist_name(track.get("artist"))
            if not title or not artist:
                continue
            song_id = song_map.get((title, artist))
            if song_id and song_id in feature_map:
                track["audio_features"] = feature_map[song_id]
    except Exception as e:
        print(f"[Warning] Failed to attach audio features from Supabase: {e}")
        # Continue without audio features - not critical for recommendations

from services.apple_scraper import scrape_apple_music_playlist
from services.youtube_importer import import_youtube_playlist
from services.spotify_importer import import_spotify_playlist
from services.itunes_service import get_itunes_preview
from services.deezer_service import get_deezer_track_metadata
from services.url_safety import validate_import_url

class ImportRequest(BaseModel):
    url: str
    max_tracks: int | None = None
    enrich_metadata: bool = False
    enrich_limit: int | None = None

class SpotifyExportRequest(BaseModel):
    token: str
    track_ids: list[str]


class ResolveTrackRequest(BaseModel):
    name: str
    artist: str | None = None
    album: str | None = None


def _is_unknown_artist(artist: str | None) -> bool:
    if not artist:
        return True
    normalized = artist.strip().lower()
    return normalized in {"unknown artist", "unknown", "n/a", "none"}


def _extract_track_artist(track: dict) -> str:
    artist = track.get("artist")
    if isinstance(artist, dict):
        name = artist.get("name")
        if isinstance(name, str) and name.strip():
            return name.strip()
    elif isinstance(artist, str) and artist.strip():
        return artist.strip()

    artists = track.get("artists")
    if isinstance(artists, list) and artists:
        first = artists[0]
        if isinstance(first, dict):
            name = first.get("name")
            if isinstance(name, str) and name.strip():
                return name.strip()
        elif isinstance(first, str) and first.strip():
            return first.strip()

    artist_name = track.get("artistName")
    if isinstance(artist_name, str) and artist_name.strip():
        return artist_name.strip()

    return "Unknown Artist"


def _extract_track_cover(track: dict) -> str | None:
    for key in ("album_cover_url", "image", "cover_url"):
        value = track.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip()

    album = track.get("album")
    if isinstance(album, dict):
        images = album.get("images")
        if isinstance(images, list) and images:
            first_image = images[0]
            if isinstance(first_image, dict):
                image_url = first_image.get("url")
                if isinstance(image_url, str) and image_url.strip():
                    return image_url.strip()
        for key in ("image", "artworkUrl100", "artworkUrl60"):
            value = album.get(key)
            if isinstance(value, str) and value.strip():
                return value.strip()

    thumbnails = track.get("thumbnails")
    if isinstance(thumbnails, list):
        for item in reversed(thumbnails):
            if isinstance(item, dict):
                url = item.get("url")
                if isinstance(url, str) and url.strip():
                    return url.strip()

    lastfm_images = track.get("image")
    if isinstance(lastfm_images, list):
        for item in reversed(lastfm_images):
            if isinstance(item, dict):
                url = item.get("#text") or item.get("url")
                if isinstance(url, str) and url.strip():
                    return url.strip()

    return None


def _normalize_import_track(track: dict) -> dict:
    title = track.get("name") or track.get("title") or "Unknown Title"
    album = track.get("album")
    if isinstance(album, dict):
        album = album.get("name")
    if not isinstance(album, str) or not album.strip():
        album = "Unknown Album"

    cover = _extract_track_cover(track)

    normalized = {
        "id": track.get("id") or track.get("spotify_id"),
        "name": str(title),
        "artist": _extract_track_artist(track),
        "album": album,
        "preview_url": track.get("preview_url"),
        "album_cover_url": cover,
        "image": cover,
        "popularity": track.get("popularity"),
    }

    if normalized["album_cover_url"] is None and isinstance(track.get("album_cover_url"), str):
        normalized["album_cover_url"] = track.get("album_cover_url")
    if normalized["image"] is None and isinstance(track.get("image"), str):
        normalized["image"] = track.get("image")

    return normalized


def _merge_spotify_track(track: dict, spotify_track: dict, preserve_source_identity: bool = False) -> dict:
    album = spotify_track.get("album") or {}
    images = album.get("images") or []
    cover = images[0].get("url") if images and isinstance(images[0], dict) else None
    artists = spotify_track.get("artists") or []
    spotify_artist = artists[0].get("name") if artists and isinstance(artists[0], dict) else None

    merged = track.copy()
    merged["id"] = spotify_track.get("id") or merged.get("id")

    if preserve_source_identity:
        if not merged.get("name"):
            merged["name"] = spotify_track.get("name") or merged.get("name")
        if _is_unknown_artist(merged.get("artist")) and spotify_artist:
            merged["artist"] = spotify_artist
        if not merged.get("album") or merged.get("album") == "Unknown Album":
            merged["album"] = album.get("name") or merged.get("album")
    else:
        merged["name"] = spotify_track.get("name") or merged.get("name")
        merged["artist"] = spotify_artist or merged.get("artist") or "Unknown Artist"
        merged["album"] = album.get("name") or merged.get("album")

    merged["preview_url"] = spotify_track.get("preview_url") or merged.get("preview_url")
    merged["popularity"] = spotify_track.get("popularity")
    if cover:
        merged["album_cover_url"] = cover
        merged["image"] = cover
    return merged


def _normalize_import_tracks(
    tracks: list[dict],
    *,
    enrich_metadata: bool = False,
    enrich_limit: int = 0,
) -> list[dict]:
    remaining_enrich = max(0, enrich_limit)
    token = (
        spotify_auth_manager.get_client_credentials_token()
        if enrich_metadata and remaining_enrich > 0
        else None
    )
    normalized_tracks: list[dict] = []

    for track in tracks:
        if not isinstance(track, dict):
            continue
        normalized = _normalize_import_track(track)

        # Import list에서는 artist/cover가 없는 항목만 선별적으로 보강한다.
        artist_for_search = normalized.get("artist")
        has_known_artist = not _is_unknown_artist(artist_for_search)
        needs_metadata = (not normalized.get("album_cover_url")) or (not normalized.get("preview_url"))
        if (
            needs_metadata
            and token
            and remaining_enrich > 0
            and normalized.get("name")
            and has_known_artist
        ):
            spotify_track = search_track_on_spotify(
                normalized["name"],
                artist_for_search,
                normalized.get("album"),
                access_token=token,
                min_track_similarity=0.78,
                min_artist_similarity=0.72,
                min_album_similarity=0.35,
                min_combined_similarity=0.80,
                strict_version_match=True,
            )
            if spotify_track:
                normalized = _merge_spotify_track(normalized, spotify_track, preserve_source_identity=True)
            remaining_enrich -= 1

        if not normalized.get("image") and normalized.get("album_cover_url"):
            normalized["image"] = normalized["album_cover_url"]
        if not normalized.get("album_cover_url") and normalized.get("image"):
            normalized["album_cover_url"] = normalized["image"]

        normalized_tracks.append(normalized)

    return normalized_tracks


def _resolve_track_metadata(track_name: str, artist_name: str | None, album_name: str | None = None) -> dict:
    token = spotify_auth_manager.get_client_credentials_token()
    resolved = {
        "id": None,
        "name": track_name,
        "artist": artist_name or "Unknown Artist",
        "album": album_name or "Unknown Album",
        "preview_url": None,
        "album_cover_url": None,
        "image": None,
        "popularity": None,
    }

    artist_for_search = None if _is_unknown_artist(artist_name) else artist_name
    spotify_track = None
    if token and track_name and artist_for_search:
        spotify_track = search_track_on_spotify(
            track_name,
            artist_for_search,
            album_name,
            access_token=token,
            min_track_similarity=0.78,
            min_artist_similarity=0.72,
            min_album_similarity=0.35,
            min_combined_similarity=0.80,
            strict_version_match=True,
        )

    if spotify_track:
        resolved = _merge_spotify_track(resolved, spotify_track, preserve_source_identity=True)

    if not resolved.get("preview_url"):
        preview_artist = resolved.get("artist")
        if _is_unknown_artist(preview_artist):
            preview_artist = artist_for_search or ""
        preview, deezer_match = _resolve_preview_with_fallback(
            resolved.get("name"),
            preview_artist or "",
            resolved.get("album"),
        )
        if preview:
            resolved["preview_url"] = preview
        if deezer_match:
            if _is_unknown_artist(resolved.get("artist")) and deezer_match.get("artist"):
                resolved["artist"] = deezer_match.get("artist")
            if not resolved.get("album_cover_url") and deezer_match.get("album_cover_url"):
                resolved["album_cover_url"] = deezer_match.get("album_cover_url")

    if not resolved.get("image") and resolved.get("album_cover_url"):
        resolved["image"] = resolved["album_cover_url"]
    if not resolved.get("album_cover_url") and resolved.get("image"):
        resolved["album_cover_url"] = resolved["image"]

    return resolved


def _resolve_preview_with_fallback(track_name: str, artist_name: str | None, album_name: str | None = None):
    normalized_artist = artist_name
    if _is_unknown_artist(normalized_artist):
        normalized_artist = None

    preview = None
    if normalized_artist:
        preview = get_itunes_preview(track_name, normalized_artist)
    deezer_match = get_deezer_track_metadata(
        track_name,
        normalized_artist,
        album_name,
        require_preview=False,
    )
    if preview:
        return preview, deezer_match
    if deezer_match:
        return deezer_match.get("preview_url"), deezer_match
    return None, None


def _dig_attach_audio_features(tracks: list[dict]) -> None:
    supabase = get_supabase_client()
    if supabase is None:
        return
    _attach_audio_features(tracks, supabase)


dig_engine = DigEngine(
    lastfm_client=lastfm_client,
    spotify_auth_manager=spotify_auth_manager,
    spotify_search_fn=search_track_on_spotify,
    state_file="dig_state.json",
    attach_audio_features_fn=_dig_attach_audio_features,
)

@app.post("/import/apple-music-url")
def import_apple_music_playlist(request: ImportRequest, _: None = Depends(require_internal_api_key)):
    print(f"[ML-Server] Importing Apple Music Playlist: {request.url}")
    try:
        safe_url = validate_import_url(request.url, platform="apple")
        max_tracks = request.max_tracks if isinstance(request.max_tracks, int) and request.max_tracks > 0 else None
        enrich_limit = request.enrich_limit if isinstance(request.enrich_limit, int) and request.enrich_limit > 0 else 80
        tracks = scrape_apple_music_playlist(safe_url)
        if isinstance(max_tracks, int):
            tracks = tracks[:max_tracks]
        tracks = _normalize_import_tracks(
            tracks,
            enrich_metadata=request.enrich_metadata,
            enrich_limit=enrich_limit,
        )
        return {"count": len(tracks), "requested_max_tracks": max_tracks, "tracks": tracks}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        print(f"Error importing playlist: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/import/youtube-music-url")
def import_youtube_playlist_endpoint(request: ImportRequest, _: None = Depends(require_internal_api_key)):
    print(f"[ML-Server] Importing YouTube Music Playlist: {request.url}")
    try:
        safe_url = validate_import_url(request.url, platform="youtube")
        max_tracks = request.max_tracks if isinstance(request.max_tracks, int) and request.max_tracks > 0 else None
        enrich_limit = request.enrich_limit if isinstance(request.enrich_limit, int) and request.enrich_limit > 0 else 80
        tracks = import_youtube_playlist(safe_url, max_tracks=max_tracks)
        tracks = _normalize_import_tracks(
            tracks,
            enrich_metadata=request.enrich_metadata,
            enrich_limit=enrich_limit,
        )
        return {"count": len(tracks), "requested_max_tracks": max_tracks, "tracks": tracks}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        print(f"Error importing playlist: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/import/spotify-url")
def import_spotify_playlist_endpoint(request: ImportRequest, _: None = Depends(require_internal_api_key)):
    print(f"[ML-Server] Importing Spotify Playlist: {request.url}")
    try:
        safe_url = validate_import_url(request.url, platform="spotify")
        max_tracks = request.max_tracks if isinstance(request.max_tracks, int) and request.max_tracks > 0 else None
        tracks = import_spotify_playlist(safe_url, max_tracks=max_tracks)
        tracks = _normalize_import_tracks(tracks, enrich_metadata=False, enrich_limit=0)
        return {"count": len(tracks), "requested_max_tracks": max_tracks, "tracks": tracks}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        print(f"Error importing playlist: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/import/resolve-track")
def resolve_import_track_endpoint(request: ResolveTrackRequest, _: None = Depends(require_internal_api_key)):
    if not request.name or not request.name.strip():
        raise HTTPException(status_code=400, detail="Track name is required")

    try:
        track = _resolve_track_metadata(
            request.name.strip(),
            request.artist.strip() if request.artist else None,
            request.album.strip() if request.album else None,
        )
        return {"track": track}
    except Exception as e:
        print(f"Error resolving imported track metadata: {e}")
        raise HTTPException(status_code=500, detail=str(e))

# --- Digging Modes Endpoints ---

@app.get("/dig/artist/search")
async def search_artist(q: str):
    return lastfm_client.search_artist(q)

from youtubesearchpython import VideosSearch

@app.get("/dig/youtube_video")
def get_youtube_video(query: str):
    try:
        print(f"[YouTube] Searching for: '{query}'")
        
        # Standard YouTube Search is usually smart enough with the raw query
        # But we can try "Query + Official" if we want to be very sure, 
        # however, the test showed raw query worked perfectly for "NewJeans Hype Boy".
        
        videosSearch = VideosSearch(query, limit=1)
        results = videosSearch.result()

        items = results.get("result") if isinstance(results, dict) else None
        if isinstance(items, list) and items:
            top_video = items[0]
            if isinstance(top_video, dict):
                title = top_video.get("title")
                video_id = top_video.get("id")
                if title and video_id:
                    print(f"[YouTube] Found: {title} ({video_id})")
                    return {"videoId": video_id}

        return {"videoId": None}
    except Exception as e:
        print(f"YouTube Search Error: {e}")
        return {"videoId": None}



# --- Helper for Enrichment ---
def enrich_tracks_with_spotify(tracks: list, token: str | None):
    results = []
    print(f"[Digging] Enriching {len(tracks)} tracks with Spotify metadata...")
    for t in tracks:
        # Check if already has preview (some Last.fm data might? unexpected but safe)
        if "preview_url" in t and t["preview_url"]:
            results.append(t)
            continue
            
        artist_name = t.get("artist")
        if isinstance(artist_name, dict):
            artist_name = artist_name.get("name", "")
            
        track_name = t.get("name")
        
        # Search Spotify
        s_info = search_track_on_spotify(track_name, artist_name, access_token=token)
        
        if s_info:
            preview_url = s_info.get('preview_url')
            album_image = s_info['album']['images'][0]['url'] if s_info['album']['images'] else t.get("image", "")
            if not preview_url:
                 preview_url, deezer_match = _resolve_preview_with_fallback(
                     s_info['name'],
                     s_info['artists'][0]['name'],
                     (s_info.get("album") or {}).get("name"),
                 )
                 if not album_image and deezer_match:
                     album_image = deezer_match.get("album_cover_url") or album_image

            results.append({
                "name": s_info['name'],
                "artist": s_info['artists'][0]['name'],
                "image": album_image,
                "album_cover_url": album_image,  # Provide both field names for compatibility
                "preview_url": preview_url,
                "id": s_info['id'],
                "popularity": s_info.get("popularity"),
                "type": t.get("type", "recommendation")
            })
        else:
            # Fallback: keep original but no audio -> Try iTunes for audio!
            t_copy = t.copy()
            artist_name_str = t_copy.get("artist")
            if isinstance(artist_name_str, dict):
                 artist_name_str = artist_name_str.get("name", "")
            
            preview_url, deezer_match = _resolve_preview_with_fallback(
                t_copy.get("name"),
                artist_name_str,
                t_copy.get("album"),
            )
            if preview_url:
                t_copy["preview_url"] = preview_url
            if deezer_match and deezer_match.get("album_cover_url") and not t_copy.get("image"):
                t_copy["image"] = deezer_match.get("album_cover_url")

            if isinstance(t_copy.get("artist"), dict):
                 t_copy["artist"] = t_copy["artist"]["name"]
            
            # Ensure both image field names are present
            existing_image = t_copy.get("image", "")
            t_copy["image"] = existing_image
            t_copy["album_cover_url"] = existing_image
            t_copy["popularity"] = t_copy.get("popularity")
            results.append(t_copy)
    return results

class DigRequest(BaseModel):
    query: str
    artist: str | None = None
    exclude_tracks: list[str] = []
    limit: int | None = None


class DigSeedRequest(BaseModel):
    type: Literal["artist", "track", "genre"]
    value: str
    artist: str | None = None


class DigSessionCreateRequest(BaseModel):
    user_id: str = "default"
    mode: Literal["safe", "balanced", "deep"] = "balanced"
    seed: DigSeedRequest
    limit: int = 12
    preferred_tags: list[str] = []
    audio_preferences: dict | None = None


class DigSessionNextRequest(BaseModel):
    limit: int = 12


class DigFeedbackV1Request(BaseModel):
    session_id: str
    action: Literal["play", "skip", "like", "save", "block_track", "block_artist", "deep_dig"]
    track_id: str | None = None
    track_name: str | None = None
    artist_name: str | None = None


class DigBranchRequest(BaseModel):
    session_id: str
    source_track_id: str | None = None
    source_track_name: str | None = None
    source_artist: str | None = None
    branch_type: Literal["similar_tracks", "artist_network", "genre_neighbors", "credit_chain"] = "similar_tracks"
    query: str | None = None
    limit: int = 12


class DigTrailResumeRequest(BaseModel):
    user_id: str = "default"
    mode: Literal["safe", "balanced", "deep"] | None = None
    limit: int = 12


@app.post("/v1/dig/sessions")
def create_dig_session(request: DigSessionCreateRequest):
    try:
        return dig_engine.create_session(
            user_id=request.user_id,
            mode=request.mode,
            seed=request.seed.model_dump(),
            limit=request.limit,
            preferred_tags=request.preferred_tags,
            audio_preferences=request.audio_preferences or {},
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/v1/dig/sessions/{session_id}/next")
def dig_session_next(session_id: str, request: DigSessionNextRequest):
    try:
        tracks = dig_engine.get_next_recommendations(session_id, limit=request.limit)
        return {"session_id": session_id, "tracks": tracks}
    except KeyError:
        raise HTTPException(status_code=404, detail="Session not found")


@app.post("/v1/dig/feedback")
def dig_feedback(request: DigFeedbackV1Request):
    try:
        result = dig_engine.register_feedback(
            session_id=request.session_id,
            action=request.action,
            track_id=request.track_id,
            track_name=request.track_name,
            artist_name=request.artist_name,
        )
        return result
    except KeyError:
        raise HTTPException(status_code=404, detail="Session not found")


@app.post("/v1/dig/branch")
def dig_branch(request: DigBranchRequest):
    try:
        return dig_engine.create_branch(
            session_id=request.session_id,
            branch_type=request.branch_type,
            source_track_id=request.source_track_id,
            source_track_name=request.source_track_name,
            source_artist=request.source_artist,
            query=request.query,
            limit=request.limit,
        )
    except KeyError:
        raise HTTPException(status_code=404, detail="Session not found")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.get("/v1/dig/trails/{trail_id}")
def get_dig_trail(trail_id: str):
    trail = dig_engine.get_trail(trail_id)
    if trail is None:
        raise HTTPException(status_code=404, detail="Trail not found")
    return trail


@app.post("/v1/dig/trails/{trail_id}/resume")
def resume_dig_trail(trail_id: str, request: DigTrailResumeRequest):
    try:
        return dig_engine.resume_trail(
            trail_id=trail_id,
            user_id=request.user_id,
            mode=request.mode,
            limit=request.limit,
        )
    except KeyError:
        raise HTTPException(status_code=404, detail="Trail not found")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

@app.post("/dig/artist/recommend")
async def dig_artist(request: DigRequest, user: str = "default"):
    print(f"[ML-Server] [User: {user}] Digging artist: {request.query}")
    try:
        # Get user-specific recommender instance
        instances = get_user_instance(user)
        user_recommender = instances["recommender"]
        
        artist = request.query
        exclude = set(t.lower() for t in request.exclude_tracks)

        # Delegate to Recommender for Bandit + Random Sampling
        token = spotify_auth_manager.get_client_credentials_token()
        
        limit = request.limit or 15
        # Use the new centralized logic
        final_recs = user_recommender.recommend_artist_focus(artist, limit=limit, exclude_ids=list(exclude))
        
        # Enrichment (handle case where Spotify is unavailable)
        if token:
            enriched_tracks = enrich_tracks_with_spotify(final_recs, token)
        else:
            print("⚠️ Spotify unavailable, using iTunes only for enrichment")
            enriched_tracks = enrich_tracks_with_spotify(final_recs, None)
        
        return {
            "similar_artists": [], 
            "tracks": enriched_tracks
        }
    except Exception as e:
        print(f"Error in dig/artist/recommend: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/dig/track/search")
async def search_track(
    q: str,
    artist: str | None = None,
    limit: int = 5,
    energy_min: float | None = None,
    energy_max: float | None = None,
    valence_min: float | None = None,
    valence_max: float | None = None,
):
    results = lastfm_client.search_track(q, artist=artist, limit=limit)
    supabase = get_supabase_client()
    if supabase is not None and (energy_min is not None or energy_max is not None or valence_min is not None or valence_max is not None):
        _attach_audio_features(results, supabase)
        filtered = []
        for track in results:
            audio = track.get("audio_features") if isinstance(track, dict) else None
            if not isinstance(audio, dict):
                continue
            energy = audio.get("energy")
            valence = audio.get("valence")
            if energy_min is not None and (energy is None or energy < energy_min):
                continue
            if energy_max is not None and (energy is None or energy > energy_max):
                continue
            if valence_min is not None and (valence is None or valence < valence_min):
                continue
            if valence_max is not None and (valence is None or valence > valence_max):
                continue
            filtered.append(track)
        return filtered
    return results

@app.post("/dig/track/recommend")
async def dig_track(request: DigRequest, user: str = "default"):
    print(f"[ML-Server] [User: {user}] Digging track: {request.query} by {request.artist}")
    try:
        # Get user-specific recommender instance
        instances = get_user_instance(user)
        user_recommender = instances["recommender"]
        
        track = request.query
        artist = request.artist
        exclude = set(t.lower() for t in request.exclude_tracks)

        # Delegate to Recommender
        token = spotify_auth_manager.get_client_credentials_token()
        
        limit = request.limit or 15
        recs = user_recommender.recommend_track_focus(track, artist, limit=limit, exclude_ids=list(exclude))
        
        # Handle case where Spotify is unavailable
        if token:
            return enrich_tracks_with_spotify(recs, token)
        else:
            print("⚠️ Spotify unavailable, using iTunes only for enrichment")
            return enrich_tracks_with_spotify(recs, None)
    except Exception as e:
        print(f"Error in dig/track/recommend: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/dig/genre/map")
def get_genre_map(genre: str, user: str = "default", limit: int = 18):
    print(f"[ML-Server] [User: {user}] Fetching genre map for: {genre}")
    tags = lastfm_client.get_similar_tags(genre, limit=limit)
    return {"center": genre, "related": tags}

@app.post("/dig/genre/tracks")
def get_genre_tracks(request: DigRequest, user: str = "default"):
    print(f"[ML-Server] [User: {user}] Getting top tracks for genre: {request.query}")
    try:
        # Get user-specific recommender
        instances = get_user_instance(user)
        user_recommender = instances["recommender"]
        
        genre = request.query
        exclude = set(t.lower() for t in request.exclude_tracks)
        
        token = spotify_auth_manager.get_client_credentials_token()
        
        limit = request.limit or 15
        # Use recommender's genre-focus method
        tracks = user_recommender.recommend_genre_focus(genre, limit=limit, exclude_ids=list(exclude))
        
        return enrich_tracks_with_spotify(tracks, token)
    except Exception as e:
        print(f"Error in dig/genre/tracks: {e}")
        raise HTTPException(status_code=500, detail=str(e))

from services.spotify_exporter import create_spotify_playlist

@app.get("/login/spotify")
def login_spotify():
    raise HTTPException(
        status_code=410,
        detail="Deprecated endpoint. Use frontend /api/spotify/authorize.",
    )

@app.get("/callback")
def spotify_callback(code: str | None = None):
    _ = code
    raise HTTPException(
        status_code=410,
        detail="Deprecated endpoint. Use frontend /api/spotify/callback.",
    )

class ExportRequest(BaseModel):
    token: str
    track_ids: list

@app.post("/export/spotify")
def export_to_spotify(request: ExportRequest, _: None = Depends(require_internal_api_key)):
    # Convert IDs to URIs usually? spotipy add_items accepts IDs directly if prefix missing, 
    # but strictly it wants URIs "spotify:track:ID".
    # Assuming track_ids are pure IDs.
    track_uris = [f"spotify:track:{tid}" for tid in request.track_ids]
    return create_spotify_playlist(request.token, track_uris)

from services.profile_analyzer import ProfileAnalyzer
profile_analyzer = ProfileAnalyzer()

class AnalyzeRequest(BaseModel):
    tracks: list
    exclude_ids: list[str] = []

@app.post("/analyze-and-recommend")
def analyze_and_recommend(request: AnalyzeRequest, user: str = "default", _: None = Depends(require_internal_api_key)):
    print(f"[ML-Server] [User: {user}] Analyzing {len(request.tracks)} tracks for recommendation...")
    try:
        # Get user-specific instances
        instances = get_user_instance(user)
        user_recommender = instances["recommender"]
        
        # Pre-process exclusion list
        # 1. Exclude tracks from the imported playlist itself
        # 2. Exclude explicitly provided exclude_ids (e.g. previous recommendations, known gems)
        exclude_set = set()
        for value in request.exclude_ids:
            if not isinstance(value, str):
                continue
            token = value.strip()
            if not token:
                continue
            exclude_set.add(token)
            exclude_set.add(token.lower())
        
        for t in request.tracks:
            # Construct ID format used by recommender: "Name - Artist"
            # Input tracks might be dicts.
            if isinstance(t, dict):
                 t_name = t.get("name", "")
                 t_artist = t.get("artist", "")
                 if isinstance(t_artist, dict): t_artist = t_artist.get("name", "")
                 
                 # Add various forms to be safe? Recommender uses "Name - Artist"
                 tid = f"{t_name} - {t_artist}"
                 exclude_set.add(tid)
                 exclude_set.add(f"{t_name} - {t_artist}".lower()) # For safe measure if logic changes? 
                 # Actually recommender lines 130-131 check exact match or constructed strings
                 # Let's align with Recommender's ID format: f"{t['name']} - {t['artist']['name']}"
                 # But case sensitivity is tricky. Recommender usually keeps original case.
                 # Let's pass the raw strings and let recommender handle? 
                 # Recommender: `if tid in exclude_ids`. It expects exact matches.
                 # So we should be careful. 
                 # Let's populate exclude_ids with "Name - Artist"
                 exclude_set.add(f"{t_name} - {t_artist}")
        
        supabase = get_supabase_client()
        if supabase is not None:
            _attach_audio_features(request.tracks, supabase)

        # 1. Analyze Profile
        profile_data = profile_analyzer.analyze_profile(request.tracks)
        
        # 2. Get Recommendations based on profile
        # Use new default limit 15
        if not profile_data.get("top_tags") and not profile_data.get("top_artists"):
             print("[ML-Server] Profile analysis yielded no tags or artists. Using fallback.")
        else:
             print(f"[ML-Server] Profile Data: {profile_data}")

        candidates = user_recommender.collect_profile_candidates(profile_data)
        if supabase is not None:
            _attach_audio_features(candidates, supabase)
        recommendations = user_recommender.rank_candidates(
            candidates,
            limit=15,
            exclude_ids=list(exclude_set),
            context={
                "preferred_tags": [t.get("tag") for t in profile_data.get("top_tags", []) if isinstance(t, dict)],
                "audio_preferences": profile_data.get("audio_preferences"),
            },
        )
        
        if not recommendations:
            print(f"[ML-Server] [User: {user}] No profile-based recommendations found. Falling back to generic popularity...")
            # Fallback: Get top tracks for a common tag or just random popular
            # Try to get top genre from profile?
            top_tags = profile_data.get("top_tags", [])
            if top_tags:
                fallback_genre = top_tags[0]["tag"]
                print(f"[ML-Server] [User: {user}] Fallback using user's top genre: {fallback_genre}")
                recommendations = user_recommender.recommend_genre_focus(fallback_genre, limit=15, exclude_ids=list(exclude_set))
            else:
                print(f"[ML-Server] [User: {user}] Fallback using default genre 'pop'")
                recommendations = user_recommender.recommend_genre_focus("pop", limit=15, exclude_ids=list(exclude_set))
        
        # 3. Enrich with Spotify Info using app-scoped client credentials only.
        token = spotify_auth_manager.get_client_credentials_token()

        enriched_results = []
        
        for track in recommendations:
            s_info = search_track_on_spotify(track['name'], track['artist']['name'], access_token=token)
            
            preview_url = None
            album_cover_url = None
            spotify_id = None
            final_name = track['name']
            final_artist = track['artist']['name']
            
            if s_info:
                spotify_id = s_info['id']
                final_name = s_info['name']
                final_artist = s_info['artists'][0]['name']
                album_cover_url = s_info['album']['images'][0]['url'] if s_info['album']['images'] else None
                preview_url = s_info.get('preview_url')
            
            # Fallback: iTunes -> Deezer
            if not preview_url:
                preview_url, deezer_match = _resolve_preview_with_fallback(final_name, final_artist, None)
                if not album_cover_url and deezer_match:
                    album_cover_url = deezer_match.get("album_cover_url")

            enriched_results.append({
                "id": spotify_id if spotify_id else f"lastfm-{track['name']}",
                "name": final_name,
                "artist": final_artist,
                "preview_url": preview_url,
                "album_cover_url": album_cover_url,
                "score": track.get('score', 0.0),
                "source": "recommendation"
            })

        return {
            "profile": profile_data,
            "recommendations": enriched_results
        }
    except Exception as e:
        print(f"Error in analyze-and-recommend: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/")
def root_status():
    return {"status": "ML Server is running"}
