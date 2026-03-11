"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import {
  ChevronRight,
  Disc,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Search,
  Users,
} from "lucide-react";
import { getGenreMap, getGenreTracks, type GenreNode, type Track } from "@/lib/api";

export default function GenrePage() {
  const [searchQuery, setSearchQuery] = useState("");
  const [centerGenre, setCenterGenre] = useState("pop");
  const [relatedGenres, setRelatedGenres] = useState<GenreNode[]>([]);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [isLoadingMap, setIsLoadingMap] = useState(true);
  const [isLoadingTracks, setIsLoadingTracks] = useState(false);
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

  const loadGenreMap = useCallback(async (genre: string) => {
    setIsLoadingMap(true);
    try {
      const result = await getGenreMap(genre, 12);
      setRelatedGenres(result.related || []);
      if (result.center && result.center !== genre) {
        setCenterGenre(result.center);
      }
    } catch (error) {
      console.error("Failed to load genre map:", error);
    } finally {
      setIsLoadingMap(false);
    }
  }, []);

  const loadGenreTracks = useCallback(async (genre: string) => {
    setIsLoadingTracks(true);
    try {
      const result = await getGenreTracks(genre, [], 6);
      setTracks(result || []);
    } catch (error) {
      console.error("Failed to load genre tracks:", error);
    } finally {
      setIsLoadingTracks(false);
    }
  }, []);

  useEffect(() => {
    void loadGenreMap(centerGenre);
    void loadGenreTracks(centerGenre);
  }, [centerGenre, loadGenreMap, loadGenreTracks]);

  const handleGenreClick = (genre: string) => {
    setCenterGenre(genre);
  };

  const handleSearch = () => {
    if (!searchQuery.trim()) return;
    setCenterGenre(searchQuery.trim().toLowerCase());
    setSearchQuery("");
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

  const bubblePositions = useMemo(() => {
    const items = relatedGenres.slice(0, 10);
    return items.map((genre, index) => {
      const angle = (index / Math.max(items.length, 1)) * 2 * Math.PI - Math.PI / 2;
      const radius = 35;
      const x = 50 + radius * Math.cos(angle);
      const y = 50 + radius * Math.sin(angle);
      return { genre, x, y, index };
    });
  }, [relatedGenres]);

  const bubbleColors = [
    "bg-[#22C55E]/15 text-[#15803D] border-[#22C55E]/35",
    "bg-[rgba(77,90,120,0.13)] text-[var(--text-sub)] border-[rgba(77,90,120,0.3)]",
    "bg-[var(--accent)]/12 text-[var(--accent)] border-[var(--accent)]/25",
    "bg-[var(--accent-cool)]/12 text-[var(--accent-cool)] border-[var(--accent-cool)]/28",
  ];

  return (
    <div className="page-shell page-enter space-y-5 px-4 py-5 sm:px-6 lg:px-9 lg:py-7">
      <header className="glass-panel flex flex-col gap-4 p-5 lg:flex-row lg:items-end lg:justify-between lg:p-6">
        <div>
          <p className="kicker">Genre Atlas</p>
          <h1 className="mt-3 font-display text-4xl text-[var(--text-main)] sm:text-5xl">Genre Universe</h1>
          <p className="mt-2 text-sm text-[var(--text-sub)]">
            장르 간 연결 구조를 탐색하고 중심 장르에서 바로 샘플 트랙을 확인하세요.
          </p>
        </div>

        <div className="flex w-full max-w-md items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2">
          <Search className="text-[var(--text-sub)]" size={16} />
          <input
            type="text"
            placeholder="Search genre..."
            className="flex-1 border-none bg-transparent text-sm text-[var(--text-main)] placeholder:text-[var(--text-muted)] outline-none"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            onKeyDown={(event) => event.key === "Enter" && handleSearch()}
          />
          <button type="button" onClick={handleSearch} className="btn-secondary rounded-lg px-2 py-1.5">
            Go
          </button>
        </div>
      </header>

      <section className="grid gap-5 xl:grid-cols-[1fr_340px]">
        <div className="soft-panel relative min-h-[500px] overflow-hidden p-4 sm:p-6">
          <div className="grid-overlay absolute inset-0 opacity-70" />

          {isLoadingMap ? (
            <div className="absolute inset-0 flex items-center justify-center">
              <Loader2 size={40} className="animate-spin text-[var(--accent)]" />
            </div>
          ) : (
            <>
              <button
                type="button"
                className="absolute top-1/2 left-1/2 z-20 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--accent)] px-8 py-3 text-sm font-semibold text-white shadow-[var(--shadow-soft)] transition-transform hover:scale-105"
                onClick={() => void loadGenreTracks(centerGenre)}
              >
                {centerGenre}
              </button>

              {bubblePositions.map(({ genre, x, y, index }) => (
                <button
                  key={`genre-${genre.name}-${index}`}
                  type="button"
                  className={`absolute z-10 rounded-full border px-4 py-1.5 text-xs font-semibold transition-transform hover:scale-110 ${bubbleColors[index % bubbleColors.length]}`}
                  style={{ left: `${x}%`, top: `${y}%`, transform: "translate(-50%, -50%)" }}
                  onClick={() => handleGenreClick(genre.name)}
                >
                  {genre.name}
                </button>
              ))}

              <svg className="pointer-events-none absolute inset-0 h-full w-full opacity-30">
                {bubblePositions.map(({ genre, x, y, index }) => (
                  <line
                    key={`line-${genre.name}-${index}`}
                    x1="50%"
                    y1="50%"
                    x2={`${x}%`}
                    y2={`${y}%`}
                    stroke="var(--line-strong)"
                    strokeWidth="1"
                  />
                ))}
              </svg>
            </>
          )}
        </div>

        <aside className="soft-panel flex h-fit flex-col gap-5 p-5 sm:p-6">
          <div>
            <h2 className="font-display text-3xl capitalize text-[var(--text-main)]">{centerGenre}</h2>
            <p className="mt-2 text-xs leading-relaxed text-[var(--text-sub)]">
              중심 장르 기준 연관 태그와 대표 트랙을 제공합니다.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <StatBox label="Related" value={String(relatedGenres.length)} icon={<Disc size={11} />} />
            <StatBox label="Tracks" value={String(tracks.length)} icon={<Users size={11} />} />
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-bold tracking-[0.12em] text-[var(--text-sub)]">TOP TRACKS</p>
              <button
                type="button"
                onClick={() => void loadGenreTracks(centerGenre)}
                disabled={isLoadingTracks}
                className="btn-ghost rounded-lg px-2 py-1"
              >
                <RefreshCw size={13} className={isLoadingTracks ? "animate-spin" : ""} />
              </button>
            </div>

            {isLoadingTracks ? (
              <div className="flex items-center justify-center py-10">
                <Loader2 size={22} className="animate-spin text-[var(--accent)]" />
              </div>
            ) : (
              <div className="space-y-2">
                {tracks.map((track, idx) => {
                  const trackId = track.id || track.name;
                  const isPlaying = playingTrackId === trackId;

                  return (
                    <button
                      key={`track-${trackId}-${idx}`}
                      type="button"
                      onClick={() => handlePlayTrack(track)}
                      className={`group flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left transition-all ${
                        isPlaying
                          ? "border-transparent bg-[var(--accent)]/10"
                          : "border-[var(--line)] bg-[var(--surface-soft)] hover:bg-[var(--surface)]"
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div
                          className={`flex h-8 w-8 items-center justify-center rounded-md ${
                            isPlaying
                              ? "bg-[var(--accent)] text-white"
                              : "bg-[var(--surface)] text-[var(--text-sub)]"
                          } ${!track.preview_url ? "opacity-50" : ""}`}
                        >
                          {isPlaying ? <Pause size={13} fill="currentColor" /> : <Play size={13} fill="currentColor" />}
                        </div>
                        <div className="min-w-0">
                          <p className={`truncate text-sm font-semibold ${isPlaying ? "text-[var(--accent)]" : "text-[var(--text-main)]"}`}>
                            {track.name}
                          </p>
                          <p className="truncate text-[11px] text-[var(--text-sub)]">{track.artist}</p>
                        </div>
                      </div>
                      <ChevronRight
                        size={14}
                        className={`transition-opacity ${isPlaying ? "text-[var(--accent)] opacity-100" : "text-[var(--text-sub)] opacity-0 group-hover:opacity-100"}`}
                      />
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => void loadGenreTracks(centerGenre)}
            className="btn-primary mt-1 rounded-xl px-4 py-3 text-white"
          >
            Explore More {centerGenre} Tracks
          </button>
        </aside>
      </section>
    </div>
  );
}

function StatBox({
  label,
  value,
  icon,
}: {
  label: string;
  value: string;
  icon: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-soft)] p-3 text-center">
      <p className="font-mono text-lg font-semibold text-[var(--text-main)]">{value}</p>
      <p className="mt-1 inline-flex items-center gap-1 text-[10px] text-[var(--text-sub)]">
        {icon}
        {label}
      </p>
    </div>
  );
}
