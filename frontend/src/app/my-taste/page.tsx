"use client";

import { useCallback, useEffect, useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
  Activity,
  Disc,
  Gem,
  Loader2,
  Mic2,
  Pause,
  Play,
  RefreshCw,
  User,
  Zap,
} from "lucide-react";
import { digArtist, type Track } from "@/lib/api";

interface UserProfile {
  level: number;
  rarityScore: number;
  icebergDepth: number;
  topArtists: { name: string; playCount: number }[];
  topTags: string[];
  sonicTraits: { label: string; value: number; color: string }[];
}

const mockProfile: UserProfile = {
  level: 1,
  rarityScore: 0,
  icebergDepth: 0,
  topArtists: [],
  topTags: [],
  sonicTraits: [],
};

export default function MyTastePage() {
  const [profile] = useState<UserProfile>(mockProfile);
  const [recentTracks, setRecentTracks] = useState<Track[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [playingTrackId, setPlayingTrackId] = useState<string | null>(null);
  const [audio, setAudio] = useState<HTMLAudioElement | null>(null);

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
      if (audio) {
        audio.pause();
        audio.src = "";
      }
      setPlayingTrackId(null);
      setAudio(null);
      return;
    }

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
  };

  const loadRecentTracks = useCallback(async () => {
    const baseArtist = profile.topArtists[0]?.name?.trim();
    if (!baseArtist) {
      setRecentTracks([]);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    try {
      const result = await digArtist(baseArtist, [], 5);
      setRecentTracks(result.tracks || []);
    } catch (error) {
      console.error("Failed to load recent tracks:", error);
    } finally {
      setIsLoading(false);
    }
  }, [profile.topArtists]);

  useEffect(() => {
    void loadRecentTracks();
  }, [loadRecentTracks]);

  return (
    <div className="page-shell page-enter space-y-5 px-4 py-5 sm:px-6 lg:px-9 lg:py-7">
      <header className="glass-panel flex flex-col gap-3 p-5 lg:flex-row lg:items-end lg:justify-between lg:p-6">
        <div>
          <p className="kicker">Taste Profile</p>
          <h1 className="mt-3 font-display text-4xl text-[var(--text-main)] sm:text-5xl">My Taste</h1>
          <p className="mt-2 text-sm text-[var(--text-sub)]">
            digging 이력을 바탕으로 만든 현재 취향 스냅샷입니다.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadRecentTracks()}
          disabled={isLoading}
          className="btn-secondary flex w-fit items-center gap-2 rounded-xl px-4 py-2.5 disabled:opacity-55"
        >
          <RefreshCw size={14} className={isLoading ? "animate-spin" : ""} />
          <span>Refresh</span>
        </button>
      </header>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[340px_1fr]">
        <section className="soft-panel space-y-6 p-5 lg:p-6">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 items-center justify-center rounded-full border border-[var(--line)] bg-[linear-gradient(140deg,rgba(255,91,61,0.14),rgba(45,91,255,0.16))]">
              <User size={28} className="text-[var(--accent)]" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-[var(--text-main)]">Music Explorer</h2>
              <div className="mt-1 inline-flex items-center gap-1 rounded-full bg-[var(--accent)]/10 px-2.5 py-1 text-[11px] font-semibold text-[var(--accent)]">
                <Gem size={12} />
                Level {profile.level} Digger
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <ScoreCard value={String(profile.rarityScore)} label="Rarity Score" color="text-[var(--accent)]" />
            <ScoreCard value={String(profile.icebergDepth)} label="Iceberg Depth" color="text-[#22C55E]" />
          </div>

          <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-soft)] p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--text-sub)]">
              Favorite Tags
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {profile.topTags.length > 0 ? (
                profile.topTags.map((tag) => (
                  <span key={tag} className="chip">
                    #{tag}
                  </span>
                ))
              ) : (
                <p className="text-xs text-[var(--text-sub)]">
                  아직 수집된 태그 데이터가 없습니다.
                </p>
              )}
            </div>
          </div>
        </section>

        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <section className="soft-panel flex flex-col gap-4 p-5 lg:p-6">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--text-sub)]">
                Top Artists This Month
              </p>
              <div className="space-y-2">
                {profile.topArtists.length > 0 ? (
                  profile.topArtists.map((artist, idx) => (
                    <ArtistItem
                      key={artist.name}
                      rank={String(idx + 1).padStart(2, "0")}
                      name={artist.name}
                      isTop={idx === 0}
                      width={`${Math.max(30, 80 - idx * 15)}%`}
                    />
                  ))
                ) : (
                  <p className="text-sm text-[var(--text-sub)]">
                    아직 아티스트 데이터가 없습니다.
                  </p>
                )}
              </div>
            </section>

            <section className="soft-panel flex flex-col gap-4 p-5 lg:p-6">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--text-sub)]">
                Sonic Traits
              </p>
              <div className="space-y-4">
                {profile.sonicTraits.length > 0 ? (
                  profile.sonicTraits.map((trait) => (
                    <TraitBar key={trait.label} label={trait.label} value={trait.value} color={trait.color} />
                  ))
                ) : (
                  <p className="text-sm text-[var(--text-sub)]">
                    아직 음향 특성 데이터가 없습니다.
                  </p>
                )}
              </div>
            </section>
          </div>

          <section className="soft-panel p-5 lg:p-6">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--text-sub)]">
                Recently Dug
              </p>
              <button
                type="button"
                onClick={() => void loadRecentTracks()}
                className="btn-ghost rounded-lg px-2 py-1"
              >
                Refresh
              </button>
            </div>

            {isLoading ? (
              <div className="flex items-center justify-center py-10">
                <Loader2 size={30} className="animate-spin text-[var(--accent)]" />
              </div>
            ) : recentTracks.length === 0 ? (
              <p className="mt-4 text-sm text-[var(--text-sub)]">
                최근 트랙 데이터가 없습니다.
              </p>
            ) : (
              <div className="mt-4 flex gap-4 overflow-x-auto pb-2">
                {recentTracks.map((track, idx) => (
                  <AlbumCard
                    key={track.id || idx}
                    track={track}
                    isPlaying={playingTrackId === (track.id || track.name)}
                    onPlay={() => handlePlayTrack(track)}
                  />
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

function ScoreCard({ value, label, color }: { value: string; label: string; color: string }) {
  return (
    <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 text-center">
      <p className={`font-mono text-3xl font-bold ${color}`}>{value}</p>
      <p className="mt-1 text-[11px] uppercase tracking-[0.08em] text-[var(--text-sub)]">{label}</p>
    </div>
  );
}

function ArtistItem({
  rank,
  name,
  isTop,
  width,
}: {
  rank: string;
  name: string;
  isTop: boolean;
  width: string;
}) {
  return (
    <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-soft)] p-3">
      <div className="flex items-center gap-3">
        <span className={`font-mono text-xs ${isTop ? "text-[var(--accent)]" : "text-[var(--text-sub)]"}`}>
          {rank}
        </span>
        <div className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--line)] bg-[var(--surface)]">
          <User size={14} className="text-[var(--text-sub)]" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-[var(--text-main)]">{name}</p>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--line)]">
            <div
              className={`h-full rounded-full ${isTop ? "bg-[var(--accent)]" : "bg-[var(--text-muted)]"}`}
              style={{ width }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function TraitBar({ label, value, color }: { label: string; value: number; color: string }) {
  const iconMap: Record<string, LucideIcon> = {
    "High Energy": Zap,
    Danceability: Activity,
    Acousticness: Mic2,
  };
  const Icon = iconMap[label] || Zap;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-medium text-[var(--text-main)]">
          <Icon size={14} className="text-[var(--text-sub)]" />
          {label}
        </div>
        <span className="font-mono text-sm" style={{ color }}>
          {value}%
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--line)]">
        <div className="h-full rounded-full" style={{ width: `${value}%`, backgroundColor: color }} />
      </div>
    </div>
  );
}

function AlbumCard({
  track,
  isPlaying,
  onPlay,
}: {
  track: Track;
  isPlaying: boolean;
  onPlay: () => void;
}) {
  const imageUrl = track.album_cover_url || track.image || "";
  return (
    <button
      type="button"
      onClick={onPlay}
      className="group flex min-w-[145px] flex-col gap-3 text-left"
    >
      <div
        className={`relative aspect-square w-full overflow-hidden rounded-lg border border-[var(--line)] ${
          isPlaying ? "ring-2 ring-[var(--accent)]" : ""
        }`}
        style={
          imageUrl
            ? { backgroundImage: `url(${imageUrl})`, backgroundSize: "cover" }
            : { backgroundColor: "var(--surface-soft)" }
        }
      >
        {!imageUrl && (
          <div className="flex h-full items-center justify-center">
            <Disc size={28} className="text-[var(--text-sub)]" />
          </div>
        )}
        <div
          className={`absolute inset-0 flex items-center justify-center bg-black/35 transition-opacity ${
            isPlaying ? "opacity-100" : "opacity-0 group-hover:opacity-100"
          }`}
        >
          {isPlaying ? <Pause size={22} className="text-white" fill="currentColor" /> : <Play size={22} className="text-white" fill="currentColor" />}
        </div>
      </div>
      <div>
        <p className={`truncate text-sm font-semibold ${isPlaying ? "text-[var(--accent)]" : "text-[var(--text-main)]"}`}>
          {track.name}
        </p>
        <p className="truncate text-[11px] text-[var(--text-sub)]">{track.artist}</p>
      </div>
    </button>
  );
}
