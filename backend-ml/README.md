# Python ML Backend

This service runs the Bandit Algorithm and handles recommendation logic.
It uses FastAPI to expose endpoints for the Spring Boot server.

## Environment

- `LASTFM_API_KEY`
- `SPOTIFY_CLIENT_ID`
- `SPOTIFY_CLIENT_SECRET`
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY` or `SUPABASE_ANON_KEY`

## Playlist X-Ray

Apply schema in `supabase/schema.sql` (Supabase SQL editor or `psql`).

If you are using Supabase Realtime, ensure `analysis_jobs` is added to `supabase_realtime` publication (already included in `supabase/schema.sql`).

Start API:

```bash
uvicorn main:app --reload --port 8000
```

Start worker queue (separate terminal):

```bash
python worker_service.py
```

Create analysis job:

```bash
curl -X POST "http://localhost:8000/analysis/playlist-xray" \
  -H "Content-Type: application/json" \
  -d '{"tracks":[{"title":"Example Track","artist":"Example Artist","isrc":"EXAMPLE-ISRC"}]}'
```

Check status (single job):

```bash
curl "http://localhost:8000/analysis/playlist-xray/<job_id>"
```

If the request exceeds `MAX_TRACKS_PER_JOB`, the API returns multiple `job_ids`.

## Health

```bash
curl "http://localhost:8000/analysis/health"
```

## Queue Mode

By default, `worker_service.py` listens to Supabase Realtime.

Fallback to polling mode:

```bash
QUEUE_MODE=poll python worker_service.py
```

## Digging API (v1)

Start a dig session:

```bash
curl -X POST "http://localhost:8000/v1/dig/sessions" \
  -H "Content-Type: application/json" \
  -d '{
    "user_id": "default",
    "mode": "balanced",
    "seed": { "type": "artist", "value": "The Weeknd" },
    "limit": 12,
    "preferred_tags": ["synthpop", "indie"]
  }'
```

Fetch next tracks:

```bash
curl -X POST "http://localhost:8000/v1/dig/sessions/<session_id>/next" \
  -H "Content-Type: application/json" \
  -d '{"limit": 12}'
```

Send feedback (hard negative support):

```bash
curl -X POST "http://localhost:8000/v1/dig/feedback" \
  -H "Content-Type: application/json" \
  -d '{
    "session_id": "<session_id>",
    "action": "block_track",
    "track_id": "Song A - Artist 1"
  }'
```

Create deep-dig branch:

```bash
curl -X POST "http://localhost:8000/v1/dig/branch" \
  -H "Content-Type: application/json" \
  -d '{
    "session_id": "<session_id>",
    "branch_type": "artist_network",
    "source_track_id": "Song A - Artist 1",
    "limit": 8
  }'
```

Read trail:

```bash
curl "http://localhost:8000/v1/dig/trails/<trail_id>"
```
