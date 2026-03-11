// API Base URL - Use environment variable in production
const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
const DIG_USER_ID_STORAGE_KEY = "dig_user_id_v1";

function getClientDigUserId(): string | null {
    if (typeof window === "undefined") return null;

    const existing = window.localStorage.getItem(DIG_USER_ID_STORAGE_KEY);
    if (existing && existing.trim()) {
        return existing.trim();
    }

    const generated =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
            ? crypto.randomUUID()
            : `anon-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(DIG_USER_ID_STORAGE_KEY, generated);
    return generated;
}

function withUserQuery(url: string): string {
    const userId = getClientDigUserId();
    if (!userId) return url;
    const separator = url.includes("?") ? "&" : "?";
    return `${url}${separator}user=${encodeURIComponent(userId)}`;
}

// --- Types ---
export interface Track {
    id?: string;
    spotify_id?: string;
    name: string;
    artist: string;
    artists?: Array<{ name?: string } | string>;
    artistName?: string;
    album?: string | { name?: string; images?: Array<{ url?: string }> };
    thumbnails?: Array<{ url?: string }>;
    preview_url?: string;
    album_cover_url?: string;
    image?: string;
    score?: number;
    type?: string;
    similarity?: number;
}

export interface GenreNode {
    name: string;
    count?: number;
    reach?: number;
}

export interface ProfileData {
    top_tags?: { tag: string; count: number }[];
    top_artists?: { name: string; count: number }[];
    audio_preferences?: {
        avg_energy?: number;
        avg_valence?: number;
    };
}

export interface AnalyzeResult {
    profile: ProfileData;
    recommendations: Track[];
}

export interface GenericApiResponse {
    [key: string]: unknown;
}

export interface SpotifyStatusResponse {
    connected: boolean;
    expires_at: string | null;
}

export type DigMode = "safe" | "balanced" | "deep";
export type DigSeedType = "artist" | "track" | "genre";

export interface DigSeed {
    type: DigSeedType;
    value: string;
    artist?: string;
}

export interface DigScoreBreakdown {
    relevance: number;
    novelty: number;
    serendipity: number;
    diversity: number;
    rarity: number;
    penalty: number;
}

export interface DigTrack extends Track {
    popularity?: number;
    lens?: string;
    why?: string[];
    dig_score?: number;
    score_components?: DigScoreBreakdown;
}

export interface DigSessionResponse {
    session_id: string;
    trail_id: string;
    branch_id: string;
    mode: DigMode;
    seed: DigSeed;
    tracks: DigTrack[];
}

export interface DigBranchResponse {
    session_id: string;
    trail_id: string;
    branch_id: string;
    branch_type: "similar_tracks" | "artist_network" | "genre_neighbors" | "credit_chain";
    seed: DigSeed;
    tracks: DigTrack[];
}

export interface DigTrailNode {
    id: string;
    type: string;
    created_at: string;
    [key: string]: unknown;
}

export interface DigTrailEdge {
    from: string;
    to: string;
    relation: string;
    created_at: string;
}

export interface DigTrailResponse {
    id: string;
    user_id: string;
    session_id: string;
    seed: DigSeed;
    nodes: DigTrailNode[];
    edges: DigTrailEdge[];
    created_at: string;
    updated_at: string;
}

// --- API Functions ---

/**
 * Import playlist from URL (Spotify/Apple Music/YouTube)
 */
export async function importPlaylist(
    url: string,
    options: {
        maxTracks?: number;
        enrichMetadata?: boolean;
        enrichLimit?: number;
    } = {},
): Promise<{ count: number; tracks: Track[] }> {
    const maxTracks = options.maxTracks;
    const enrichMetadata = options.enrichMetadata ?? false;
    const enrichLimit = options.enrichLimit ?? 80;

    const payload: Record<string, unknown> = {
        url,
        enrich_metadata: enrichMetadata,
        enrich_limit: enrichLimit,
    };
    if (typeof maxTracks === "number" && maxTracks > 0) {
        payload.max_tracks = maxTracks;
    }

    const response = await fetch("/api/ml/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
    });

    if (!response.ok) {
        throw new Error("Failed to import playlist");
    }

    return response.json();
}

/**
 * Resolve missing metadata (preview/artist/cover) for a single imported track
 */
export async function resolveImportedTrack(track: Pick<Track, "name" | "artist"> & { album?: string }): Promise<Track> {
    const response = await fetch("/api/ml/resolve-track", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            name: track.name,
            artist: track.artist,
            album: track.album,
        }),
    });

    if (!response.ok) {
        throw new Error("Failed to resolve track metadata");
    }

    const data = await response.json();
    return data.track as Track;
}

/**
 * Analyze tracks and get recommendations
 */
export async function analyzeAndRecommend(tracks: Track[], excludeIds: string[] = []): Promise<AnalyzeResult> {
    const response = await fetch("/api/ml/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            tracks,
            exclude_ids: excludeIds,
            user_id: getClientDigUserId() ?? undefined,
        }),
    });

    if (!response.ok) {
        throw new Error("Failed to analyze tracks");
    }

    return response.json();
}

/**
 * Get artist-based recommendations
 */
export async function digArtist(query: string, excludeTracks: string[] = [], limit = 15): Promise<{ similar_artists: GenericApiResponse[]; tracks: Track[] }> {
    const response = await fetch(withUserQuery(`${API_BASE_URL}/dig/artist/recommend`), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query, exclude_tracks: excludeTracks, limit }),
    });

    if (!response.ok) {
        throw new Error("Failed to get artist recommendations");
    }

    return response.json();
}

/**
 * Get track-based recommendations
 */
export async function digTrack(query: string, artist: string, excludeTracks: string[] = [], limit = 15): Promise<Track[]> {
    const response = await fetch(withUserQuery(`${API_BASE_URL}/dig/track/recommend`), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query, artist, exclude_tracks: excludeTracks, limit }),
    });

    if (!response.ok) {
        throw new Error("Failed to get track recommendations");
    }

    return response.json();
}

/**
 * Get genre map (related genres)
 */
export async function getGenreMap(genre: string, limit = 18): Promise<{ center: string; related: GenreNode[] }> {
    const response = await fetch(
        withUserQuery(`${API_BASE_URL}/dig/genre/map?genre=${encodeURIComponent(genre)}&limit=${limit}`),
    );

    if (!response.ok) {
        throw new Error("Failed to get genre map");
    }

    return response.json();
}

/**
 * Get tracks for a specific genre
 */
export async function getGenreTracks(genre: string, excludeTracks: string[] = [], limit = 15): Promise<Track[]> {
    const response = await fetch(withUserQuery(`${API_BASE_URL}/dig/genre/tracks`), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: genre, exclude_tracks: excludeTracks, limit }),
    });

    if (!response.ok) {
        throw new Error("Failed to get genre tracks");
    }

    return response.json();
}

/**
 * Search for artists
 */
export async function searchArtist(query: string): Promise<{ name: string; image: string }[]> {
    const response = await fetch(`${API_BASE_URL}/dig/artist/search?q=${encodeURIComponent(query)}`);

    if (!response.ok) {
        throw new Error("Failed to search artists");
    }

    return response.json();
}

/**
 * Search for tracks
 */
export async function searchTrack(query: string, artist?: string, limit = 5): Promise<Track[]> {
    let url = `${API_BASE_URL}/dig/track/search?q=${encodeURIComponent(query)}&limit=${limit}`;
    if (artist) {
        url += `&artist=${encodeURIComponent(artist)}`;
    }

    const response = await fetch(url);

    if (!response.ok) {
        throw new Error("Failed to search tracks");
    }

    return response.json();
}

/**
 * Get YouTube video ID for a track
 */
export async function getYoutubeVideo(query: string): Promise<{ videoId: string | null }> {
    const response = await fetch(`${API_BASE_URL}/dig/youtube_video?query=${encodeURIComponent(query)}`);

    if (!response.ok) {
        throw new Error("Failed to get YouTube video");
    }

    return response.json();
}

/**
 * Give feedback for a track
 */
export async function giveFeedback(trackId: string, rating: number): Promise<GenericApiResponse> {
    const response = await fetch(`${API_BASE_URL}/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ track_id: trackId, rating }),
    });

    if (!response.ok) {
        throw new Error("Failed to send feedback");
    }

    return response.json();
}

