"use client";

import { useState } from "react";
import { Link as LinkIcon, Zap, Play, Pause, CheckCircle, Music, ArrowRight, Loader2, BarChart3, Sparkles } from "lucide-react";
import { importPlaylist, analyzeAndRecommend, Track, ProfileData } from "@/lib/api";

export default function ImportPage() {
    const [inputUrl, setInputUrl] = useState("");
    const [tracks, setTracks] = useState<Track[]>([]);
    const [isLoading, setIsLoading] = useState(false);
    const [isAnalyzing, setIsAnalyzing] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Analysis Results
    const [profile, setProfile] = useState<ProfileData | null>(null);
    const [recommendations, setRecommendations] = useState<Track[]>([]);

    // Audio playback
    const [playingTrackId, setPlayingTrackId] = useState<string | null>(null);
    const [audio, setAudio] = useState<HTMLAudioElement | null>(null);

    const handleImport = async () => {
        if (!inputUrl) return;

        setIsLoading(true);
        setError(null);
        setTracks([]);
        setProfile(null);
        setRecommendations([]);

        try {
            const data = await importPlaylist(inputUrl);
            if (data.tracks) {
                setTracks(data.tracks);
            }
        } catch (err) {
            console.error(err);
            setError("Failed to import playlist. Please check the URL and try again.");
        } finally {
            setIsLoading(false);
        }
    };

    const handleAnalyze = async () => {
        if (tracks.length === 0) return;

        setIsAnalyzing(true);
        setError(null);

        try {
            const result = await analyzeAndRecommend(tracks);
            setProfile(result.profile);
            setRecommendations(result.recommendations);
        } catch (err) {
            console.error(err);
            setError("Failed to analyze tracks. Please try again.");
        } finally {
            setIsAnalyzing(false);
        }
    };

    const handlePlayTrack = (track: Track) => {
        if (!track.preview_url) return;

        const trackId = track.id || track.name;

        if (playingTrackId === trackId) {
            if (audio) {
                audio.pause();
                audio.src = "";
            }
            setPlayingTrackId(null);
            setAudio(null);
        } else {
            if (audio) {
                audio.pause();
                audio.src = "";
            }
            const newAudio = new Audio(track.preview_url);
            newAudio.play();
            newAudio.onended = () => {
                setPlayingTrackId(null);
                setAudio(null);
            };
            setAudio(newAudio);
            setPlayingTrackId(trackId);
        }
    };

    return (
        <div className="p-10 flex flex-col gap-8 text-white min-h-screen bg-[#0A0A0B]">
            {/* Header */}
            <header className="flex flex-col gap-6 max-w-4xl mx-auto w-full">
                <div className="flex flex-col gap-2 text-center md:text-left">
                    <h1 className="text-4xl font-serif text-[#FFFFFF] tracking-tight">Import Playlist</h1>
                    <p className="text-[#6B6B70] text-sm">
                        Paste a URL from Spotify, Apple Music, or YouTube to analyze its sonic DNA.
                    </p>
                </div>

                {/* Input Section */}
                <div className="flex flex-col gap-4">
                    <div className="flex gap-3 h-14">
                        <div className="flex-1 bg-[#111113] border border-[#2A2A2E] rounded-xl flex items-center px-5 gap-3 focus-within:border-[#FF5C00] transition-colors">
                            <LinkIcon className="text-[#6B6B70]" size={20} />
                            <input
                                type="text"
                                placeholder="https://open.spotify.com/playlist/..."
                                className="bg-transparent border-none outline-none flex-1 text-sm text-white placeholder-[#4A4A4E]"
                                value={inputUrl}
                                onChange={(e) => setInputUrl(e.target.value)}
                                onKeyDown={(e) => e.key === "Enter" && handleImport()}
                            />
                        </div>
                        <button
                            onClick={handleImport}
                            disabled={isLoading}
                            className="bg-[#FF5C00] hover:bg-[#FF7A33] disabled:opacity-50 disabled:cursor-not-allowed text-white px-8 rounded-xl font-semibold text-sm flex items-center gap-2 transition-colors shadow-lg shadow-[#FF5C00]/20 min-w-[140px] justify-center"
                        >
                            {isLoading ? <Loader2 size={18} className="animate-spin" /> : <Zap size={18} fill="currentColor" />}
                            {isLoading ? "Importing..." : "Import"}
                        </button>
                    </div>

                    {error && <div className="text-[#FF4444] text-xs px-2">{error}</div>}

                    {/* Platform Hints */}
                    <div className="flex items-center gap-4 text-xs">
                        <span className="text-[#6B6B70]">Supported:</span>
                        <div className="flex gap-2">
                            <PlatformBadge name="Spotify" color="text-[#1DB954]" bg="bg-[#1DB954]/10" />
                            <PlatformBadge name="Apple Music" color="text-[#FF5C00]" bg="bg-[#FF5C00]/10" />
                            <PlatformBadge name="YouTube" color="text-[#FF0000]" bg="bg-[#FF0000]/10" />
                        </div>
                    </div>
                </div>
            </header>

            {/* Main Content Area (Split View) */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 h-full flex-1 max-w-7xl mx-auto w-full mt-4">
                {/* Left: Imported Tracks */}
                <section className="lg:col-span-2 bg-[#111113] border border-[#1F1F23] rounded-2xl p-6 flex flex-col gap-6 min-h-[400px]">
                    <div className="flex justify-between items-center">
                        <div className="flex items-center gap-3">
                            <h2 className="text-base font-semibold text-white">Imported Tracks</h2>
                            <span className="text-[10px] font-medium bg-[#FF5C00]/10 text-[#FF5C00] px-2 py-0.5 rounded-full">
                                {tracks.length} tracks
                            </span>
                        </div>
                        {tracks.length > 0 && (
                            <button
                                onClick={handleAnalyze}
                                disabled={isAnalyzing}
                                className="flex items-center gap-2 px-4 py-2 bg-[#FF5C00] hover:bg-[#FF7A33] disabled:opacity-50 rounded-lg text-xs font-semibold text-white transition-colors"
                            >
                                {isAnalyzing ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                                {isAnalyzing ? "Analyzing..." : "Analyze Playlist"}
                            </button>
                        )}
                    </div>

                    <div className="flex flex-col gap-2 overflow-y-auto max-h-[600px] pr-2 scrollbar-thin">
                        {tracks.length === 0 && !isLoading ? (
                            <div className="flex flex-col items-center justify-center py-20 text-[#6B6B70] gap-2">
                                <Music size={40} strokeWidth={1} />
                                <p className="text-sm">No tracks imported yet.</p>
                            </div>
                        ) : (
                            tracks.map((track, idx) => {
                                const title = track.name || "Unknown Title";
                                const artist = typeof track.artist === "string" ? track.artist : (track.artist as any)?.name || "Unknown Artist";
                                const trackId = track.id || title;
                                const isPlaying = playingTrackId === trackId;

                                return (
                                    <div
                                        key={`import-track-${trackId}-${idx}`}
                                        className={`flex items-center justify-between p-3 rounded-xl border group transition-all ${isPlaying ? "bg-[#FF5C00]/10 border-[#FF5C00]/30" : "bg-[#1A1A1D] border-transparent hover:border-[#2A2A2E]"
                                            }`}
                                    >
                                        <div className="flex items-center gap-4">
                                            <div
                                                onClick={() => handlePlayTrack(track)}
                                                className={`w-10 h-10 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${isPlaying
                                                        ? "bg-[#FF5C00] text-white"
                                                        : "bg-[#2A2A2E] text-[#6B6B70] group-hover:text-white group-hover:bg-[#FF5C00]"
                                                    } ${!track.preview_url && "opacity-50 cursor-not-allowed"}`}
                                            >
                                                {isPlaying ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
                                            </div>
                                            <div className="flex flex-col">
                                                <span className={`text-sm font-medium line-clamp-1 ${isPlaying ? "text-[#FF5C00]" : "text-white"}`}>{title}</span>
                                                <span className="text-[#6B6B70] text-xs line-clamp-1">{artist}</span>
                                            </div>
                                        </div>

                                        {isPlaying && (
                                            <div className="flex gap-0.5 mr-2">
                                                <span className="w-0.5 h-3 bg-[#FF5C00] rounded-full animate-bounce" style={{ animationDelay: "0ms" }} />
                                                <span className="w-0.5 h-3 bg-[#FF5C00] rounded-full animate-bounce" style={{ animationDelay: "150ms" }} />
                                                <span className="w-0.5 h-3 bg-[#FF5C00] rounded-full animate-bounce" style={{ animationDelay: "300ms" }} />
                                            </div>
                                        )}
                                    </div>
                                );
                            })
                        )}
                    </div>
                </section>

                {/* Right: Analysis Results */}
                <section
                    className={`bg-[#111113] border border-[#1F1F23] rounded-2xl p-6 flex flex-col gap-6 h-fit sticky top-6 ${!profile && recommendations.length === 0 ? "opacity-50" : ""
                        }`}
                >
                    <div className="flex flex-col gap-1">
                        <h2 className="text-lg font-semibold text-white">Analysis Results</h2>
                        <p className="text-[#6B6B70] text-xs">Based on your playlist sonic profile</p>
                    </div>

                    {!profile && recommendations.length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-10 gap-2 text-[#6B6B70]">
                            <BarChart3 size={32} strokeWidth={1} />
                            <p className="text-xs text-center">Import a playlist and click &quot;Analyze&quot;</p>
                        </div>
                    ) : (
                        <>
                            {/* Profile Tags */}
                            {profile?.top_tags && profile.top_tags.length > 0 && (
                                <div className="flex flex-col gap-3">
                                    <span className="text-[11px] font-bold text-[#6B6B70] tracking-widest">TOP GENRES</span>
                                    <div className="flex flex-wrap gap-2">
                                        {profile.top_tags.slice(0, 5).map((tag, idx) => (
                                            <span
                                                key={`tag-${tag.tag}-${idx}`}
                                                className={`px-3 py-1.5 rounded-full text-xs font-medium ${idx === 0
                                                        ? "bg-[#FF5C00]/10 text-[#FF5C00]"
                                                        : idx === 1
                                                            ? "bg-[#22C55E]/10 text-[#22C55E]"
                                                            : "bg-[#8B8B90]/10 text-[#8B8B90]"
                                                    }`}
                                            >
                                                {tag.tag}
                                            </span>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* Top Artists */}
                            {profile?.top_artists && profile.top_artists.length > 0 && (
                                <div className="flex flex-col gap-3">
                                    <span className="text-[11px] font-bold text-[#6B6B70] tracking-widest">TOP ARTISTS</span>
                                    <div className="flex flex-wrap gap-2">
                                        {profile.top_artists.slice(0, 3).map((artist, idx) => (
                                            <span key={`artist-${artist.name}-${idx}`} className="px-3 py-1.5 rounded-full bg-[#1A1A1D] text-xs text-white">
                                                {artist.name}
                                            </span>
                                        ))}
                                    </div>
                                </div>
                            )}

                            <div className="h-px bg-[#1F1F23] w-full" />

                            {/* Recommendations */}
                            {recommendations.length > 0 && (
                                <div className="flex flex-col gap-4">
                                    <span className="text-[11px] font-bold text-[#6B6B70] tracking-widest">RECOMMENDED FOR YOU</span>
                                    <div className="flex flex-col gap-2 max-h-[300px] overflow-y-auto">
                                        {recommendations.slice(0, 5).map((track, idx) => {
                                            const trackId = track.id || track.name;
                                            const isPlaying = playingTrackId === trackId;

                                            return (
                                                <div
                                                    key={`rec-${trackId}-${idx}`}
                                                    className={`flex items-center justify-between p-3 rounded-xl border transition-all ${isPlaying ? "bg-[#FF5C00]/10 border-[#FF5C00]/30" : "bg-[#1A1A1D] border-transparent hover:border-[#2A2A2E]"
                                                        }`}
                                                    onClick={() => handlePlayTrack(track)}
                                                >
                                                    <div className="flex items-center gap-3">
                                                        <div
                                                            className={`w-9 h-9 rounded flex items-center justify-center shadow-sm cursor-pointer transition-colors ${isPlaying ? "bg-[#FF5C00]" : "bg-gradient-to-br from-[#FF5C00] to-[#FF8A4C]"
                                                                } ${!track.preview_url && "opacity-50 cursor-not-allowed"}`}
                                                        >
                                                            {isPlaying ? <Pause size={14} className="text-white" /> : <Music size={14} className="text-white" />}
                                                        </div>
                                                        <div className="flex flex-col">
                                                            <span className={`text-sm font-medium line-clamp-1 ${isPlaying ? "text-[#FF5C00]" : "text-white"}`}>
                                                                {track.name}
                                                            </span>
                                                            <span className="text-[#6B6B70] text-[11px] line-clamp-1">{track.artist}</span>
                                                        </div>
                                                    </div>

                                                    <div className="flex items-center gap-2">
                                                        {isPlaying && (
                                                            <div className="flex gap-0.5">
                                                                <span className="w-0.5 h-3 bg-[#FF5C00] rounded-full animate-bounce" style={{ animationDelay: "0ms" }} />
                                                                <span className="w-0.5 h-3 bg-[#FF5C00] rounded-full animate-bounce" style={{ animationDelay: "150ms" }} />
                                                                <span className="w-0.5 h-3 bg-[#FF5C00] rounded-full animate-bounce" style={{ animationDelay: "300ms" }} />
                                                            </div>
                                                        )}
                                                        {idx === 0 && (
                                                            <span className="text-[10px] font-medium px-2 py-0.5 rounded-full text-[#FF5C00] bg-[#FF5C00]/10">Top Pick</span>
                                                        )}
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}

                            <button className="w-full py-3.5 bg-[#FF5C00] hover:bg-[#FF7A33] rounded-xl text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors shadow-lg shadow-[#FF5C00]/20 mt-2">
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

// --- Components ---

function PlatformBadge({ name, color, bg }: any) {
    return (
        <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full ${bg}`}>
            <CheckCircle size={10} className={color} />
            <span className={`text-[11px] font-medium ${color}`}>{name}</span>
        </div>
    );
}
