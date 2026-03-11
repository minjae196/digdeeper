"use client";

import { useEffect, useRef, useState } from "react";
import { Link as LinkIcon, Zap, Play, Pause, CheckCircle, Music, ArrowRight, Loader2, BarChart3, Sparkles, RefreshCw, X, Volume2, VolumeX } from "lucide-react";
import { analyzeAndRecommend, getYoutubeVideo, importPlaylist, resolveImportedTrack, type ProfileData, type Track } from "@/lib/api";

const UNKNOWN_ARTIST = "Unknown Artist";
const NETWORK_LOAD_ERROR_MESSAGES = ["load failed", "failed to fetch", "networkerror"];
const RECOMMENDATION_BATCH_SIZE = 5;

type LooseTrack = Track & {
    artist?: unknown;
    artists?: unknown;
    artistName?: unknown;
    album?: unknown;
    thumbnails?: unknown;
};

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null;
}

function asNonEmptyString(value: unknown): string | null {
    if (typeof value !== "string") return null;
    const trimmed = value.trim();
    return trimmed ? trimmed : null;
}

function getTrackArtist(track: Track): string {
    const loose = track as LooseTrack;
    const direct = asNonEmptyString(loose.artist);
    if (direct) return direct;

    if (isRecord(loose.artist)) {
        const nested = asNonEmptyString(loose.artist.name);
        if (nested) return nested;
    }

    if (Array.isArray(loose.artists) && loose.artists.length > 0) {
        const first = loose.artists[0];
        if (isRecord(first)) {
            const artistName = asNonEmptyString(first.name);
            if (artistName) return artistName;
        }
        const firstString = asNonEmptyString(first);
        if (firstString) return firstString;
    }

    const altArtist = asNonEmptyString(loose.artistName);
    if (altArtist) return altArtist;

    return UNKNOWN_ARTIST;
}

function getTrackCover(track: Track): string | null {
    const loose = track as LooseTrack;
    const directCover = asNonEmptyString(loose.album_cover_url) ?? asNonEmptyString(loose.image);
    if (directCover) return directCover;

    const album = loose.album;
    if (isRecord(album)) {
        const albumData = album as Record<string, unknown>;
        const albumImage = asNonEmptyString(albumData["image"]);
        if (albumImage) return albumImage;

        const images = albumData["images"];
        if (Array.isArray(images) && images.length > 0) {
            const first = images[0];
            if (isRecord(first)) {
                const url = asNonEmptyString(first["url"]);
                if (url) return url;
            }
        }
    }

    if (Array.isArray(loose.thumbnails) && loose.thumbnails.length > 0) {
        for (let idx = loose.thumbnails.length - 1; idx >= 0; idx -= 1) {
            const thumb = loose.thumbnails[idx];
            if (isRecord(thumb)) {
                const url = asNonEmptyString(thumb["url"]);
                if (url) return url;
            }
        }
    }

    return null;
}

function getTrackAlbumName(track: Track): string | null {
    const loose = track as LooseTrack;
    if (typeof loose.album === "string") {
        return asNonEmptyString(loose.album);
    }
    if (isRecord(loose.album)) {
        return asNonEmptyString(loose.album["name"]);
    }
    return null;
}

function normalizeForMatch(value: string): string {
    return value.trim().toLowerCase();
}

function getRecommendationExcludeToken(track: Track): string {
    return `${track.name.trim()} - ${getTrackArtist(track).trim()}`;
}

function dedupeRecommendations(source: Track[]): Track[] {
    const seen = new Set<string>();
    const unique: Track[] = [];
    for (const track of source) {
        const nameKey = normalizeForMatch(track.name);
        const artistKey = normalizeForMatch(getTrackArtist(track));
        const key = `${nameKey}::${artistKey}`;
        if (!nameKey || seen.has(key)) {
            continue;
        }
        seen.add(key);
        unique.push(track);
    }
    return unique;
}

function appendRecommendationExcludeTokens(existing: string[], tracks: Track[]): string[] {
    const next = new Set(existing.filter((value) => value.trim().length > 0));
    for (const track of tracks) {
        const token = getRecommendationExcludeToken(track);
        if (!token.trim()) continue;
        next.add(token);
        next.add(token.toLowerCase());
    }
    return Array.from(next);
}

