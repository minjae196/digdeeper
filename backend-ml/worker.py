import asyncio
from datetime import datetime, timezone
from typing import Any, Dict, Iterable, List, Optional

import aiohttp

from supabase_client import get_supabase_client
from services.url_safety import is_safe_public_media_url, is_spotify_preview_url


DEFAULT_RANGE_BYTES = 200000
CONCURRENCY = 20


async def fetch_preview_range(session: aiohttp.ClientSession, url: str, max_bytes: int) -> Optional[bytes]:
    if not is_safe_public_media_url(url):
        return None

    headers = {"Range": f"bytes=0-{max_bytes - 1}"}
    try:
        async with session.get(url, headers=headers, timeout=20) as response:
            if not is_safe_public_media_url(str(response.url)):
                return None
            if response.status not in {200, 206}:
                return None
            return await response.read()
    except Exception:
        return None


def analyze_audio_stub(preview_bytes: Optional[bytes]) -> Dict[str, Any]:
    if not preview_bytes:
        return {
            "bpm": None,
            "key_tonal": None,
            "key_scale": None,
            "energy": None,
            "valence": None,
            "analysis_status": "failed",
        }

    try:
        import essentia  # noqa: F401
    except Exception:
        return {
            "bpm": None,
            "key_tonal": None,
            "key_scale": None,
            "energy": None,
            "valence": None,
            "analysis_status": "failed",
        }

    return {
        "bpm": None,
        "key_tonal": None,
        "key_scale": None,
        "energy": None,
        "valence": None,
        "analysis_status": "processing",
    }


def upsert_song(supabase, track: Dict[str, Any]) -> Optional[str]:
    payload = {
        "title": track.get("title"),
        "artist": track.get("artist"),
        "isrc": track.get("isrc"),
        "spotify_id": track.get("spotify_id"),
        "preview_url": track.get("preview_url"),
        "cover_url": track.get("cover_url"),
        "popularity": track.get("popularity"),
    }

    response = supabase.table("songs").upsert(payload, on_conflict="isrc").execute()
    if not response.data:
        return None

    return response.data[0].get("id")


def upsert_audio_features(supabase, song_id: str, features: Dict[str, Any]) -> None:
    payload = {
        "song_id": song_id,
        "bpm": features.get("bpm"),
        "key_tonal": features.get("key_tonal"),
        "key_scale": features.get("key_scale"),
        "energy": features.get("energy"),
        "valence": features.get("valence"),
        "analysis_status": features.get("analysis_status", "pending"),
    }
    supabase.table("audio_features").upsert(payload).execute()


async def process_track(
    semaphore: asyncio.Semaphore,
    session: aiohttp.ClientSession,
    supabase,
    track: Dict[str, Any],
) -> Optional[str]:
    async with semaphore:
        song_id = upsert_song(supabase, track)
        if not song_id:
            return None

        preview_url = track.get("preview_url")
        preview_bytes = None
        if preview_url and is_spotify_preview_url(preview_url):
            upsert_audio_features(
                supabase,
                song_id,
                {
                    "bpm": None,
                    "key_tonal": None,
                    "key_scale": None,
                    "energy": None,
                    "valence": None,
                    "analysis_status": "blocked_policy",
                },
            )
            return song_id

        if preview_url:
            preview_bytes = await fetch_preview_range(session, preview_url, DEFAULT_RANGE_BYTES)

        features = analyze_audio_stub(preview_bytes)
        upsert_audio_features(supabase, song_id, features)
        return song_id


async def run_worker(tracks: List[Dict[str, Any]]) -> None:
    supabase = get_supabase_client()
    if supabase is None:
        raise RuntimeError("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY/ANON_KEY are required")

    semaphore = asyncio.Semaphore(CONCURRENCY)
    async with aiohttp.ClientSession() as session:
        await asyncio.gather(
            *(process_track(semaphore, session, supabase, track) for track in tracks)
        )


def _update_job(supabase, job_id: str, payload: Dict[str, Any]) -> None:
    payload["updated_at"] = datetime.now(timezone.utc).isoformat()
    supabase.table("analysis_jobs").update(payload).eq("id", job_id).execute()


def _delete_and_insert(supabase, table: str, key: str, value: str, rows: Iterable[Dict[str, Any]]) -> None:
    if not value:
        return
    supabase.table(table).delete().eq(key, value).execute()
    rows_list = list(rows)
    if rows_list:
        supabase.table(table).insert(rows_list).execute()


def upsert_tags(supabase, song_id: str, tags: List[Dict[str, Any]]) -> None:
    payload = [
        {
            "song_id": song_id,
            "tag_name": tag.get("tag_name") or tag.get("name"),
            "count": tag.get("count"),
        }
        for tag in tags
        if (tag.get("tag_name") or tag.get("name"))
    ]
    _delete_and_insert(supabase, "tags", "song_id", song_id, payload)


def upsert_credits(supabase, song_id: str, credits: List[Dict[str, Any]]) -> None:
    payload = [
        {
            "song_id": song_id,
            "artist_name": credit.get("artist_name"),
            "artist_mbid": credit.get("artist_mbid"),
            "role": credit.get("role"),
            "importance": credit.get("importance", 1),
        }
        for credit in credits
        if credit.get("artist_name")
    ]
    _delete_and_insert(supabase, "credits", "song_id", song_id, payload)


async def process_track_with_metadata(
    semaphore: asyncio.Semaphore,
    session: aiohttp.ClientSession,
    supabase,
    track: Dict[str, Any],
) -> None:
    song_id_value = await process_track(semaphore, session, supabase, track)
    if not song_id_value:
        return
    tags = track.get("tags") or []
    credits = track.get("credits") or []
    if tags:
        upsert_tags(supabase, song_id_value, tags)
    if credits:
        upsert_credits(supabase, song_id_value, credits)


async def run_worker_with_status(tracks: List[Dict[str, Any]], job_id: str) -> None:
    supabase = get_supabase_client()
    if supabase is None:
        raise RuntimeError("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY/ANON_KEY are required")

    _update_job(supabase, job_id, {"status": "processing", "processed_count": 0})
    processed = 0
    try:
        semaphore = asyncio.Semaphore(CONCURRENCY)
        async with aiohttp.ClientSession() as session:
            async def runner(track: Dict[str, Any]) -> None:
                nonlocal processed
                await process_track_with_metadata(semaphore, session, supabase, track)
                processed += 1
                _update_job(supabase, job_id, {"processed_count": processed})

            await asyncio.gather(*(runner(track) for track in tracks))
        _update_job(supabase, job_id, {"status": "completed"})
    except Exception as exc:
        _update_job(supabase, job_id, {"status": "failed", "error": str(exc)})


def _fetch_job_payload(supabase, job_id: str) -> List[Dict[str, Any]]:
    response = supabase.table("analysis_jobs").select("payload").eq("id", job_id).execute()
    if not response.data:
        raise RuntimeError("Job not found")
    payload = response.data[0].get("payload")
    if payload is None:
        return []
    return payload


async def run_job(job_id: str) -> None:
    supabase = get_supabase_client()
    if supabase is None:
        raise RuntimeError("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY/ANON_KEY are required")
    payload = _fetch_job_payload(supabase, job_id)
    await run_worker_with_status(payload, job_id)


if __name__ == "__main__":
    sample_tracks = [
        {
            "title": "Example Track",
            "artist": "Example Artist",
            "isrc": "EXAMPLE-ISRC",
            "spotify_id": None,
            "preview_url": None,
            "cover_url": None,
            "popularity": None,
        }
    ]
    asyncio.run(run_worker(sample_tracks))
