from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from lastfm_client import LastFMClient
from recommender import Recommender
from bandit.thompson_sampling import ThompsonSampling
from spotify_player import search_track_on_spotify, get_track_preview_url
from config import SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET, SPOTIPY_REDIRECT_URI, SPOTIPY_SCOPE
from spotify_auth import SpotifyAuthManager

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
    allow_origins=["*"], # Allow all for dev
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

lastfm_client = LastFMClient()
bandit = ThompsonSampling()
recommender = Recommender(lastfm_client, bandit)

# --- Request Models ---
class RecommendRequest(BaseModel):
    track_name: str
    artist_name: str
    num_recommendations: int = 12
    spotify_access_token: str = None # Token passed from Java/Frontend

class FeedbackRequest(BaseModel):
    track_id: str
    rating: float

class ResetRequest(BaseModel):
    pass

# --- Routes ---
@app.post("/recommendations")
def get_recommendations(request: RecommendRequest):
    print(f"[ML-Server] Recommending based on: {request.track_name} - {request.artist_name}")
    
    try:
        # 1. Get raw candidates from Last.fm
        lastfm_tracks = recommender.recommend_bulk(
            mode="track",
            track_name=request.track_name,
            artist_name=request.artist_name,
            limit=request.num_recommendations
        )
        
        # 2. Enrich with Spotify Data
        # Use provided token or fall back to internal auth (simple logic for now)
        token = request.spotify_access_token
        if not token:
            # Try to get internal token (might fail if no user login happened on this server)
             token = spotify_auth_manager.get_access_token()

        results = []
        for track in lastfm_tracks:
            # Map Last.fm track to Spotify 
            s_info = search_track_on_spotify(track['name'], track['artist']['name'], access_token=token)
            if s_info:
                 results.append({
                     "id": s_info['id'],
                     "name": s_info['name'],
                     "artist": s_info['artists'][0]['name'],
                     "preview_url": s_info.get('preview_url'),
                     "album_cover_url": s_info['album']['images'][0]['url'] if s_info['album']['images'] else None,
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
    recommender.give_feedback(request.track_id, reward)
    return {"message": "Feedback received", "updated_score": bandit.get_score(request.track_id)}

@app.post("/reset")
def reset_bandit():
    global recommender
    import os
    if os.path.exists("bandit_state.json"):
        try:
            os.remove("bandit_state.json")
        except Exception as e:
            print(f"Error removing state file: {e}")
    recommender.bandit = ThompsonSampling()
    return {"message": "Bandit model reset"}

from services.apple_scraper import scrape_apple_music_playlist
from services.youtube_importer import import_youtube_playlist
from services.spotify_importer import import_spotify_playlist
from services.itunes_service import get_itunes_preview

class ImportRequest(BaseModel):
    url: str

class SpotifyExportRequest(BaseModel):
    token: str
    track_ids: list[str]

@app.post("/import/apple-music-url")
def import_apple_music_playlist(request: ImportRequest):
    print(f"[ML-Server] Importing Apple Music Playlist: {request.url}")
    try:
        tracks = scrape_apple_music_playlist(request.url)
        return {"count": len(tracks), "tracks": tracks}
    except Exception as e:
        print(f"Error importing playlist: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/import/youtube-music-url")
def import_youtube_playlist_endpoint(request: ImportRequest):
    print(f"[ML-Server] Importing YouTube Music Playlist: {request.url}")
    try:
        tracks = import_youtube_playlist(request.url)
        return {"count": len(tracks), "tracks": tracks}
    except Exception as e:
        print(f"Error importing playlist: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/import/spotify-url")
def import_spotify_playlist_endpoint(request: ImportRequest):
    print(f"[ML-Server] Importing Spotify Playlist: {request.url}")
    try:
        tracks = import_spotify_playlist(request.url)
        return {"count": len(tracks), "tracks": tracks}
    except Exception as e:
        print(f"Error importing playlist: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/export/spotify")
async def export_to_spotify(request: SpotifyExportRequest):
    try:
        playlist_url = create_spotify_playlist(request.token, request.track_ids)
        return {"playlist_url": playlist_url}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# --- Digging Modes Endpoints ---

@app.get("/dig/artist/search")
async def search_artist(q: str):
    return lastfm_client.search_artist(q)

# --- Helper for Enrichment ---
def enrich_tracks_with_spotify(tracks: list, token: str):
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
            if not preview_url:
                 # Fallback to iTunes if Spotify found track but no preview
                 preview_url = get_itunes_preview(s_info['name'], s_info['artists'][0]['name'])

            results.append({
                "name": s_info['name'],
                "artist": s_info['artists'][0]['name'],
                "image": s_info['album']['images'][0]['url'] if s_info['album']['images'] else t.get("image", ""),
                "preview_url": preview_url,
                "id": s_info['id'],
                "type": t.get("type", "recommendation")
            })
        else:
            # Fallback: keep original but no audio -> Try iTunes for audio!
            t_copy = t.copy()
            artist_name_str = t_copy.get("artist")
            if isinstance(artist_name_str, dict):
                 artist_name_str = artist_name_str.get("name", "")
            
            # iTunes Fallback
            itunes_preview = get_itunes_preview(t_copy.get("name"), artist_name_str)
            if itunes_preview:
                t_copy["preview_url"] = itunes_preview

            if isinstance(t_copy.get("artist"), dict):
                 t_copy["artist"] = t_copy["artist"]["name"]
            # Try to get image if missing
            if not t_copy.get("image"):
                 t_copy["image"] = "" # Placeholder handled by frontend
            results.append(t_copy)
    return results

class DigRequest(BaseModel):
    query: str
    artist: str = None
    exclude_tracks: list[str] = []

@app.post("/dig/artist/recommend")
async def dig_artist(request: DigRequest):
    artist = request.query
    exclude = set(t.lower() for t in request.exclude_tracks)
    
    # 1. Get Similar Artists
    similar_artists = lastfm_client.get_similar_artists(artist, limit=5)
    
    # 2. Get Top Tracks
    raw_recs = []
    
    # Include the searched artist's top tracks
    top_tracks = lastfm_client.get_top_tracks_by_artist(artist, limit=10) # Fetch more to allow filtering
    
    added_count = 0
    for t in top_tracks:
        if t["name"].lower() not in exclude:
            raw_recs.append({"name": t["name"], "artist": t["artist"]["name"], "image": "", "type": "searched"})
            added_count += 1
            if added_count >= 3: break

    # Add tracks from similar artists
    for sim_artist in similar_artists:
        tracks = lastfm_client.get_top_tracks_by_artist(sim_artist["name"], limit=5)
        count = 0
        for t in tracks:
            if t["name"].lower() not in exclude:
                raw_recs.append({"name": t["name"], "artist": t["artist"]["name"], "image": "", "type": "similar"})
                count += 1
                if count >= 2: break

    # 3. Enrich with Spotify
    token = spotify_auth_manager.get_client_credentials_token()
    final_tracks = enrich_tracks_with_spotify(raw_recs, token)
    
    return {
        "similar_artists": similar_artists,
        "tracks": final_tracks
    }

@app.get("/dig/track/search")
async def search_track(q: str, artist: str = None):
    return lastfm_client.search_track(q, artist=artist)

@app.post("/dig/track/recommend")
async def dig_track(request: DigRequest):
    track = request.query
    artist = request.artist
    exclude = set(t.lower() for t in request.exclude_tracks)

    # Get similar tracks
    similar_tracks = lastfm_client.get_similar_tracks(track, artist, limit=20) # Fetch more
    
    # Filter
    filtered = []
    for t in similar_tracks:
        if t["name"].lower() not in exclude:
            filtered.append(t)
            if len(filtered) >= 10: break

    # Enrich
    token = spotify_auth_manager.get_client_credentials_token()
    # Normalize Last.fm format for helper
    normalized = []
    for t in filtered:
        img = t.get("image", [{}])[-1].get("#text", "")
        normalized.append({
            "name": t["name"],
            "artist": t["artist"]["name"],
            "image": img
        })
        
    return enrich_tracks_with_spotify(normalized, token)

@app.get("/dig/genre/map")
async def dig_genre_map(genre: str):
    # Get similar tags for Mind Map
    similar_tags = lastfm_client.get_similar_tags(genre)
    return {"center": genre, "related": similar_tags}

@app.post("/dig/genre/tracks")
async def dig_genre_tracks(request: DigRequest):
    genre = request.query
    exclude = set(t.lower() for t in request.exclude_tracks)

    top_tracks = lastfm_client.get_top_tracks_by_tag(genre, limit=20)
    
    normalized = []
    count = 0
    for t in top_tracks:
        if t["name"].lower() not in exclude:
             img = t.get("image", [{}])[-1].get("#text", "")
             normalized.append({
                 "name": t["name"],
                 "artist": t["artist"]["name"],
                 "image": img
             })
             count += 1
             if count >= 5: break
        
    token = spotify_auth_manager.get_client_credentials_token()
    return enrich_tracks_with_spotify(normalized, token)

from services.spotify_exporter import create_spotify_playlist
from fastapi.responses import RedirectResponse

@app.get("/login/spotify")
def login_spotify():
    auth_url = spotify_auth_manager.get_authorize_url()
    return RedirectResponse(auth_url)

@app.get("/callback")
def spotify_callback(code: str):
    token_info = spotify_auth_manager.get_token(code)
    access_token = token_info['access_token']
    # Redirect back to Frontend with token
    return RedirectResponse(url=f"http://localhost:8080?spotify_token={access_token}")

class ExportRequest(BaseModel):
    token: str
    track_ids: list

@app.post("/export/spotify")
def export_to_spotify(request: ExportRequest):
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
def analyze_and_recommend(request: AnalyzeRequest):
    print(f"[ML-Server] Analyzing {len(request.tracks)} tracks for recommendation...")
    try:
        # Pre-process exclusion list
        # 1. Exclude tracks from the imported playlist itself
        # 2. Exclude explicitly provided exclude_ids (e.g. previous recommendations, known gems)
        exclude_set = set(t.lower() for t in request.exclude_ids)
        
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
        
        # 1. Analyze Profile
        profile_data = profile_analyzer.analyze_profile(request.tracks)
        
        # 2. Get Recommendations based on profile
        recommendations = recommender.recommend_from_profile(profile_data, limit=20, exclude_ids=list(exclude_set))
        
        # 3. Enrich with Spotify Info (Optional, but good for UI)
        # Using internal token for search if user token not provided
        # Since this is a specialized endpoint, we might not have a user token in the request body currently.
        # Let's use client credentials.
        token = spotify_auth_manager.get_access_token()
        if not token:
             print("[ML-Server] No valid user token, attempting Client Credentials flow...")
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
            
            # Fallback to iTunes for preview if Spotify failed or returned None
            if not preview_url:
                preview_url = get_itunes_preview(final_name, final_artist)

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
def health_check():
    return {"status": "ML Server is running"}