/**
 * Start a new Dig Session
 */
export async function createDigSession(params: {
    userId?: string;
    mode?: DigMode;
    seed: DigSeed;
    limit?: number;
    preferredTags?: string[];
    audioPreferences?: { energy?: number; valence?: number };
}): Promise<DigSessionResponse> {
    const userId = params.userId ?? getClientDigUserId() ?? "anonymous";
    const response = await fetch(`${API_BASE_URL}/v1/dig/sessions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            user_id: userId,
            mode: params.mode ?? "balanced",
            seed: params.seed,
            limit: params.limit ?? 12,
            preferred_tags: params.preferredTags ?? [],
            audio_preferences: params.audioPreferences ?? {},
        }),
    });

    if (!response.ok) {
        throw new Error("Failed to create dig session");
    }
    return response.json();
}

/**
 * Fetch next recommendations from an existing session
 */
export async function getDigSessionNext(sessionId: string, limit = 12): Promise<{ session_id: string; tracks: DigTrack[] }> {
    const response = await fetch(`${API_BASE_URL}/v1/dig/sessions/${sessionId}/next`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ limit }),
    });

    if (!response.ok) {
        throw new Error("Failed to fetch next dig recommendations");
    }
    return response.json();
}

/**
 * Send dig interaction feedback
 */
export async function sendDigFeedback(payload: {
    sessionId: string;
    action: "play" | "skip" | "like" | "save" | "block_track" | "block_artist" | "deep_dig";
    trackId?: string;
    trackName?: string;
    artistName?: string;
}): Promise<{ status: string; session_id: string; action: string; track_id?: string; artist_name?: string }> {
    const response = await fetch(`${API_BASE_URL}/v1/dig/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            session_id: payload.sessionId,
            action: payload.action,
            track_id: payload.trackId,
            track_name: payload.trackName,
            artist_name: payload.artistName,
        }),
    });

    if (!response.ok) {
        throw new Error("Failed to send dig feedback");
    }
    return response.json();
}