function isLikelyNetworkLoadError(error: unknown): boolean {
    if (!(error instanceof Error)) return false;
    const msg = error.message.toLowerCase();
    return NETWORK_LOAD_ERROR_MESSAGES.some((token) => msg.includes(token));
}

function getTrackKey(track: Track): string {
    const byId = asNonEmptyString(track.id);
    if (byId) return byId;
    return `${normalizeForMatch(track.name)}::${normalizeForMatch(getTrackArtist(track))}`;
}

function isSameTrack(a: Track, b: Track): boolean {
    const aId = asNonEmptyString(a.id);
    const bId = asNonEmptyString(b.id);
    if (aId && bId) return aId === bId;
    return normalizeForMatch(a.name) === normalizeForMatch(b.name) && normalizeForMatch(getTrackArtist(a)) === normalizeForMatch(getTrackArtist(b));
}

interface PlatformBadgeProps {
    name: string;
    color: string;
    bg: string;
}

interface TrackRowProps {
    track: Track;
    isPlaying: boolean;
    isResolving: boolean;
    onPlay: (track: Track) => void;
    volume?: number;
    onVolumeChange?: (nextVolume: number) => void;
    onToggleMute?: () => void;
    compact?: boolean;
    showTopPick?: boolean;
}

function TrackRow({
    track,
    isPlaying,
    isResolving,
    onPlay,
    volume,
    onVolumeChange,
    onToggleMute,
    compact = false,
    showTopPick = false,
}: TrackRowProps) {
    const title = track.name || "Unknown Title";
    const artist = getTrackArtist(track);
    const cover = getTrackCover(track);
    const canControlVolume = isPlaying && typeof volume === "number" && typeof onVolumeChange === "function" && typeof onToggleMute === "function";
    const volumePercent = canControlVolume ? Math.round(Math.max(0, Math.min(1, volume)) * 100) : 0;

    return (
        <div
            className={`flex items-center gap-3 rounded-xl border p-3 transition-all ${isPlaying ? "border-[rgba(244,93,42,0.35)] bg-[var(--accent)]/10" : "border-transparent bg-[var(--surface-soft)] hover:border-[var(--line)]"
                }`}
        >
            <div className="flex min-w-0 flex-1 items-center gap-3">
                <button
                    onClick={() => onPlay(track)}
                    className={`group relative h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-[var(--line)] ${isResolving ? "cursor-wait" : "cursor-pointer"
                        }`}
                    aria-label={`${title} preview`}
                    disabled={isResolving}
                >
                    {cover ? (
                        <span
                            className="block h-full w-full bg-cover bg-center"
                            style={{ backgroundImage: `url(${cover})` }}
                        />
                    ) : (
                        <span className="flex h-full w-full items-center justify-center bg-[var(--line)] text-[var(--text-sub)]">
                            <Music size={14} />
                        </span>
                    )}

                    <span className="absolute inset-0 flex items-center justify-center bg-[rgba(0,0,0,0.35)] text-white">
                        {isResolving ? <Loader2 size={14} className="animate-spin" /> : isPlaying ? <Pause size={14} fill="currentColor" /> : <Play size={14} fill="currentColor" />}
                    </span>
                </button>

                <div className="min-w-0 flex-1">
                    <span className={`line-clamp-1 text-sm font-medium ${isPlaying ? "text-[var(--accent)]" : "text-[var(--text-main)]"}`}>{title}</span>
                    <span className="line-clamp-1 text-xs text-[var(--text-sub)]">{artist}</span>
                    {canControlVolume && (
                        compact ? (
                            <div className="mt-1.5 flex max-w-[160px] items-center gap-1.5">
                                <button
                                    type="button"
                                    onClick={onToggleMute}
                                    className="flex h-4 w-4 items-center justify-center text-[var(--text-sub)] transition-colors hover:text-[var(--text-main)]"
                                    aria-label={volumePercent <= 0 ? "Unmute preview audio" : "Mute preview audio"}
                                >
                                    {volumePercent <= 0 ? <VolumeX size={10} /> : <Volume2 size={10} />}
                                </button>
                                <input
                                    type="range"
                                    min={0}
                                    max={1}
                                    step={0.01}
                                    value={volume}
                                    onChange={(event) => onVolumeChange(Number(event.target.value))}
                                    className="h-0.5 min-w-0 flex-1 accent-[var(--accent)] opacity-90"
                                    aria-label="Preview volume"
                                />
                            </div>
                        ) : (
                            <div className="mt-2 flex max-w-[220px] items-center gap-2">
                                <button
                                    type="button"
                                    onClick={onToggleMute}
                                    className="flex h-5 w-5 items-center justify-center rounded text-[var(--text-sub)] transition-colors hover:text-[var(--text-main)]"
                                    aria-label={volumePercent <= 0 ? "Unmute preview audio" : "Mute preview audio"}
                                >
                                    {volumePercent <= 0 ? <VolumeX size={12} /> : <Volume2 size={12} />}
                                </button>
                                <input
                                    type="range"
                                    min={0}
                                    max={1}
                                    step={0.01}
                                    value={volume}
                                    onChange={(event) => onVolumeChange(Number(event.target.value))}
                                    className="h-1 min-w-0 flex-1 accent-[var(--accent)]"
                                    aria-label="Preview volume"
                                />
                                <span className="w-8 text-right text-[9px] font-medium text-[var(--text-sub)]">
                                    {volumePercent}%
                                </span>
                            </div>
                        )
                    )}
                </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
                {isPlaying && (
                    <div className="mr-1 flex gap-0.5">
                        <span className="h-3 w-0.5 animate-bounce rounded-full bg-[var(--accent)]" style={{ animationDelay: "0ms" }} />
                        <span className="h-3 w-0.5 animate-bounce rounded-full bg-[var(--accent)]" style={{ animationDelay: "150ms" }} />
                        <span className="h-3 w-0.5 animate-bounce rounded-full bg-[var(--accent)]" style={{ animationDelay: "300ms" }} />
                    </div>
                )}
                {showTopPick && (
                    <span className="rounded-full bg-[var(--accent)]/10 px-2 py-0.5 text-[10px] font-medium text-[var(--accent)]">
                        Top Pick
                    </span>
                )}
                {!compact && !cover && (
                    <span className="text-[10px] text-[var(--text-sub)]">cover pending</span>
                )}
            </div>
        </div>
    );
}

