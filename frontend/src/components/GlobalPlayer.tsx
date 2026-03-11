"use client";

import { Music2, Pause, Play, Volume2, VolumeX, X } from "lucide-react";
import { useAudioPlayer } from "@/context/AudioPlayerContext";

function formatTime(time: number): string {
  if (!Number.isFinite(time) || time < 0) return "0:00";
  const mins = Math.floor(time / 60);
  const secs = Math.floor(time % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export default function GlobalPlayer() {
  const {
    currentTrack,
    isPlaying,
    progress,
    duration,
    volume,
    pause,
    resume,
    stop,
    seek,
    setVolume,
  } = useAudioPlayer();

  if (!currentTrack) return null;

  const imageUrl = currentTrack.album_cover_url || currentTrack.image || "";
  const progressPercent = duration > 0 ? Math.min(100, (progress / duration) * 100) : 0;
  const volumePercent = Math.round(volume * 100);

  return (
    <div className="fixed right-2 bottom-[84px] left-2 z-50 lg:right-6 lg:bottom-5 lg:left-[304px]">
      <div className="glass-panel overflow-hidden border-[var(--line)]">
        <div className="relative h-1.5 w-full bg-[rgba(45,91,255,0.16)]">
          <div
            className="h-full bg-[var(--accent)] transition-all duration-150"
            style={{ width: `${progressPercent}%` }}
          />
          <input
            type="range"
            min={0}
            max={duration || 1}
            value={progress}
            onChange={(event) => seek(Number(event.target.value))}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </div>

        <div className="flex items-center gap-3 px-3 py-2.5 sm:px-4 sm:py-3">
          <div
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface-soft)]"
            style={
              imageUrl
                ? {
                    backgroundImage: `url(${imageUrl})`,
                    backgroundSize: "cover",
                    backgroundPosition: "center",
                  }
                : undefined
            }
          >
            {!imageUrl && <Music2 size={17} className="text-[var(--text-sub)]" />}
          </div>

          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-[var(--text-main)]">
              {currentTrack.name}
            </p>
            <p className="truncate text-xs text-[var(--text-sub)]">{currentTrack.artist}</p>
          </div>

          <div className="flex items-center gap-1.5 text-xs text-[var(--text-sub)] sm:gap-2">
            <button
              type="button"
              onClick={() => setVolume(volume > 0 ? 0 : 0.8)}
              className="rounded-md p-1 text-[var(--text-sub)] transition-colors hover:text-[var(--text-main)]"
              aria-label={volume > 0 ? "Mute preview" : "Unmute preview"}
            >
              {volume > 0 ? <Volume2 size={14} /> : <VolumeX size={14} />}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={volume}
              onChange={(event) => setVolume(Number(event.target.value))}
              className="h-1.5 w-14 cursor-pointer accent-[var(--accent)] sm:w-20"
              aria-label="Preview volume"
            />
            <span className="w-7 text-right font-mono text-[10px] sm:w-8 sm:text-[11px]">{volumePercent}%</span>
          </div>

          <div className="hidden items-center gap-2 text-xs text-[var(--text-sub)] md:flex">
            <span className="font-mono">{formatTime(progress)}</span>
            <span>·</span>
            <span className="font-mono">{formatTime(duration)}</span>
          </div>

          <button
            type="button"
            onClick={isPlaying ? pause : resume}
            className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--accent)] text-white transition-colors hover:bg-[var(--accent-hover)]"
            aria-label={isPlaying ? "Pause preview" : "Play preview"}
          >
            {isPlaying ? (
              <Pause size={15} fill="currentColor" />
            ) : (
              <Play size={15} fill="currentColor" className="ml-0.5" />
            )}
          </button>

          <button
            type="button"
            onClick={stop}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--surface-soft)] text-[var(--text-sub)] transition-colors hover:text-[var(--text-main)]"
            aria-label="Stop preview"
          >
            <X size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}
