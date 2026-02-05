"use client";

import { useEffect, useState } from "react";
import { Play, Pause, TrendingUp, Music2, Disc, Layers, RefreshCw, Search, Loader2, Eye, ArrowRight } from "lucide-react";
import { digArtist, digTrack, Track } from "@/lib/api";
import { useAudioPlayer } from "@/context/AudioPlayerContext";
import Link from "next/link";

export default function Dashboard() {
  const [tracks, setTracks] = useState<Track[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchMode, setSearchMode] = useState<"artist" | "track">("artist");

  // Load initial recommendations on mount
  useEffect(() => {
    loadInitialRecommendations();
  }, []);

  const loadInitialRecommendations = async () => {
    setIsLoading(true);
    try {
      const result = await digArtist("The Weeknd", [], 6);
      setTracks(result.tracks || []);
    } catch (error) {
      console.error("Failed to load recommendations:", error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSearch = async () => {
    if (!searchQuery.trim()) return;

    setIsLoading(true);
    try {
      if (searchMode === "artist") {
        const result = await digArtist(searchQuery, [], 6);
        setTracks(result.tracks || []);
      } else {
        const result = await digTrack(searchQuery, "", [], 6);
        setTracks(result || []);
      }
    } catch (error) {
      console.error("Search failed:", error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleRefresh = () => {
    if (searchQuery) {
      handleSearch();
    } else {
      loadInitialRecommendations();
    }
  };

  return (
    <div className="p-8 lg:p-10 flex flex-col gap-7 text-white min-h-screen bg-[#0A0A0B]">
      {/* Header */}
      <header className="flex justify-between items-center">
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl font-serif text-white tracking-tight">Discover</h1>
          <p className="text-[#6B6B70] text-sm">
            Trace credits, map sonic genes, and own the leif you love.
          </p>
        </div>

        {/* Search + Connect */}
        <div className="flex items-center gap-3">
          <div className="bg-[#111113] border border-[#2A2A2E] rounded-lg px-4 py-2.5 flex items-center gap-3 w-64 focus-within:border-[#FF5C00] transition-colors">
            <Search className="text-[#6B6B70]" size={16} />
            <input
              type="text"
              placeholder="Search artist, track..."
              className="bg-transparent border-none outline-none flex-1 text-sm text-white placeholder-[#4A4A4E]"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSearch()}
            />
          </div>
          <button className="bg-[#FF5C00] hover:bg-[#FF7A33] text-white px-5 py-2.5 rounded-lg text-sm font-semibold transition-colors">
            Connect Spotify
          </button>
        </div>
      </header>

      {/* Metrics Row - 4 Cards */}
      <section className="grid grid-cols-4 gap-4">
        <StatCard label="RARITY SCORE" value="87" sub="+0% from avg" color="text-[#FF5C00]" />
        <StatCard label="TRACKS DISCOVERED" value={String(tracks.length || 324)} sub="+6 this week" color="text-white" />
        <StatCard label="GENRES EXPLORED" value="18" sub="3 new genres" color="text-white" badge="NEW" />
        <StatCard label="ICEBERG DEPTH" value="5/10" sub="Intermediate lvl" color="text-white" />
      </section>

      {/* Main Content: Left (Recommended) + Right (Genre Universe) */}
      <section className="flex gap-6 flex-1">
        {/* Left: Recommended Digs */}
        <div className="flex-1 bg-[#111113] border border-[#1F1F23] rounded-2xl p-6 flex flex-col gap-5">
          <div className="flex justify-between items-center">
            <h2 className="text-sm font-semibold text-[#6B6B70] tracking-wider">Recommended Digs</h2>
            <button
              onClick={handleRefresh}
              disabled={isLoading}
              className="flex items-center gap-2 text-[#FF5C00] text-xs hover:underline disabled:opacity-50"
            >
              Based on last 5 digs
              <RefreshCw size={12} className={isLoading ? "animate-spin" : ""} />
            </button>
          </div>

          {isLoading ? (
            <div className="flex items-center justify-center py-20">
              <Loader2 size={32} className="animate-spin text-[#FF5C00]" />
            </div>
          ) : tracks.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-[#6B6B70] gap-2">
              <Music2 size={40} strokeWidth={1} />
              <p className="text-sm">No tracks yet. Search for an artist to start digging!</p>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {tracks.slice(0, 6).map((track, idx) => (
                <TrackRow key={track.id || idx} track={track} rank={String(idx + 1)} />
              ))}
            </div>
          )}
        </div>

        {/* Right: Genre Universe Preview */}
        <div className="w-80 bg-[#111113] border border-[#1F1F23] rounded-2xl p-6 flex flex-col gap-5">
          <div className="flex justify-between items-center">
            <h2 className="text-sm font-semibold text-[#6B6B70] tracking-wider">Genre Universe</h2>
            <Link href="/genre" className="text-[#FF5C00] text-xs hover:underline flex items-center gap-1">
              Explore
              <ArrowRight size={12} />
            </Link>
          </div>

          {/* Genre Map Preview */}
          <div className="flex-1 relative bg-gradient-radial from-[#1A1A1D] to-[#0A0A0B] rounded-xl overflow-hidden min-h-[280px]">
            {/* Center Node */}
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-10">
              <div className="w-16 h-16 rounded-full bg-[#FF5C00] shadow-[0_0_30px_rgba(255,92,0,0.4)] flex items-center justify-center">
                <span className="text-white text-[10px] font-bold">Synthpop</span>
              </div>
            </div>

            {/* Orbiting Nodes */}
            <div className="absolute top-[20%] left-[25%]">
              <div className="w-10 h-10 rounded-full bg-[#22C55E]/20 border border-[#22C55E]/40 flex items-center justify-center">
                <span className="text-[#22C55E] text-[8px]">Electro</span>
              </div>
            </div>
            <div className="absolute top-[25%] right-[20%]">
              <div className="w-8 h-8 rounded-full bg-[#6B6B70]/20 border border-[#6B6B70]/40 flex items-center justify-center">
                <span className="text-[#6B6B70] text-[7px]">Wave</span>
              </div>
            </div>
            <div className="absolute bottom-[30%] left-[15%]">
              <div className="w-9 h-9 rounded-full bg-[#FF5C00]/20 border border-[#FF5C00]/40 flex items-center justify-center">
                <span className="text-[#FF5C00] text-[8px]">Retro</span>
              </div>
            </div>
            <div className="absolute bottom-[20%] right-[25%]">
              <div className="w-7 h-7 rounded-full bg-[#3B82F6]/20 border border-[#3B82F6]/40 flex items-center justify-center">
                <span className="text-[#3B82F6] text-[7px]">Indie</span>
              </div>
            </div>

            {/* Connection Lines */}
            <svg className="absolute inset-0 w-full h-full pointer-events-none opacity-30">
              <line x1="50%" y1="50%" x2="25%" y2="20%" stroke="#FF5C00" strokeWidth="1" />
              <line x1="50%" y1="50%" x2="80%" y2="25%" stroke="#FF5C00" strokeWidth="1" />
              <line x1="50%" y1="50%" x2="15%" y2="70%" stroke="#FF5C00" strokeWidth="1" />
              <line x1="50%" y1="50%" x2="75%" y2="80%" stroke="#FF5C00" strokeWidth="1" />
            </svg>
          </div>

          <Link
            href="/genre"
            className="w-full py-3 bg-[#1A1A1D] hover:bg-[#2A2A2E] border border-[#2A2A2E] rounded-xl text-white text-xs font-semibold transition-colors flex items-center justify-center gap-2"
          >
            <Eye size={14} />
            View Full Map
          </Link>
        </div>
      </section>
    </div>
  );
}

// --- Components ---

function StatCard({ label, value, sub, color, badge }: { label: string; value: string; sub: string; color: string; badge?: string }) {
  return (
    <div className="bg-[#111113] border border-[#1F1F23] p-5 rounded-xl flex flex-col gap-4 hover:border-[#2A2A2E] transition-colors">
      <div className="flex justify-between items-start">
        <span className="text-[10px] font-semibold text-[#6B6B70] tracking-widest uppercase">{label}</span>
        {badge && (
          <span className="text-[9px] font-bold text-[#22C55E] bg-[#22C55E]/10 px-2 py-0.5 rounded-full">{badge}</span>
        )}
      </div>
      <div>
        <div className={`text-3xl font-mono font-bold ${color}`}>{value}</div>
        <div className="text-[#6B6B70] text-xs mt-1">{sub}</div>
      </div>
    </div>
  );
}

function TrackRow({ track, rank }: { track: Track; rank: string }) {
  const { currentTrack, isPlaying, play, pause, resume } = useAudioPlayer();

  const isCurrentTrack = currentTrack?.name === track.name && currentTrack?.artist === track.artist;
  const isThisPlaying = isCurrentTrack && isPlaying;

  const handlePlay = () => {
    if (!track.preview_url) return;

    if (isCurrentTrack) {
      if (isPlaying) {
        pause();
      } else {
        resume();
      }
    } else {
      play({
        id: track.id,
        name: track.name,
        artist: track.artist,
        preview_url: track.preview_url,
        album_cover_url: track.album_cover_url || track.image,
      });
    }
  };

  return (
    <div
      className={`flex items-center justify-between p-4 rounded-xl transition-all cursor-pointer border ${isCurrentTrack
          ? "bg-[#FF5C00]/10 border-[#FF5C00]/30"
          : "bg-[#1A1A1D] hover:bg-[#202023] border-transparent hover:border-[#2A2A2E]"
        }`}
      onClick={handlePlay}
    >
      <div className="flex items-center gap-4">
        {/* Rank */}
        <span className={`font-mono text-sm w-5 ${isCurrentTrack ? "text-[#FF5C00]" : "text-[#6B6B70]"}`}>{rank}</span>

        {/* Track Info */}
        <div className="flex flex-col">
          <span className={`text-sm font-medium ${isCurrentTrack ? "text-[#FF5C00]" : "text-white"}`}>{track.name}</span>
          <span className="text-[#6B6B70] text-xs">{track.artist}</span>
        </div>
      </div>

      <div className="flex items-center gap-4">
        {/* Playing Animation */}
        {isThisPlaying && (
          <div className="flex gap-0.5">
            <span className="w-0.5 h-3 bg-[#FF5C00] rounded-full animate-bounce" style={{ animationDelay: "0ms" }} />
            <span className="w-0.5 h-3 bg-[#FF5C00] rounded-full animate-bounce" style={{ animationDelay: "150ms" }} />
            <span className="w-0.5 h-3 bg-[#FF5C00] rounded-full animate-bounce" style={{ animationDelay: "300ms" }} />
          </div>
        )}

        {/* Tags (if available) */}
        {track.similarity && (
          <span className="text-[10px] text-[#6B6B70] bg-[#1A1A1D] px-2 py-1 rounded-full">
            {Math.round(track.similarity * 100)}% match
          </span>
        )}

        {/* Duration placeholder */}
        <span className="text-[#6B6B70] text-xs font-mono">
          {isThisPlaying ? (
            <Pause size={14} className="text-[#FF5C00]" />
          ) : (
            <Play size={14} className={track.preview_url ? "text-[#6B6B70]" : "text-[#3A3A3E]"} />
          )}
        </span>
      </div>
    </div>
  );
}
