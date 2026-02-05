"use client";

import { useEffect, useState } from "react";
import { Play, Pause, TrendingUp, Music2, Disc, Layers, RefreshCw, Search, Loader2 } from "lucide-react";
import { digArtist, digTrack, Track } from "@/lib/api";
import { useAudioPlayer, CurrentTrack } from "@/context/AudioPlayerContext";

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
    <div className="p-10 flex flex-col gap-8 text-white min-h-screen">
      {/* Header */}
      <header className="flex justify-between items-end">
        <div className="flex flex-col gap-2">
          <h1 className="text-4xl font-serif text-[#FFFFFF]">Discover</h1>
          <p className="text-[#6B6B70] text-sm">
            Find new music based on artists and tracks you love.
          </p>
        </div>
      </header>

      {/* Search Section */}
      <section className="flex flex-col gap-4">
        <div className="flex gap-3">
          {/* Mode Toggle */}
          <div className="flex bg-[#111113] rounded-lg border border-[#1F1F23] p-1">
            <button
              onClick={() => setSearchMode("artist")}
              className={`px-4 py-2 rounded-md text-xs font-medium transition-colors ${searchMode === "artist" ? "bg-[#FF5C00] text-white" : "text-[#6B6B70] hover:text-white"
                }`}
            >
              Artist
            </button>
            <button
              onClick={() => setSearchMode("track")}
              className={`px-4 py-2 rounded-md text-xs font-medium transition-colors ${searchMode === "track" ? "bg-[#FF5C00] text-white" : "text-[#6B6B70] hover:text-white"
                }`}
            >
              Track
            </button>
          </div>

          {/* Search Input */}
          <div className="flex-1 bg-[#111113] border border-[#2A2A2E] rounded-xl flex items-center px-5 gap-3 focus-within:border-[#FF5C00] transition-colors">
            <Search className="text-[#6B6B70]" size={18} />
            <input
              type="text"
              placeholder={searchMode === "artist" ? "Search artist name..." : "Search track name..."}
              className="bg-transparent border-none outline-none flex-1 text-sm text-white placeholder-[#4A4A4E]"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSearch()}
            />
          </div>

          <button
            onClick={handleSearch}
            disabled={isLoading}
            className="bg-[#FF5C00] hover:bg-[#FF7A33] disabled:opacity-50 text-white px-6 rounded-xl font-semibold text-sm flex items-center gap-2 transition-colors"
          >
            {isLoading ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />}
            Dig
          </button>
        </div>
      </section>

      {/* Metrics Row */}
      <section className="grid grid-cols-4 gap-4">
        <StatCard icon={TrendingUp} label="Rarity Score" value="87" sub="+12%" color="text-[#FF5C00]" />
        <StatCard icon={Music2} label="Tracks Discovered" value={String(tracks.length)} sub="Now" color="text-white" />
        <StatCard icon={Disc} label="Mode" value={searchMode === "artist" ? "Artist" : "Track"} sub="Active" color="text-white" />
        <StatCard icon={Layers} label="Status" value={isLoading ? "Loading" : "Ready"} sub="API" color="text-white" />
      </section>

      {/* Recommended Tracks */}
      <section className="bg-[#111113] border border-[#1F1F23] rounded-2xl p-6 flex flex-col gap-6">
        <div className="flex justify-between items-center">
          <h2 className="text-xs font-bold text-[#6B6B70] tracking-widest">RECOMMENDED DIGS</h2>
          <button
            onClick={handleRefresh}
            disabled={isLoading}
            className="flex items-center gap-2 text-[#FF5C00] text-xs hover:underline disabled:opacity-50"
          >
            <RefreshCw size={12} className={isLoading ? "animate-spin" : ""} />
            Refresh
          </button>
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 size={32} className="animate-spin text-[#FF5C00]" />
          </div>
        ) : tracks.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-[#6B6B70] gap-2">
            <Music2 size={40} strokeWidth={1} />
            <p className="text-sm">No tracks yet. Search for an artist or track to start digging!</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {tracks.map((track, idx) => (
              <TrackCard key={track.id || idx} track={track} rank={String(idx + 1).padStart(2, "0")} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

// --- Components ---

function StatCard({ icon: Icon, label, value, sub, color }: any) {
  return (
    <div className="bg-[#111113] border border-[#1F1F23] p-5 rounded-xl flex flex-col gap-4 hover:border-[#2A2A2E] transition-colors">
      <div className="flex justify-between items-start">
        <div className="p-2 bg-[#1A1A1D] rounded-lg text-[#6B6B70]">
          <Icon size={20} />
        </div>
        <span className="text-xs text-[#6B6B70]">{sub}</span>
      </div>
      <div>
        <div className={`text-2xl font-mono font-medium ${color}`}>{value}</div>
        <div className="text-[#6B6B70] text-xs mt-1">{label}</div>
      </div>
    </div>
  );
}

function TrackCard({ track, rank }: { track: Track; rank: string }) {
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

  const imageUrl = track.album_cover_url || track.image || "";

  return (
    <div
      className={`flex items-center gap-4 p-3 rounded-xl transition-colors group cursor-pointer border ${isCurrentTrack
          ? "bg-[#FF5C00]/10 border-[#FF5C00]/30"
          : "bg-[#1A1A1D] hover:bg-[#202023] border-transparent hover:border-[#2A2A2E]"
        }`}
    >
      <div
        onClick={handlePlay}
        className={`w-12 h-12 rounded-lg flex items-center justify-center flex-shrink-0 transition-colors relative overflow-hidden ${track.preview_url ? "cursor-pointer" : "cursor-not-allowed opacity-50"
          } ${isThisPlaying ? "bg-[#FF5C00]" : "bg-[#2A2A2E] group-hover:bg-[#FF5C00]"}`}
        style={imageUrl ? { backgroundImage: `url(${imageUrl})`, backgroundSize: "cover" } : {}}
      >
        {imageUrl && (
          <div className={`absolute inset-0 bg-black/40 flex items-center justify-center transition-opacity ${isThisPlaying ? "opacity-100" : "opacity-0 group-hover:opacity-100"
            }`}>
            {isThisPlaying ? (
              <Pause size={18} fill="currentColor" className="text-white" />
            ) : (
              <Play size={18} fill="currentColor" className="text-white" />
            )}
          </div>
        )}
        {!imageUrl && (
          isThisPlaying ? (
            <Pause size={18} fill="currentColor" className="text-white" />
          ) : (
            <Play size={18} fill="currentColor" className="text-white" />
          )
        )}
      </div>

      <div className="flex flex-col overflow-hidden flex-1">
        <span className={`text-sm font-medium truncate ${isCurrentTrack ? "text-[#FF5C00]" : "text-white"}`}>
          {track.name}
        </span>
        <span className="text-[#6B6B70] text-xs truncate">{track.artist}</span>
      </div>

      <div className="flex items-center gap-2">
        {isThisPlaying && (
          <div className="flex gap-0.5">
            <span className="w-0.5 h-3 bg-[#FF5C00] rounded-full animate-bounce" style={{ animationDelay: "0ms" }} />
            <span className="w-0.5 h-3 bg-[#FF5C00] rounded-full animate-bounce" style={{ animationDelay: "150ms" }} />
            <span className="w-0.5 h-3 bg-[#FF5C00] rounded-full animate-bounce" style={{ animationDelay: "300ms" }} />
          </div>
        )}
        <span className={`text-xs font-mono ${isCurrentTrack ? "text-[#FF5C00]" : "text-[#6B6B70]"}`}>{rank}</span>
      </div>
    </div>
  );
}
