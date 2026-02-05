"use client";

import { useAudioPlayer } from "@/context/AudioPlayerContext";
import { Play, Pause, X, Music2, Volume2 } from "lucide-react";

export default function GlobalPlayer() {
    const { currentTrack, isPlaying, progress, duration, pause, resume, stop, seek } = useAudioPlayer();

    if (!currentTrack) return null;

    const formatTime = (time: number) => {
        const mins = Math.floor(time / 60);
        const secs = Math.floor(time % 60);
        return `${mins}:${secs.toString().padStart(2, "0")}`;
    };

    const progressPercent = duration > 0 ? (progress / duration) * 100 : 0;
    const imageUrl = currentTrack.album_cover_url || currentTrack.image || "";

    return (
        <div className="fixed bottom-0 left-0 right-0 z-50 ml-64">
            {/* Progress Bar (thin line at top) */}
            <div className="h-1 bg-[#1F1F23] relative">
                <div
                    className="absolute left-0 top-0 h-full bg-[#FF5C00] transition-all duration-100 ease-linear"
                    style={{ width: `${progressPercent}%` }}
                />
                {/* Clickable seek area */}
                <input
                    type="range"
                    min={0}
                    max={duration || 1}
                    value={progress}
                    onChange={(e) => seek(Number(e.target.value))}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                />
            </div>

            {/* Player Content */}
            <div className="bg-[#111113]/95 backdrop-blur-xl border-t border-[#1F1F23] px-6 py-3">
                <div className="flex items-center justify-between max-w-screen-2xl mx-auto">
                    {/* Left: Track Info */}
                    <div className="flex items-center gap-4 flex-1 min-w-0">
                        {/* Album Art */}
                        <div
                            className={`w-12 h-12 rounded-lg flex-shrink-0 flex items-center justify-center transition-all ${isPlaying ? "shadow-lg shadow-[#FF5C00]/20" : ""
                                }`}
                            style={
                                imageUrl
                                    ? { backgroundImage: `url(${imageUrl})`, backgroundSize: "cover", backgroundPosition: "center" }
                                    : { backgroundColor: "#2A2A2E" }
                            }
                        >
                            {!imageUrl && <Music2 size={20} className="text-[#6B6B70]" />}
                            {/* Playing indicator overlay */}
                            {isPlaying && (
                                <div className="absolute inset-0 flex items-center justify-center">
                                    <div className="flex gap-0.5">
                                        <span className="w-0.5 h-3 bg-[#FF5C00] rounded-full animate-bounce" style={{ animationDelay: "0ms" }} />
                                        <span className="w-0.5 h-3 bg-[#FF5C00] rounded-full animate-bounce" style={{ animationDelay: "150ms" }} />
                                        <span className="w-0.5 h-3 bg-[#FF5C00] rounded-full animate-bounce" style={{ animationDelay: "300ms" }} />
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Track Details */}
                        <div className="flex flex-col min-w-0">
                            <span className="text-white text-sm font-medium truncate">{currentTrack.name}</span>
                            <span className="text-[#6B6B70] text-xs truncate">{currentTrack.artist}</span>
                        </div>

                        {/* Now Playing Badge */}
                        <div className="hidden md:flex items-center gap-2 px-3 py-1 rounded-full bg-[#FF5C00]/10 border border-[#FF5C00]/20">
                            <span className="relative flex h-2 w-2">
                                <span
                                    className={`absolute inline-flex h-full w-full rounded-full bg-[#FF5C00] ${isPlaying ? "animate-ping opacity-75" : "opacity-50"
                                        }`}
                                />
                                <span className="relative inline-flex rounded-full h-2 w-2 bg-[#FF5C00]" />
                            </span>
                            <span className="text-[#FF5C00] text-[10px] font-medium uppercase tracking-wide">
                                {isPlaying ? "Now Playing" : "Paused"}
                            </span>
                        </div>
                    </div>

                    {/* Center: Controls */}
                    <div className="flex items-center gap-4">
                        {/* Play/Pause Button */}
                        <button
                            onClick={isPlaying ? pause : resume}
                            className="w-10 h-10 rounded-full bg-[#FF5C00] hover:bg-[#FF7A33] flex items-center justify-center transition-colors shadow-lg shadow-[#FF5C00]/30"
                        >
                            {isPlaying ? <Pause size={18} fill="white" className="text-white" /> : <Play size={18} fill="white" className="text-white ml-0.5" />}
                        </button>
                    </div>

                    {/* Right: Time + Close */}
                    <div className="flex items-center gap-4 flex-1 justify-end">
                        {/* Time Display */}
                        <div className="hidden sm:flex items-center gap-2 text-xs font-mono text-[#6B6B70]">
                            <span>{formatTime(progress)}</span>
                            <span>/</span>
                            <span>{formatTime(duration)}</span>
                        </div>

                        {/* Volume Icon (decorative) */}
                        <Volume2 size={16} className="text-[#6B6B70] hidden md:block" />

                        {/* Close Button */}
                        <button
                            onClick={stop}
                            className="w-8 h-8 rounded-lg bg-[#1A1A1D] hover:bg-[#2A2A2E] flex items-center justify-center transition-colors"
                        >
                            <X size={14} className="text-[#6B6B70]" />
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