/**
 * Create a deep dig branch from current session
 */
export async function createDigBranch(payload: {
    sessionId: string;
    branchType?: "similar_tracks" | "artist_network" | "genre_neighbors" | "credit_chain";
    sourceTrackId?: string;
    sourceTrackName?: string;
    sourceArtist?: string;
    query?: string;
    limit?: number;
}): Promise<DigBranchResponse> {
    const response = await fetch(`${API_BASE_URL}/v1/dig/branch`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            session_id: payload.sessionId,
            branch_type: payload.branchType ?? "similar_tracks",
            source_track_id: payload.sourceTrackId,
            source_track_name: payload.sourceTrackName,
            source_artist: payload.sourceArtist,
            query: payload.query,
            limit: payload.limit ?? 12,
        }),
    });

    if (!response.ok) {
        throw new Error("Failed to create dig branch");
    }
    return response.json();
}

/**
 * Get a trail graph
 */
export async function getDigTrail(trailId: string): Promise<DigTrailResponse> {
    const response = await fetch(`${API_BASE_URL}/v1/dig/trails/${trailId}`);
    if (!response.ok) {
        throw new Error("Failed to fetch dig trail");
    }
    return response.json();
}

/**
 * Resume a trail as a new session
 */
export async function resumeDigTrail(payload: {
    trailId: string;
    userId?: string;
    mode?: DigMode;
    limit?: number;
}): Promise<DigSessionResponse> {
    const userId = payload.userId ?? getClientDigUserId() ?? "anonymous";
    const response = await fetch(`${API_BASE_URL}/v1/dig/trails/${payload.trailId}/resume`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            user_id: userId,
            mode: payload.mode ?? null,
            limit: payload.limit ?? 12,
        }),
    });

    if (!response.ok) {
        throw new Error("Failed to resume dig trail");
    }
    return response.json();
}

/**
 * Get Spotify OAuth authorization URL from frontend API route
 */
export async function getSpotifyAuthorizeUrl(nextPath = "/trail"): Promise<string> {
    const response = await fetch(`/api/spotify/authorize?next=${encodeURIComponent(nextPath)}`);
    if (!response.ok) {
        throw new Error("Failed to get Spotify authorization URL");
    }
    const result = (await response.json()) as { url?: string };
    if (!result.url) {
        throw new Error("Spotify authorization URL missing");
    }
    return result.url;
}

/**
 * Check Spotify connection status from frontend API route
 */
export async function getSpotifyConnectionStatus(): Promise<SpotifyStatusResponse> {
    const response = await fetch("/api/spotify/status");
    if (!response.ok) {
        throw new Error("Failed to fetch Spotify connection status");
    }
    return response.json();
}

/**
 * Export selected tracks to Spotify playlist
 */
export async function exportCrateToSpotify(trackIds: string[]): Promise<GenericApiResponse> {
    const response = await fetch("/api/spotify/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ track_ids: trackIds }),
    });

    const payload = (await response.json()) as GenericApiResponse;
    if (!response.ok) {
        const detail = typeof payload.error === "string" ? payload.error : "Failed to export playlist";
        throw new Error(detail);
    }
    return payload;
}