export default function ImportPage() {
    const [inputUrl, setInputUrl] = useState("");
    const [tracks, setTracks] = useState<Track[]>([]);
    const [isLoading, setIsLoading] = useState(false);
    const [isAnalyzing, setIsAnalyzing] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Analysis Results
    const [profile, setProfile] = useState<ProfileData | null>(null);
    const [recommendations, setRecommendations] = useState<Track[]>([]);
    const [recommendationExcludeIds, setRecommendationExcludeIds] = useState<string[]>([]);
    const [isRefreshingRecommendations, setIsRefreshingRecommendations] = useState(false);

    // Audio playback
    const [playingTrackId, setPlayingTrackId] = useState<string | null>(null);
    const [audio, setAudio] = useState<HTMLAudioElement | null>(null);
    const [previewVolume, setPreviewVolume] = useState(0.72);
    const [resolvingTrackId, setResolvingTrackId] = useState<string | null>(null);
    const [resolveFailedTrackIds, setResolveFailedTrackIds] = useState<Record<string, boolean>>({});
    const [fallbackYoutubeVideoId, setFallbackYoutubeVideoId] = useState<string | null>(null);
    const [fallbackYoutubeTitle, setFallbackYoutubeTitle] = useState<string | null>(null);
    const lastNonZeroVolumeRef = useRef(0.72);
    const importGenerationRef = useRef(0);

    useEffect(() => {
        if (!audio) return;
        audio.volume = previewVolume;
    }, [audio, previewVolume]);

    const stopAudio = () => {
        if (audio) {
            audio.pause();
            audio.src = "";
            setAudio(null);
        }
        setPlayingTrackId(null);
    };

    const closeYoutubeFallback = () => {
        setFallbackYoutubeVideoId(null);
        setFallbackYoutubeTitle(null);
    };

    const handlePreviewVolumeChange = (rawValue: number) => {
        const clamped = Math.max(0, Math.min(1, rawValue));
        if (clamped > 0) {
            lastNonZeroVolumeRef.current = clamped;
        }
        setPreviewVolume(clamped);
    };

    const handleToggleMute = () => {
        if (previewVolume <= 0.001) {
            handlePreviewVolumeChange(lastNonZeroVolumeRef.current > 0 ? lastNonZeroVolumeRef.current : 0.72);
            return;
        }
        handlePreviewVolumeChange(0);
    };

    const mergeResolvedTrack = (target: Track, resolved: Track): Track => {
        const targetTitle = normalizeForMatch(target.name);
        const resolvedTitle = normalizeForMatch(resolved.name);
        const targetArtist = getTrackArtist(target);
        const resolvedArtist = getTrackArtist(resolved);
        const targetArtistKnown = targetArtist !== UNKNOWN_ARTIST;
        const resolvedArtistKnown = resolvedArtist !== UNKNOWN_ARTIST;
        const artistMatches =
            !targetArtistKnown ||
            !resolvedArtistKnown ||
            normalizeForMatch(targetArtist) === normalizeForMatch(resolvedArtist);

        // Guard against incorrect resolver matches (same title, different artist).
        if (targetTitle !== resolvedTitle || !artistMatches) {
            return target;
        }

        const mergedCover = getTrackCover(resolved) ?? getTrackCover(target);
        const shouldReplaceArtist = targetArtistKnown ? false : resolvedArtistKnown;

        return {
            ...target,
            ...resolved,
            name: target.name || resolved.name,
            artist: shouldReplaceArtist ? resolvedArtist : targetArtist,
            album: getTrackAlbumName(target) ?? getTrackAlbumName(resolved) ?? target.album,
            preview_url: target.preview_url ?? resolved.preview_url,
            id: target.id ?? resolved.id,
            image: mergedCover ?? target.image,
            album_cover_url: mergedCover ?? target.album_cover_url,
        };
    };

    const applyResolvedTrack = (target: Track, resolved: Track) => {
        setTracks((prev) => prev.map((item) => (isSameTrack(item, target) ? mergeResolvedTrack(item, resolved) : item)));
        setRecommendations((prev) => prev.map((item) => (isSameTrack(item, target) ? mergeResolvedTrack(item, resolved) : item)));
    };

    const resolveTrackIfNeeded = async (track: Track): Promise<Track> => {
        const trackId = getTrackKey(track);
        const artist = getTrackArtist(track);
        const album = getTrackAlbumName(track);
        const hasCover = Boolean(getTrackCover(track));
        const needsResolve = !track.preview_url || !hasCover || artist === UNKNOWN_ARTIST;

        if (!needsResolve || resolveFailedTrackIds[trackId]) {
            return track;
        }

        setResolvingTrackId(trackId);
        try {
            const resolved = await resolveImportedTrack({ name: track.name, artist, album: album ?? undefined });
            const merged = mergeResolvedTrack(track, resolved);
            applyResolvedTrack(track, merged);

            if (!merged.preview_url) {
                setResolveFailedTrackIds((prev) => ({ ...prev, [trackId]: true }));
            }

            return merged;
        } catch (resolveError) {
            if (process.env.NODE_ENV === "development") {
                console.debug("[import] resolveTrackIfNeeded failed:", resolveError);
            }
            setResolveFailedTrackIds((prev) => ({ ...prev, [trackId]: true }));
            return track;
        } finally {
            setResolvingTrackId((current) => (current === trackId ? null : current));
        }
    };

    const resolveTrackSilently = async (track: Track, generationId: number): Promise<void> => {
        const trackId = getTrackKey(track);
        const artist = getTrackArtist(track);
        const album = getTrackAlbumName(track);
        const hasCover = Boolean(getTrackCover(track));
        const needsResolve = !hasCover || artist === UNKNOWN_ARTIST;

        if (!needsResolve || resolveFailedTrackIds[trackId]) {
            return;
        }

        try {
            const resolved = await resolveImportedTrack({ name: track.name, artist, album: album ?? undefined });
            if (generationId !== importGenerationRef.current) {
                return;
            }
            const merged = mergeResolvedTrack(track, resolved);
            applyResolvedTrack(track, merged);
            if (!getTrackCover(merged) && getTrackArtist(merged) === UNKNOWN_ARTIST) {
                setResolveFailedTrackIds((prev) => ({ ...prev, [trackId]: true }));
            }
        } catch (resolveError) {
            if (process.env.NODE_ENV === "development") {
                console.debug("[import] resolveTrackSilently failed:", resolveError);
            }
            if (generationId !== importGenerationRef.current) {
                return;
            }
            setResolveFailedTrackIds((prev) => ({ ...prev, [trackId]: true }));
        }
    };

    const hydrateImportedMetadata = async (importedTracks: Track[], generationId: number): Promise<void> => {
        const candidates = importedTracks
            .filter((track) => !getTrackCover(track) || !track.preview_url || getTrackArtist(track) === UNKNOWN_ARTIST);

        if (candidates.length === 0) {
            return;
        }

        const queue = [...candidates];
        const workerCount = Math.min(4, queue.length);
        const workers = Array.from({ length: workerCount }, async () => {
            while (queue.length > 0) {
                if (generationId !== importGenerationRef.current) {
                    return;
                }
                const nextTrack = queue.shift();
                if (!nextTrack) {
                    return;
                }
                await resolveTrackSilently(nextTrack, generationId);
            }
        });
        await Promise.all(workers);
    };

    const handleImport = async () => {
        if (!inputUrl) return;
        const generationId = importGenerationRef.current + 1;
        importGenerationRef.current = generationId;

        closeYoutubeFallback();
        stopAudio();
        setIsLoading(true);
        setError(null);
        setTracks([]);
        setProfile(null);
        setRecommendations([]);
        setRecommendationExcludeIds([]);
        setIsRefreshingRecommendations(false);
        setResolvingTrackId(null);
        setResolveFailedTrackIds({});

        try {
            const data = await importPlaylist(inputUrl, {
                enrichMetadata: false,
                enrichLimit: 0,
            });
            if (data.tracks) {
                setTracks(data.tracks);
                void hydrateImportedMetadata(data.tracks, generationId);
            }
        } catch (importError) {
            if (process.env.NODE_ENV === "development") {
                console.debug("[import] handleImport failed:", importError);
            }
            if (isLikelyNetworkLoadError(importError)) {
                setError("서버에 연결하지 못했습니다. 백엔드(8000) 실행/CORS 설정을 확인해 주세요.");
            } else {
                setError("Failed to import playlist. Please check the URL and try again.");
            }
        } finally {
            setIsLoading(false);
        }
    };

    const handleAnalyze = async () => {
        if (tracks.length === 0) return;

        setIsAnalyzing(true);
        setError(null);

        try {
            const excludeIds: string[] = [];
            const result = await analyzeAndRecommend(tracks, excludeIds);
            const uniqueRecommendations = dedupeRecommendations(result.recommendations ?? []);
            const visibleRecommendations = uniqueRecommendations.slice(0, RECOMMENDATION_BATCH_SIZE);
            setProfile(result.profile);
            setRecommendations(uniqueRecommendations);
            setRecommendationExcludeIds(appendRecommendationExcludeTokens(excludeIds, visibleRecommendations));
        } catch (analysisError) {
            if (process.env.NODE_ENV === "development") {
                console.debug("[import] handleAnalyze failed:", analysisError);
            }
            if (isLikelyNetworkLoadError(analysisError)) {
                setError("분석 서버에 연결하지 못했습니다. 백엔드(8000)가 실행 중인지 확인해 주세요.");
            } else {
                setError("Failed to analyze tracks. Please try again.");
            }
        } finally {
            setIsAnalyzing(false);
        }
    };

    const handleRefreshRecommendations = async () => {
        if (tracks.length === 0 || isRefreshingRecommendations || isAnalyzing) return;

        setIsRefreshingRecommendations(true);
        setError(null);

        try {
            const result = await analyzeAndRecommend(tracks, recommendationExcludeIds);
            const uniqueRecommendations = dedupeRecommendations(result.recommendations ?? []);
            const visibleRecommendations = uniqueRecommendations.slice(0, RECOMMENDATION_BATCH_SIZE);

            if (visibleRecommendations.length === 0) {
                setError("새로고침할 추천 곡을 더 찾지 못했습니다. 잠시 후 다시 시도해 주세요.");
                return;
            }

            setProfile(result.profile);
            setRecommendations(uniqueRecommendations);
            setRecommendationExcludeIds((prev) => appendRecommendationExcludeTokens(prev, visibleRecommendations));
        } catch (refreshError) {
            if (process.env.NODE_ENV === "development") {
                console.debug("[import] handleRefreshRecommendations failed:", refreshError);
            }
            if (isLikelyNetworkLoadError(refreshError)) {
                setError("추천 새로고침 중 서버 연결에 실패했습니다. 백엔드(8000)를 확인해 주세요.");
            } else {
                setError("추천 새로고침에 실패했습니다. 다시 시도해 주세요.");
            }
        } finally {
            setIsRefreshingRecommendations(false);
        }
    };

    const handlePlayTrack = async (track: Track) => {
        const initialTrackId = getTrackKey(track);
        if (playingTrackId === initialTrackId) {
            stopAudio();
            return;
        }

        const playableTrack = await resolveTrackIfNeeded(track);
        const previewUrl = playableTrack.preview_url;
        const currentTrackId = getTrackKey(playableTrack);

        if (!previewUrl) {
            const youtubeQuery = `${playableTrack.name} ${getTrackArtist(playableTrack)} official audio`;
            try {
                const result = await getYoutubeVideo(youtubeQuery);
                if (result.videoId) {
                    stopAudio();
                    setFallbackYoutubeVideoId(result.videoId);
                    setFallbackYoutubeTitle(`${playableTrack.name} - ${getTrackArtist(playableTrack)}`);
                    setError("미리듣기 소스가 없어 YouTube 대체 재생으로 전환했습니다.");
                    return;
                }
            } catch (youtubeError) {
                if (process.env.NODE_ENV === "development") {
                    console.debug("[import] youtube fallback failed:", youtubeError);
                }
            }

            const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(youtubeQuery)}`;
            window.open(searchUrl, "_blank", "noopener,noreferrer");
            setError("미리듣기 URL이 없어 YouTube 검색 결과를 새 탭으로 열었습니다.");
            return;
        }

        if (audio) {
            audio.pause();
            audio.src = "";
        }
        closeYoutubeFallback();

        const newAudio = new Audio(previewUrl);
        newAudio.volume = previewVolume;
        try {
            await newAudio.play();
            newAudio.onended = () => {
                setPlayingTrackId(null);
                setAudio(null);
            };
            setAudio(newAudio);
            setPlayingTrackId(currentTrackId);
            setError(null);
        } catch (playError) {
            if (process.env.NODE_ENV === "development") {
                console.debug("[import] audio play failed:", playError);
            }
            if (isLikelyNetworkLoadError(playError)) {
                setError("미리듣기 오디오 로드에 실패했습니다. 네트워크 또는 원본 미리듣기 URL 상태를 확인해 주세요.");
            } else {
                setError("브라우저 재생이 차단되었거나 미리듣기 URL이 만료되었습니다.");
            }
        }
    };

    return (
        <div className="page-shell page-enter flex min-h-screen flex-col gap-6 bg-[var(--canvas)] px-4 py-5 text-[var(--text-main)] sm:px-6 lg:px-9 lg:py-7">
            {fallbackYoutubeVideoId && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(18,26,48,0.72)] p-4">
                    <div className="w-full max-w-3xl rounded-2xl border border-[var(--line)] bg-[var(--surface)] shadow-2xl">
                        <div className="flex items-center justify-between border-b border-[var(--line)] px-4 py-3">
                            <div className="min-w-0">
                                <p className="line-clamp-1 text-sm font-semibold text-[var(--text-main)]">YouTube Fallback Playback</p>
                                {fallbackYoutubeTitle && (
                                    <p className="line-clamp-1 text-xs text-[var(--text-sub)]">{fallbackYoutubeTitle}</p>
                                )}
                            </div>
                            <button
                                type="button"
                                onClick={closeYoutubeFallback}
                                className="rounded-md border border-[var(--line)] p-2 text-[var(--text-sub)] hover:text-[var(--text-main)]"
                                aria-label="Close YouTube fallback player"
                            >
                                <X size={16} />
                            </button>
                        </div>
                        <div className="aspect-video w-full overflow-hidden rounded-b-2xl">
                            <iframe
                                className="h-full w-full"
                                src={`https://www.youtube.com/embed/${fallbackYoutubeVideoId}?autoplay=1&rel=0`}
                                title="YouTube fallback player"
                                allow="autoplay; encrypted-media; picture-in-picture"
                                allowFullScreen
                            />
                        </div>
                    </div>
                </div>
            )}
            <header className="glass-panel mx-auto flex w-full max-w-5xl flex-col gap-6 p-5 lg:p-6">
                <div className="flex flex-col gap-2 text-center md:text-left">
                    <p className="kicker mx-auto md:mx-0">Import Lab</p>
                    <h1 className="font-display text-3xl tracking-tight text-[var(--text-main)] sm:text-4xl">
                        Import Playlist
                    </h1>
                    <p className="text-sm text-[var(--text-sub)]">
                        Paste a URL from Spotify, Apple Music, or YouTube to analyze its sonic DNA.
                    </p>
                </div>

                <div className="flex flex-col gap-4">
                    <div className="flex h-auto flex-col gap-3 sm:h-14 sm:flex-row">
                        <div className="flex flex-1 items-center gap-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 transition-colors focus-within:border-[var(--accent)] sm:px-5">
                            <LinkIcon className="text-[var(--text-sub)]" size={20} />
                            <input
                                type="text"
                                placeholder="https://open.spotify.com/playlist/..."
                                className="flex-1 border-none bg-transparent text-sm text-[var(--text-main)] placeholder:text-[var(--text-muted)] outline-none"
                                value={inputUrl}
                                onChange={(event) => setInputUrl(event.target.value)}
                                onKeyDown={(event) => event.key === "Enter" && handleImport()}
                            />
                        </div>
                        <button
                            onClick={handleImport}
                            disabled={isLoading}
                            className="flex min-w-[140px] items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-8 py-3 text-sm font-semibold text-white shadow-[var(--shadow-card)] transition-colors hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-50"
                        >
                            {isLoading ? <Loader2 size={18} className="animate-spin" /> : <Zap size={18} fill="currentColor" />}
                            {isLoading ? "Importing..." : "Import"}
                        </button>
                    </div>

                    {error && <div className="px-2 text-xs text-[var(--error)]">{error}</div>}

                    <div className="flex items-center gap-4 text-xs">
                        <span className="text-[var(--text-sub)]">Supported:</span>
                        <div className="flex flex-wrap gap-2">
                            <PlatformBadge name="Spotify" color="text-[#1DB954]" bg="bg-[#1DB954]/10" />
                            <PlatformBadge name="Apple Music" color="text-[var(--accent)]" bg="bg-[var(--accent)]/10" />
                            <PlatformBadge name="YouTube" color="text-[#FF0000]" bg="bg-[#FF0000]/10" />
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-sub)]">
                        <span>No import cap. Large playlists load progressively.</span>
                    </div>
                </div>
            </header>

            <div className="mx-auto mt-1 grid h-full w-full max-w-7xl grid-cols-1 gap-6 lg:grid-cols-3">
                <section className="soft-panel lg:col-span-2 flex min-h-[400px] flex-col gap-6 p-4 sm:p-6">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-center gap-3">
                            <h2 className="text-base font-semibold text-[var(--text-main)]">Imported Tracks</h2>
                            <span className="rounded-full bg-[var(--accent)]/10 px-2 py-0.5 text-[10px] font-medium text-[var(--accent)]">
                                {tracks.length} tracks
                            </span>
                        </div>
                        {tracks.length > 0 && (
                            <button
                                onClick={handleAnalyze}
                                disabled={isAnalyzing}
                                className="flex items-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-50"
                            >
                                {isAnalyzing ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                                {isAnalyzing ? "Analyzing..." : "Analyze Playlist"}
                            </button>
                        )}
                    </div>

                    <div className="scrollbar-thin flex max-h-[600px] flex-col gap-2 overflow-y-auto pr-2">
                        {tracks.length === 0 && !isLoading ? (
                            <div className="flex flex-col items-center justify-center gap-2 py-20 text-[var(--text-sub)]">
                                <Music size={40} strokeWidth={1} />
                                <p className="text-sm">No tracks imported yet.</p>
                            </div>
                        ) : (
                            tracks.map((track, idx) => {
                                const trackId = getTrackKey(track);
                                const isPlaying = playingTrackId === trackId;
                                const isResolving = resolvingTrackId === trackId;
                                return (
                                    <TrackRow
                                        key={`import-track-${trackId}-${idx}`}
                                        track={track}
                                        isPlaying={isPlaying}
                                        isResolving={isResolving}
                                        volume={previewVolume}
                                        onVolumeChange={handlePreviewVolumeChange}
                                        onToggleMute={handleToggleMute}
                                        onPlay={(rowTrack) => {
                                            void handlePlayTrack(rowTrack);
                                        }}
                                    />
                                );
                            })
                        )}
                    </div>
                </section>

                <section
                    className={`glass-panel sticky top-6 flex h-fit flex-col gap-6 p-6 ${!profile && recommendations.length === 0 ? "opacity-60" : ""
                        }`}
                >
                    <div className="flex flex-col gap-1">
                        <h2 className="text-lg font-semibold text-[var(--text-main)]">Analysis Results</h2>
                        <p className="text-xs text-[var(--text-sub)]">Based on your playlist sonic profile</p>
                    </div>

                    {!profile && recommendations.length === 0 ? (
                        <div className="flex flex-col items-center justify-center gap-2 py-10 text-[var(--text-sub)]">
                            <BarChart3 size={32} strokeWidth={1} />
                            <p className="text-center text-xs">Import a playlist and click &quot;Analyze&quot;</p>
                        </div>
                    ) : (
                        <>
                            {profile?.top_tags && profile.top_tags.length > 0 && (
                                <div className="flex flex-col gap-3">
                                    <span className="text-[11px] font-bold tracking-widest text-[var(--text-sub)]">TOP GENRES</span>
                                    <div className="flex flex-wrap gap-2">
                                        {profile.top_tags.slice(0, 5).map((tag, idx) => (
                                            <span
                                                key={`tag-${tag.tag}-${idx}`}
                                                className={`rounded-full px-3 py-1.5 text-xs font-medium ${idx === 0
                                                        ? "bg-[var(--accent)]/10 text-[var(--accent)]"
                                                        : idx === 1
                                                            ? "bg-[#22C55E]/10 text-[#22C55E]"
                                                            : "bg-[rgba(108,97,84,0.12)] text-[var(--text-sub)]"
                                                    }`}
                                            >
                                                {tag.tag}
                                            </span>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {profile?.top_artists && profile.top_artists.length > 0 && (
                                <div className="flex flex-col gap-3">
                                    <span className="text-[11px] font-bold tracking-widest text-[var(--text-sub)]">TOP ARTISTS</span>
                                    <div className="flex flex-wrap gap-2">
                                        {profile.top_artists.slice(0, 3).map((artist, idx) => (
                                            <span key={`artist-${artist.name}-${idx}`} className="rounded-full bg-[var(--surface-soft)] px-3 py-1.5 text-xs text-[var(--text-main)]">
                                                {artist.name}
                                            </span>
                                        ))}
                                    </div>
                                </div>
                            )}

                            <div className="h-px w-full bg-[var(--line)]" />

                            {recommendations.length > 0 && (
                                <div className="flex flex-col gap-4">
                                    <div className="flex items-center justify-between gap-3">
                                        <span className="text-[11px] font-bold tracking-widest text-[var(--text-sub)]">RECOMMENDED FOR YOU</span>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                void handleRefreshRecommendations();
                                            }}
                                            disabled={isRefreshingRecommendations || isAnalyzing}
                                            className="flex items-center gap-1.5 rounded-full border border-[var(--line)] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-sub)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
                                        >
                                            {isRefreshingRecommendations ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />}
                                            {isRefreshingRecommendations ? "Refreshing" : "Refresh 5"}
                                        </button>
                                    </div>
                                    <div className="flex max-h-[300px] flex-col gap-2 overflow-y-auto">
                                        {recommendations.slice(0, RECOMMENDATION_BATCH_SIZE).map((track, idx) => {
                                            const trackId = getTrackKey(track);
                                            const isPlaying = playingTrackId === trackId;
                                            const isResolving = resolvingTrackId === trackId;
                                            return (
                                                <TrackRow
                                                    key={`rec-${trackId}-${idx}`}
                                                    track={track}
                                                    isPlaying={isPlaying}
                                                    isResolving={isResolving}
                                                    volume={previewVolume}
                                                    onVolumeChange={handlePreviewVolumeChange}
                                                    onToggleMute={handleToggleMute}
                                                    onPlay={(rowTrack) => {
                                                        void handlePlayTrack(rowTrack);
                                                    }}
                                                    compact
                                                    showTopPick={idx === 0}
                                                />
                                            );
                                        })}
                                    </div>
                                </div>
                            )}

                            <button className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] py-3.5 text-sm font-semibold text-white shadow-[var(--shadow-card)] transition-colors hover:bg-[var(--accent-hover)]">
                                <ArrowRight size={18} />
                                Start Digging with This Vibe
                            </button>
                        </>
                    )}
                </section>
            </div>
        </div>
    );
}

function PlatformBadge({ name, color, bg }: PlatformBadgeProps) {
    return (
        <div className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 ${bg}`}>
            <CheckCircle size={10} className={color} />
            <span className={`text-[11px] font-medium ${color}`}>{name}</span>
        </div>
    );
}
