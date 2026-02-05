"use client";

import { useEffect, useState } from "react";
import { RefreshCw, User, Gem, Activity, Zap, Mic2, Disc, Play, Pause, Loader2 } from "lucide-react";
import { digArtist, Track } from "@/lib/api";

// Note: My Taste page currently shows mock profile data
// TODO: Implement user profile storage and retrieval from backend

interface UserProfile {
    level: number;
    rarityScore: number;
    icebergDepth: number;
    topArtists: { name: string; playCount: number }[];
    topTags: string[];
    sonicTraits: { label: string; value: number; color: string }[];
}

const mockProfile: UserProfile = {
    level: 5,
    rarityScore: 87,
    icebergDepth: 5,
    topArtists: [
        { name: "The Weeknd", playCount: 156 },
        { name: "Dua Lipa", playCount: 98 },
        { name: "Daft Punk", playCount: 87 },
        { name: "Tame Impala", playCount: 72 },
    ],
    topTags: ["Synthpop", "Indie Rock", "Neo-Psychedelic", "Dream Pop"],
    sonicTraits: [
        { label: "High Energy", value: 78, color: "#22C55E" },
        { label: "Danceability", value: 62, color: "#FF5C00" },
        { label: "Acousticness", value: 15, color: "#8B8B90" },
    ],
};

