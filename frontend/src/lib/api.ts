// API Base URL - Use environment variable in production
const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

// --- Types ---
export interface Track {
    id?: string;
    name: string;
    artist: string;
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

// --- API Functions ---

/**
 * Import playlist from URL (Spotify/Apple Music/YouTube)
 */
export async function importPlaylist(url: string): Promise<{ count: number; tracks: Track[] }> {
    let endpoint = "";
    if (url.includes("spotify.com")) {
        endpoint = "/import/spotify-url";
    } else if (url.includes("music.apple.com")) {
        endpoint = "/import/apple-music-url";
    } else if (url.includes("youtube.com") || url.includes("youtu.be")) {
        endpoint = "/import/youtube-music-url";
    } else {
        throw new Error("Unsupported platform URL");
    }

    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
    });

    if (!response.ok) {
        throw new Error("Failed to import playlist");
    }

    return response.json();
}

/**
 * Analyze tracks and get recommendations
 */
export async function analyzeAndRecommend(tracks: Track[], excludeIds: string[] = []): Promise<AnalyzeResult> {
    const response = await fetch(`${API_BASE_URL}/analyze-and-recommend`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tracks, exclude_ids: excludeIds }),
    });

    if (!response.ok) {
        throw new Error("Failed to analyze tracks");
    }

    return response.json();
}

/**
 * Get artist-based recommendations
 */
export async function digArtist(query: string, excludeTracks: string[] = [], limit = 15): Promise<{ similar_artists: any[]; tracks: Track[] }> {
    const response = await fetch(`${API_BASE_URL}/dig/artist/recommend`, {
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
    const response = await fetch(`${API_BASE_URL}/dig/track/recommend`, {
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
    const response = await fetch(`${API_BASE_URL}/dig/genre/map?genre=${encodeURIComponent(genre)}&limit=${limit}`);

    if (!response.ok) {
        throw new Error("Failed to get genre map");
    }

    return response.json();
}

/**
 * Get tracks for a specific genre
 */
export async function getGenreTracks(genre: string, excludeTracks: string[] = [], limit = 15): Promise<Track[]> {
    const response = await fetch(`${API_BASE_URL}/dig/genre/tracks`, {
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
export async function searchArtist(query: string): Promise<any[]> {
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
export async function giveFeedback(trackId: string, rating: number): Promise<any> {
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
