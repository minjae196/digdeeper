"use client";

import { useEffect, useState } from "react";
import { Search, ChevronRight, Play, Pause, Users, Disc, Loader2, RefreshCw } from "lucide-react";
import { getGenreMap, getGenreTracks, Track, GenreNode } from "@/lib/api";

export default function GenrePage() {
    const [searchQuery, setSearchQuery] = useState("");
    const [centerGenre, setCenterGenre] = useState("synthwave");
    const [relatedGenres, setRelatedGenres] = useState<GenreNode[]>([]);
    const [tracks, setTracks] = useState<Track[]>([]);
    const [isLoadingMap, setIsLoadingMap] = useState(true);
    const [isLoadingTracks, setIsLoadingTracks] = useState(false);
    const [playingTrackId, setPlayingTrackId] = useState<string | null>(null);
    const [audio, setAudio] = useState<HTMLAudioElement | null>(null);

    useEffect(() => {
        loadGenreMap(centerGenre);
        loadGenreTracks(centerGenre);
    }, []);

    // Cleanup audio on unmount
    useEffect(() => {
        return () => {
            if (audio) {
                audio.pause();
                audio.src = "";
            }
        };
    }, [audio]);

    const loadGenreMap = async (genre: string) => {
        setIsLoadingMap(true);
        try {
            const result = await getGenreMap(genre, 12);
            setCenterGenre(result.center);
            setRelatedGenres(result.related || []);
        } catch (error) {
            console.error("Failed to load genre map:", error);
        } finally {
            setIsLoadingMap(false);
        }
    };

    const loadGenreTracks = async (genre: string) => {
        setIsLoadingTracks(true);
        try {
            const result = await getGenreTracks(genre, [], 6);
            setTracks(result || []);
        } catch (error) {
            console.error("Failed to load genre tracks:", error);
        } finally {
            setIsLoadingTracks(false);
        }
    };

    const handleGenreClick = (genre: string) => {
        setCenterGenre(genre);
        loadGenreMap(genre);
        loadGenreTracks(genre);
    };

    const handleSearch = () => {
        if (!searchQuery.trim()) return;
        handleGenreClick(searchQuery.trim().toLowerCase());
        setSearchQuery("");
    };

    const handlePlayTrack = (track: Track) => {
        if (!track.preview_url) return;

        const trackId = track.id || track.name;

        if (playingTrackId === trackId) {
            // Stop playing
            if (audio) {
                audio.pause();
                audio.src = "";
            }
            setPlayingTrackId(null);
            setAudio(null);
        } else {
            // Stop previous and play new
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

    // Calculate positions for genre bubbles
    const getBubblePosition = (index: number, total: number) => {
        const angle = (index / total) * 2 * Math.PI - Math.PI / 2;
        const radius = 35; // percentage from center
        const x = 50 + radius * Math.cos(angle);
        const y = 50 + radius * Math.sin(angle);
        return { x, y };
    };

    return (
        <div className="p-8 flex flex-col gap-6 text-white h-screen bg-[#0A0A0B]">
            {/* Header */}
            <header className="flex justify-between items-center mb-2">
                <div className="flex flex-col gap-1">
                    <h1 className="text-3xl font-serif text-white">Genre Universe</h1>
                    <p className="text-[#6B6B70] text-sm">Explore the hidden connections between genres.</p>
                </div>

                <div className="bg-[#111113] border border-[#2A2A2E] rounded-lg px-4 py-2 flex items-center gap-3 w-80">
                    <Search className="text-[#6B6B70]" size={16} />
                    <input
                        type="text"
                        placeholder="Search genre..."
                        className="bg-transparent border-none outline-none flex-1 text-sm text-white placeholder-[#4A4A4E]"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                    />
                </div>
            </header>

            {/* Main Content (Map + Detail) */}
            <div className="flex gap-6 h-full flex-1 min-h-0">
                {/* Genre Map Canvas */}
                <div className="flex-1 bg-gradient-radial from-[#1A1A1D] to-[#0A0A0B] border border-[#1F1F23] rounded-2xl relative overflow-hidden">
                    {/* Placeholder Grid */}
                    <div className="absolute inset-0 bg-grid-white/[0.02]" />

                    {isLoadingMap ? (
                        <div className="absolute inset-0 flex items-center justify-center">
                            <Loader2 size={40} className="animate-spin text-[#FF5C00]" />
                        </div>
                    ) : (
                        <>
                            {/* Central Node */}
                            <div
                                className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-20 cursor-pointer"
                                onClick={() => loadGenreTracks(centerGenre)}
                            >
                                <div className="px-8 py-4 bg-[#FF5C00] rounded-full shadow-[0_0_40px_rgba(255,92,0,0.3)] hover:scale-105 transition-transform">
                                    <span className="text-white font-bold text-lg capitalize">{centerGenre}</span>
                                </div>
                            </div>

                            {/* Connected Genre Nodes */}
                            {relatedGenres.slice(0, 10).map((genre, idx) => {
                                const pos = getBubblePosition(idx, Math.min(relatedGenres.length, 10));
                                const colors = [
                                    "bg-[#22C55E]/20 text-[#22C55E] border-[#22C55E]/30",
                                    "bg-[#8B8B90]/20 text-[#8B8B90] border-[#8B8B90]/30",
                                    "bg-[#FF8A4C]/20 text-[#FF8A4C] border-[#FF8A4C]/30",
                                    "bg-[#3B82F6]/20 text-[#3B82F6] border-[#3B82F6]/30",
                                ];
                                const colorClass = colors[idx % colors.length];

                                return (
                                    <div
                                        key={`genre-${genre.name}-${idx}`}
                                        className={`absolute px-4 py-2 rounded-full border cursor-pointer hover:scale-110 transition-transform z-10 ${colorClass}`}
                                        style={{ left: `${pos.x}%`, top: `${pos.y}%`, transform: "translate(-50%, -50%)" }}
                                        onClick={() => handleGenreClick(genre.name)}
                                    >
                                        <span className="text-xs font-medium capitalize">{genre.name}</span>
                                    </div>
                                );
                            })}

                            {/* Connection Lines (SVG) */}
                            <svg className="absolute inset-0 w-full h-full pointer-events-none opacity-20">
                                {relatedGenres.slice(0, 10).map((genre, idx) => {
                                    const pos = getBubblePosition(idx, Math.min(relatedGenres.length, 10));
                                    return (
                                        <line
                                            key={`line-${genre.name}-${idx}`}
                                            x1="50%"
                                            y1="50%"
                                            x2={`${pos.x}%`}
                                            y2={`${pos.y}%`}
                                            stroke="white"
                                            strokeWidth="1"
                                        />
                                    );
                                })}
                            </svg>
                        </>
                    )}
                </div>

                {/* Right Detail Panel */}
                <div className="w-80 bg-[#111113] border border-[#1F1F23] rounded-2xl p-6 flex flex-col gap-6 h-full overflow-y-auto">
                    <div className="flex flex-col gap-2">
                        <h2 className="text-2xl font-bold text-white capitalize">{centerGenre}</h2>
                        <p className="text-[#6B6B70] text-xs leading-relaxed">
                            Explore top tracks and related genres in the {centerGenre} universe.
                        </p>
                    </div>

                    <div className="flex gap-3">
                        <div className="flex-1 bg-[#1A1A1D] rounded-lg p-3 flex flex-col gap-1 items-center">
                            <span className="text-white font-mono font-bold text-lg">{relatedGenres.length}</span>
                            <span className="text-[#6B6B70] text-[10px] flex items-center gap-1">
                                <Disc size={10} /> Related
                            </span>
                        </div>
                        <div className="flex-1 bg-[#1A1A1D] rounded-lg p-3 flex flex-col gap-1 items-center">
                            <span className="text-white font-mono font-bold text-lg">{tracks.length}</span>
                            <span className="text-[#6B6B70] text-[10px] flex items-center gap-1">
                                <Users size={10} /> Tracks
                            </span>
                        </div>
                    </div>

                    <div className="flex flex-col gap-3">
                        <div className="flex justify-between items-center">
                            <span className="text-[11px] font-bold text-[#6B6B70] tracking-widest">TOP TRACKS</span>
                            <button
                                onClick={() => loadGenreTracks(centerGenre)}
                                disabled={isLoadingTracks}
                                className="text-[#FF5C00] hover:underline disabled:opacity-50"
                            >
                                <RefreshCw size={12} className={isLoadingTracks ? "animate-spin" : ""} />
                            </button>
                        </div>

                        {isLoadingTracks ? (
                            <div className="flex items-center justify-center py-10">
                                <Loader2 size={24} className="animate-spin text-[#FF5C00]" />
                            </div>
                        ) : (
                            <div className="flex flex-col gap-2">
                                {tracks.map((track, idx) => {
                                    const trackId = track.id || track.name;
                                    const isPlaying = playingTrackId === trackId;

                                    return (
                                        <div
                                            key={`track-${trackId}-${idx}`}
                                            className={`flex items-center justify-between p-3 rounded-lg group cursor-pointer border transition-all ${isPlaying
                                                    ? "bg-[#FF5C00]/10 border-[#FF5C00]/30"
                                                    : "bg-[#1A1A1D] hover:bg-[#202023] border-transparent hover:border-[#2A2A2E]"
                                                }`}
                                            onClick={() => handlePlayTrack(track)}
                                        >
                                            <div className="flex items-center gap-3">
                                                <div
                                                    className={`w-9 h-9 rounded flex items-center justify-center transition-colors cursor-pointer ${isPlaying
                                                            ? "bg-[#FF5C00] text-white"
                                                            : "bg-[#2A2A2E] group-hover:bg-[#FF5C00] group-hover:text-white text-[#6B6B70]"
                                                        } ${!track.preview_url && "opacity-50 cursor-not-allowed"}`}
                                                >
                                                    {isPlaying ? <Pause size={14} fill="currentColor" /> : <Play size={14} fill="currentColor" />}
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
                                                <ChevronRight
                                                    size={14}
                                                    className={`transition-opacity ${isPlaying ? "opacity-100 text-[#FF5C00]" : "text-[#6B6B70] opacity-0 group-hover:opacity-100"}`}
                                                />
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>

                    <button
                        onClick={() => loadGenreTracks(centerGenre)}
                        className="mt-auto w-full py-3 bg-[#1A1A1D] hover:bg-[#2A2A2E] border border-[#2A2A2E] rounded-xl text-white text-xs font-semibold transition-colors"
                    >
                        Explore More {centerGenre} Tracks
                    </button>
                </div>
            </div>
        </div>
    );
}