export default function MyTastePage() {
    const [profile] = useState<UserProfile>(mockProfile);
    const [recentTracks, setRecentTracks] = useState<Track[]>([]);
    const [isLoading, setIsLoading] = useState(false);
    const [playingTrackId, setPlayingTrackId] = useState<string | null>(null);
    const [audio, setAudio] = useState<HTMLAudioElement | null>(null);

    useEffect(() => {
        loadRecentTracks();
    }, []);

    useEffect(() => {
        return () => {
            if (audio) {
                audio.pause();
                audio.src = "";
            }
        };
    }, [audio]);

    const handlePlayTrack = (track: Track) => {
        if (!track.preview_url) return;
        const trackId = track.id || track.name;
        if (playingTrackId === trackId) {
            if (audio) { audio.pause(); audio.src = ""; }
            setPlayingTrackId(null);
            setAudio(null);
        } else {
            if (audio) { audio.pause(); audio.src = ""; }
            const newAudio = new Audio(track.preview_url);
            newAudio.play();
            newAudio.onended = () => { setPlayingTrackId(null); setAudio(null); };
            setAudio(newAudio);
            setPlayingTrackId(trackId);
        }
    };

    const loadRecentTracks = async () => {
        setIsLoading(true);
        try {
            // Load tracks based on top artist
            const result = await digArtist(profile.topArtists[0]?.name || "The Weeknd", [], 5);
            setRecentTracks(result.tracks || []);
        } catch (error) {
            console.error("Failed to load recent tracks:", error);
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className="p-10 flex flex-col gap-8 text-white min-h-screen bg-[#0A0A0B]">
            {/* Header */}
            <header className="flex justify-between items-end">
                <div className="flex flex-col gap-2">
                    <h1 className="text-4xl font-serif text-[#FFFFFF]">My Taste</h1>
                    <p className="text-[#6B6B70] text-sm">Your musical DNA based on your digging history.</p>
                </div>
                <button
                    onClick={loadRecentTracks}
                    disabled={isLoading}
                    className="flex items-center gap-2 px-4 py-2 bg-transparent border border-[#2A2A2E] rounded-lg text-xs text-[#8B8B90] hover:text-white hover:border-[#3A3A3E] transition-colors disabled:opacity-50"
                >
                    <RefreshCw size={14} className={isLoading ? "animate-spin" : ""} />
                    <span>Refresh</span>
                </button>
            </header>

            {/* Main Content Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 h-full flex-1">
                {/* Left Column: Profile Card */}
                <section className="col-span-1 bg-[#111113] border border-[#1F1F23] rounded-2xl p-7 flex flex-col gap-8 h-fit">
                    <div className="flex items-center gap-4">
                        <div className="w-16 h-16 rounded-full bg-gradient-to-br from-[#FF5C00] to-[#FF8A4C] p-0.5">
                            <div className="w-full h-full rounded-full bg-[#111113] flex items-center justify-center relative overflow-hidden">
                                <User size={32} className="text-[#FF5C00]" />
                            </div>
                        </div>
                        <div className="flex flex-col gap-1">
                            <h2 className="text-lg font-bold text-white">Music Explorer</h2>
                            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#FF5C00]/10 w-fit">
                                <Gem size={12} className="text-[#FF5C00]" />
                                <span className="text-[11px] font-medium text-[#FF5C00]">Level {profile.level} Digger</span>
                            </div>
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        <ScoreCard value={String(profile.rarityScore)} label="Rarity Score" color="text-[#FF5C00]" />
                        <ScoreCard value={String(profile.icebergDepth)} label="Iceberg Depth" color="text-[#22C55E]" />
                    </div>

                    <div className="p-4 rounded-xl bg-[#1A1A1D] border border-[#2A2A2E]">
                        <div className="flex justify-between items-center mb-4">
                            <span className="text-xs font-semibold text-[#6B6B70]">FAVORITE TAGS</span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                            {profile.topTags.map((tag) => (
                                <span key={tag} className="px-3 py-1.5 bg-[#111113] border border-[#2A2A2E] rounded-full text-xs text-[#8B8B90]">
                                    #{tag}
                                </span>
                            ))}
                        </div>
                    </div>
                </section>

                {/* Right Column: Detailed Stats */}
                <div className="col-span-1 lg:col-span-2 flex flex-col gap-6">
                    {/* Top Row: Artists + Traits */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 h-[340px]">
                        {/* Top Artists Card */}
                        <section className="bg-[#111113] border border-[#1F1F23] rounded-2xl p-6 flex flex-col gap-5">
                            <span className="text-[11px] font-bold text-[#6B6B70] tracking-widest">TOP ARTISTS THIS MONTH</span>
                            <div className="flex flex-col gap-3 flex-1 overflow-y-auto pr-1 custom-scrollbar">
                                {profile.topArtists.map((artist, idx) => (
                                    <ArtistItem
                                        key={artist.name}
                                        rank={String(idx + 1).padStart(2, "0")}
                                        name={artist.name}
                                        isTop={idx === 0}
                                        width={`${Math.max(30, 80 - idx * 15)}%`}
                                    />
                                ))}
                            </div>
                        </section>

                        {/* Sonic Traits Card */}
                        <section className="bg-[#111113] border border-[#1F1F23] rounded-2xl p-6 flex flex-col gap-5">
                            <span className="text-[11px] font-bold text-[#6B6B70] tracking-widest">SONIC TRAITS</span>
                            <div className="flex flex-col justify-between flex-1 py-2">
                                {profile.sonicTraits.map((trait) => (
                                    <TraitBar key={trait.label} label={trait.label} value={trait.value} color={trait.color} />
                                ))}
                            </div>
                        </section>
                    </div>

                    {/* Bottom Row: Recently Dug */}
                    <section className="bg-[#111113] border border-[#1F1F23] rounded-2xl p-6 flex flex-col gap-5 flex-1 md:min-h-[200px]">
                        <div className="flex justify-between items-center">
                            <span className="text-[11px] font-bold text-[#6B6B70] tracking-widest">RECENTLY DUG</span>
                            <button onClick={loadRecentTracks} className="text-[#FF5C00] text-xs hover:underline">
                                View all
                            </button>
                        </div>

                        {isLoading ? (
                            <div className="flex items-center justify-center py-10">
                                <Loader2 size={32} className="animate-spin text-[#FF5C00]" />
                            </div>
                        ) : (
                            <div className="flex gap-4 overflow-x-auto pb-2 scrollbar-hide">
                                {recentTracks.map((track, idx) => (
                                    <AlbumCard key={track.id || idx} track={track} isPlaying={playingTrackId === (track.id || track.name)} onPlay={() => handlePlayTrack(track)} />
                                ))}
                            </div>
                        )}
                    </section>
                </div>
            </div>
        </div>
    );
}

// --- Components ---

function ScoreCard({ value, label, color }: { value: string; label: string; color: string }) {
    return (
        <div className="bg-[#1A1A1D] rounded-xl p-4 flex flex-col items-center justify-center gap-1 border border-transparent hover:border-[#2A2A2E] transition-colors">
            <span className={`text-3xl font-mono font-bold ${color}`}>{value}</span>
            <span className="text-[11px] text-[#6B6B70] uppercase tracking-wide">{label}</span>
        </div>
    );
}

function ArtistItem({ rank, name, isTop, width }: { rank: string; name: string; isTop: boolean; width: string }) {
    return (
        <div className="flex items-center gap-4 p-2">
            <span className={`font-mono text-xs ${isTop ? "text-[#FF5C00]" : "text-[#6B6B70]"}`}>{rank}</span>
            <div className="w-10 h-10 rounded-full bg-[#2A2A2E] flex items-center justify-center flex-shrink-0">
                <User size={16} className="text-[#6B6B70]" />
            </div>
            <div className="flex flex-col gap-2 flex-1">
                <span className="text-sm font-medium text-white">{name}</span>
                <div className="h-1 w-full bg-[#2A2A2E] rounded-full overflow-hidden">
                    <div className={`h-full rounded-full ${isTop ? "bg-[#FF5C00]" : "bg-[#8B8B90]"}`} style={{ width }} />
                </div>
            </div>
        </div>
    );
}

function TraitBar({ label, value, color }: { label: string; value: number; color: string }) {
    const IconMap: Record<string, any> = {
        "High Energy": Zap,
        Danceability: Activity,
        Acousticness: Mic2,
    };
    const Icon = IconMap[label] || Zap;

    return (
        <div className="flex flex-col gap-2">
            <div className="flex justify-between items-center">
                <div className="flex items-center gap-2 text-white text-sm font-medium">
                    <Icon size={14} className="text-[#6B6B70]" />
                    {label}
                </div>
                <span className="font-mono text-sm" style={{ color }}>
                    {value}%
                </span>
            </div>
            <div className="h-1.5 w-full bg-[#2A2A2E] rounded-full overflow-hidden">
                <div className="h-full rounded-full" style={{ width: `${value}%`, backgroundColor: color }} />
            </div>
        </div>
    );
}

function AlbumCard({ track, isPlaying, onPlay }: { track: Track; isPlaying: boolean; onPlay: () => void }) {
    const imageUrl = track.album_cover_url || track.image || "";
    return (
        <div className="flex flex-col gap-3 min-w-[140px] group cursor-pointer" onClick={onPlay}>
            <div
                className={`w-full aspect-square rounded-lg flex items-center justify-center relative overflow-hidden ${isPlaying ? "ring-2 ring-[#FF5C00]" : ""}`}
                style={imageUrl ? { backgroundImage: `url(${imageUrl})`, backgroundSize: "cover" } : { backgroundColor: "#2A2A2E" }}
            >
                {!imageUrl && <Disc size={32} className="text-[#6B6B70]" />}
                <div className={`absolute inset-0 bg-black/40 flex items-center justify-center transition-opacity ${isPlaying ? "opacity-100" : "opacity-0 group-hover:opacity-100"}`}>
                    {isPlaying ? (
                        <div className="flex flex-col items-center gap-1">
                            <Pause fill="white" className="text-white" size={24} />
                            <div className="flex gap-0.5">
                                <span className="w-0.5 h-3 bg-white rounded-full animate-bounce" style={{ animationDelay: "0ms" }} />
                                <span className="w-0.5 h-3 bg-white rounded-full animate-bounce" style={{ animationDelay: "150ms" }} />
                                <span className="w-0.5 h-3 bg-white rounded-full animate-bounce" style={{ animationDelay: "300ms" }} />
                            </div>
                        </div>
                    ) : (
                        <Play fill="white" className="text-white" size={24} />
                    )}
                </div>
            </div>
            <div className="flex flex-col px-1">
                <span className={`text-sm font-medium truncate ${isPlaying ? "text-[#FF5C00]" : "text-white"}`}>{track.name}</span>
                <span className="text-[#6B6B70] text-[11px] truncate">{track.artist}</span>
            </div>
        </div>
    );
}
