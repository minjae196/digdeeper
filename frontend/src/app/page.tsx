"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Music2, Pause, Play } from "lucide-react";
import {
  createDigSession,
  getYoutubeVideo,
  resolveImportedTrack,
  type DigMode,
  type DigSeed,
  type DigSeedType,
  type DigTrack,
} from "@/lib/api";
import {
  formatSeedLabel,
  getCrateTracks,
  getStoredDigSession,
  getTrailHistory,
  patchStoredDigSession,
  saveSessionFromResponse,
  type StoredDigSession,
  type TrailHistoryItem,
} from "@/lib/digSessionStore";
import { useAudioPlayer } from "@/context/AudioPlayerContext";

const QUICK_SEEDS: Array<DigSeed & { tag: string }> = [];

const MODE_DESC: Record<DigMode, string> = {
  safe: "낮은 탐색 리스크",
  balanced: "발견과 안정의 균형",
  deep: "희소성 중심 탐색",
};

function formatScore(score?: number): string {
  if (typeof score !== "number") return "-";
  return score.toFixed(2);
}

function formatDateLabel(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString();
}

function normalize(value: string | undefined): string {
  return (value ?? "").trim().toLowerCase();
}

function getTrackIdentity(track: DigTrack): string {
  const id = track.id?.trim();
  if (id) return id;
  return `${normalize(track.name)}::${normalize(track.artist)}`;
}

function isSameTrack(a: DigTrack, b: DigTrack): boolean {
  const aId = a.id?.trim();
  const bId = b.id?.trim();
  if (aId && bId) return aId === bId;
  return normalize(a.name) === normalize(b.name) && normalize(a.artist) === normalize(b.artist);
}

function getTrackCoverUrl(track: DigTrack): string {
  const cover = track.album_cover_url || track.image;
  if (cover && cover.trim()) return cover;
  return buildFallbackCover(track);
}

function getTrackAlbumName(track: DigTrack): string | undefined {
  if (typeof track.album === "string") return track.album;
  if (track.album && typeof track.album === "object" && "name" in track.album) {
    return track.album.name;
  }
  return undefined;
}

function mergeResolvedTrack(base: DigTrack, resolved: DigTrack): DigTrack {
  const mergedCover = resolved.album_cover_url || resolved.image || base.album_cover_url || base.image;
  return {
    ...base,
    ...resolved,
    artist: resolved.artist || base.artist,
    album_cover_url: mergedCover,
    image: mergedCover,
  };
}

function hashString(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash << 5) - hash + value.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
}

function initialsFromTrack(track: DigTrack): string {
  const seed = `${track.artist || ""} ${track.name || ""}`.trim();
  if (!seed) return "DD";
  const parts = seed.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
}

function escapeSvgText(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildFallbackCover(track: DigTrack): string {
  const key = `${track.name || ""}-${track.artist || ""}`;
  const hash = hashString(key || "dig-deeper");
  const hueA = hash % 360;
  const hueB = (hueA + 48) % 360;
  const title = escapeSvgText((track.name || "Unknown Track").slice(0, 20));
  const subtitle = escapeSvgText((track.artist || "Unknown Artist").slice(0, 18));
  const initials = escapeSvgText(initialsFromTrack(track));

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 240 240">
      <defs>
        <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="hsl(${hueA}, 82%, 58%)" />
          <stop offset="100%" stop-color="hsl(${hueB}, 78%, 44%)" />
        </linearGradient>
      </defs>
      <rect width="240" height="240" fill="url(#g)" />
      <rect x="16" y="16" width="208" height="208" rx="20" fill="rgba(18, 26, 48, 0.14)" />
      <text x="120" y="118" text-anchor="middle" fill="white" font-size="54" font-family="Arial, sans-serif" font-weight="700">${initials}</text>
      <text x="120" y="182" text-anchor="middle" fill="rgba(255,255,255,0.92)" font-size="14" font-family="Arial, sans-serif">${title}</text>
      <text x="120" y="202" text-anchor="middle" fill="rgba(255,255,255,0.8)" font-size="12" font-family="Arial, sans-serif">${subtitle}</text>
    </svg>
  `;

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export default function HomePage() {
  const [seedType, setSeedType] = useState<DigSeedType>("artist");
  const [seedValue, setSeedValue] = useState("");
  const [seedArtist, setSeedArtist] = useState("");
  const [mode, setMode] = useState<DigMode>("safe");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [session, setSession] = useState<StoredDigSession | null>(null);
  const [previewTracks, setPreviewTracks] = useState<DigTrack[]>([]);
  const [trailHistory, setTrailHistory] = useState<TrailHistoryItem[]>([]);
  const [crateTracks, setCrateTracks] = useState<DigTrack[]>([]);
  const { currentTrack, isPlaying, pause, play, resume } = useAudioPlayer();
  const [resolvingTrackIds, setResolvingTrackIds] = useState<Record<string, boolean>>({});
  const attemptedResolveKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const stored = getStoredDigSession();
    const trails = getTrailHistory();
    attemptedResolveKeysRef.current.clear();
    setSession(stored);
    setPreviewTracks(stored?.tracks ?? []);
    setTrailHistory(trails);
    setCrateTracks(getCrateTracks());

    if (stored) {
      setMode(stored.mode);
      setSeedType(stored.seed.type);
      setSeedValue(stored.seed.value);
      setSeedArtist(stored.seed.artist ?? "");
    }
  }, []);

  const resolveTrackMetadata = useCallback(async (track: DigTrack): Promise<DigTrack | null> => {
    const identity = getTrackIdentity(track);
    setResolvingTrackIds((prev) => ({ ...prev, [identity]: true }));

    try {
      const resolved = (await resolveImportedTrack({
        name: track.name,
        artist: track.artist || "",
        album: getTrackAlbumName(track),
      })) as DigTrack;
      const merged = mergeResolvedTrack(track, resolved);

      setPreviewTracks((prev) => {
        const next = prev.map((item) => (isSameTrack(item, track) ? mergeResolvedTrack(item, resolved) : item));
        if (session) {
          patchStoredDigSession({ tracks: next });
        }
        return next;
      });

      return merged;
    } catch {
      return null;
    } finally {
      setResolvingTrackIds((prev) => {
        const next = { ...prev };
        delete next[identity];
        return next;
      });
    }
  }, [session]);

  useEffect(() => {
    const candidates = previewTracks
      .filter((track) => {
        const identity = getTrackIdentity(track);
        if (attemptedResolveKeysRef.current.has(identity)) return false;
        return !track.preview_url || !getTrackCoverUrl(track);
      })
      .slice(0, 5);

    if (candidates.length === 0) return;

    let cancelled = false;
    const hydrate = async () => {
      for (const track of candidates) {
        const identity = getTrackIdentity(track);
        attemptedResolveKeysRef.current.add(identity);
        if (cancelled) return;
        await resolveTrackMetadata(track);
      }
    };

    void hydrate();
    return () => {
      cancelled = true;
    };
  }, [previewTracks, resolveTrackMetadata]);

  const metrics = useMemo(() => {
    if (previewTracks.length === 0) {
      return {
        discoveryScore: 0,
        newArtists: 0,
        rarityRatio: 0,
        crateCount: crateTracks.length,
      };
    }

    const scoreSum = previewTracks.reduce(
      (sum, track) => sum + (track.dig_score ?? 0),
      0,
    );
    const discoveryScore = Math.round((scoreSum / previewTracks.length) * 100);
    const newArtists = new Set(
      previewTracks.map((track) => track.artist.toLowerCase()),
    ).size;
    const rareTracks = previewTracks.filter(
      (track) =>
        (typeof track.popularity === "number" && track.popularity <= 40) ||
        (track.score_components?.rarity ?? 0) >= 0.7,
    ).length;

    return {
      discoveryScore,
      newArtists,
      rarityRatio: Math.round((rareTracks / previewTracks.length) * 100),
      crateCount: crateTracks.length,
    };
  }, [crateTracks.length, previewTracks]);

  const recentEvents = useMemo(
    () => trailHistory.slice(-4).reverse(),
    [trailHistory],
  );
  const previewableSnapshotTracks = useMemo(
    () => previewTracks.filter((track) => Boolean(track.preview_url)),
    [previewTracks],
  );

  const handleApplySeed = (seed: DigSeed) => {
    setSeedType(seed.type);
    setSeedValue(seed.value);
    setSeedArtist(seed.artist ?? "");
    setError(null);
  };

  const handleStartSession = async () => {
    if (!seedValue.trim()) {
      setError("Seed value를 입력해주세요.");
      return;
    }

    if (seedType === "track" && !seedArtist.trim()) {
      setError("Track seed는 artist 이름이 필요합니다.");
      return;
    }

    const seed: DigSeed = {
      type: seedType,
      value: seedValue.trim(),
      artist: seedType === "track" ? seedArtist.trim() : undefined,
    };

    setIsLoading(true);
    setError(null);
    setStatus(null);
    try {
      const created = await createDigSession({ mode, seed, limit: 10 });
      const stored = saveSessionFromResponse(created);
      attemptedResolveKeysRef.current.clear();
      setSession(stored);
      setPreviewTracks(created.tracks ?? []);
      setTrailHistory(getTrailHistory());
      setCrateTracks(getCrateTracks());
      setStatus("새 Dig Session이 생성되었습니다.");
    } catch (requestError) {
      const message =
        requestError instanceof Error
          ? requestError.message
          : "세션 생성에 실패했습니다.";
      setError(message);
    } finally {
      setIsLoading(false);
    }
  };

  const handlePreview = async (track: DigTrack) => {
    let playableTrack = track;
    if (!playableTrack.preview_url || !getTrackCoverUrl(playableTrack)) {
      const resolved = await resolveTrackMetadata(playableTrack);
      if (resolved) {
        playableTrack = resolved;
      }
    }

    if (!playableTrack.preview_url) {
      const youtubeQuery = `${playableTrack.name} ${playableTrack.artist} official audio`.trim();
      try {
        const result = await getYoutubeVideo(youtubeQuery);
        const url = result.videoId
          ? `https://www.youtube.com/watch?v=${result.videoId}`
          : `https://www.youtube.com/results?search_query=${encodeURIComponent(youtubeQuery)}`;
        window.open(url, "_blank", "noopener,noreferrer");
        setStatus("미리듣기 URL이 없어 YouTube 결과를 열었습니다.");
        setError(null);
      } catch {
        setError("미리듣기 URL을 찾지 못했습니다.");
      }
      return;
    }

    const currentKey = currentTrack && `${currentTrack.name} - ${currentTrack.artist}`;
    const nextKey = `${playableTrack.name} - ${playableTrack.artist}`;

    if (currentKey === nextKey) {
      if (isPlaying) {
        pause();
      } else {
        resume();
      }
      return;
    }

    play({
      id: playableTrack.id,
      name: playableTrack.name,
      artist: playableTrack.artist,
      preview_url: playableTrack.preview_url,
      album_cover_url: playableTrack.album_cover_url,
      image: playableTrack.image,
    });
  };

  return (
    <div className="page-shell page-enter space-y-5 px-4 py-5 sm:px-6 lg:px-9 lg:py-7">
      <section className="glass-panel grid gap-6 overflow-hidden p-5 lg:grid-cols-[1.15fr_0.85fr] lg:p-7">
        <div className="relative z-10 space-y-4">
          <span className="kicker">Music Discovery Studio</span>
          <h1 className="font-display text-4xl leading-[1.02] text-[var(--text-main)] lg:text-6xl">
            Build Your Next
            <br />
            Listening Journey
          </h1>
          <p className="max-w-xl text-sm text-[var(--text-sub)] lg:text-[0.95rem]">
            추천을 수동으로 설계하고 branch를 확장해 보세요. 한 번의 seed로
            세션을 시작하고 결과를 crate로 저장한 뒤 Spotify로 내보낼 수 있습니다.
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <Link href="/sessions" className="btn-primary rounded-xl px-4 py-2.5">
              Start Live Session
            </Link>
            <Link href="/trail" className="btn-secondary rounded-xl px-4 py-2.5">
              Open Trail & Crate
            </Link>
          </div>
        </div>

        <div className="stagger-in grid grid-cols-2 gap-3">
          <MetricTile label="Discovery Score" value={String(metrics.discoveryScore)} />
          <MetricTile label="New Artists" value={String(metrics.newArtists)} />
          <MetricTile label="Rarity Ratio" value={`${metrics.rarityRatio}%`} />
          <MetricTile label="Crate Saved" value={String(metrics.crateCount)} />
        </div>
      </section>

      <section className="grid gap-5 xl:grid-cols-[1.1fr_0.9fr]">
        <div className="soft-panel p-5 lg:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-3xl text-[var(--text-main)]">Seed Composer</h2>
            <span className="chip chip-active">{MODE_DESC[mode]}</span>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            {QUICK_SEEDS.length === 0 ? (
              <p className="text-xs text-[var(--text-sub)]">
                사전 seed가 비어 있습니다. 직접 입력해서 시작하세요.
              </p>
            ) : (
              QUICK_SEEDS.map((seed, index) => (
                <button
                  key={`${seed.type}-${seed.value}-${index}`}
                  type="button"
                  onClick={() => handleApplySeed(seed)}
                  className="chip"
                >
                  <span className="mr-1 text-[10px] uppercase text-[var(--text-muted)]">
                    {seed.tag}
                  </span>
                  {formatSeedLabel(seed)}
                </button>
              ))
            )}
          </div>

          <div className="mt-5 grid gap-3 md:grid-cols-[170px_1fr]">
            <Field label="Seed Type">
              <select
                value={seedType}
                onChange={(event) => setSeedType(event.target.value as DigSeedType)}
                className="field-input"
              >
                <option value="artist">Artist</option>
                <option value="track">Track</option>
                <option value="genre">Genre</option>
              </select>
            </Field>

            <Field label="Seed Value">
              <input
                value={seedValue}
                onChange={(event) => setSeedValue(event.target.value)}
                placeholder="Erika de Casier / uk garage / Hype Boy"
                className="field-input"
              />
            </Field>
          </div>

          {seedType === "track" && (
            <Field label="Track Artist" className="mt-3">
              <input
                value={seedArtist}
                onChange={(event) => setSeedArtist(event.target.value)}
                placeholder="NewJeans"
                className="field-input"
              />
            </Field>
          )}

          <div className="mt-4 grid grid-cols-3 gap-2">
            {(["safe", "balanced", "deep"] as DigMode[]).map((nextMode) => (
              <button
                key={nextMode}
                type="button"
                onClick={() => setMode(nextMode)}
                className={`rounded-xl px-3 py-2 text-xs font-semibold transition-colors ${
                  mode === nextMode ? "btn-primary" : "btn-secondary"
                }`}
              >
                {nextMode}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleStartSession}
            disabled={isLoading}
            className="btn-primary mt-4 w-full rounded-xl px-4 py-3 text-sm disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isLoading ? "Starting..." : "Create Dig Session"}
          </button>

          {isLoading && (
            <div className="loading-search-card mt-4" role="status" aria-live="polite">
              <div className="loading-search-grid">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[var(--text-main)]">
                    음원 후보를 탐색하는 중입니다
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--text-sub)]">
                    취향 신호를 분석해서 추천 스냅샷을 만들고 있어요.
                  </p>
                  <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                    Spotify · Last.fm · Deezer 메타데이터를 교차 검증 중
                  </p>
                  <div className="loading-bars mt-2" aria-hidden="true">
                    <span />
                    <span />
                    <span />
                    <span />
                  </div>
                </div>
              </div>
            </div>
          )}

          {error && <p className="mt-3 text-sm font-semibold text-[var(--error)]">{error}</p>}
          {status && <p className="mt-3 text-sm font-semibold text-[var(--ok)]">{status}</p>}
        </div>

        <div className="space-y-5">
          <div className="soft-panel p-5">
            <h3 className="font-display text-2xl text-[var(--text-main)]">
              Recommended Snapshot
            </h3>
            {isLoading && (
              <p className="loading-inline-chip mt-3" role="status" aria-live="polite">
                <Loader2 size={11} className="animate-spin" />
                <span>Searching Tracks</span>
              </p>
            )}
            {isLoading && previewTracks.length === 0 ? (
              <SnapshotSkeletonList />
            ) : previewableSnapshotTracks.length === 0 ? (
              <p className="mt-3 text-sm text-[var(--text-sub)]">
                프리뷰 가능한 추천이 아직 없습니다.
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {previewableSnapshotTracks.slice(0, 5).map((track) => {
                  const imageUrl = getTrackCoverUrl(track);
                  const trackKey = `${track.name} - ${track.artist}`;
                  const currentKey = currentTrack && `${currentTrack.name} - ${currentTrack.artist}`;
                  const isTrackPlaying = isPlaying && currentKey === trackKey;
                  const identity = getTrackIdentity(track);
                  const isResolving = Boolean(resolvingTrackIds[identity]);

                  return (
                    <li
                      key={track.id || `${track.name}-${track.artist}`}
                      className="flex items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-[var(--surface-soft)] px-3 py-2"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div
                          className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[var(--line)] bg-[var(--surface)]"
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
                          {!imageUrl && <Music2 size={15} className="text-[var(--text-sub)]" />}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[var(--text-main)]">
                            {track.name}
                          </p>
                          <p className="truncate text-xs text-[var(--text-sub)]">{track.artist}</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[var(--accent)]">
                          {formatScore(track.dig_score)}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handlePreview(track)}
                          disabled={isResolving}
                          className="btn-secondary flex h-8 min-w-[68px] items-center justify-center gap-1 rounded-lg px-2 text-[11px] disabled:cursor-not-allowed disabled:opacity-55"
                        >
                          {isResolving ? (
                            "Finding..."
                          ) : isTrackPlaying ? (
                            <>
                              <Pause size={12} />
                              Pause
                            </>
                          ) : (
                            <>
                              <Play size={12} />
                              Preview
                            </>
                          )}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="soft-panel p-5">
            <h3 className="font-display text-2xl text-[var(--text-main)]">Trail Radar</h3>
            {recentEvents.length === 0 ? (
              <p className="mt-3 text-sm text-[var(--text-sub)]">trail 이벤트가 아직 없습니다.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {recentEvents.map((event) => (
                  <li
                    key={`${event.trailId}-${event.createdAt}`}
                    className="rounded-xl border border-[var(--line)] bg-[var(--surface-soft)] px-3 py-2"
                  >
                    <p className="text-xs font-semibold text-[var(--text-main)]">
                      {event.seedLabel}
                    </p>
                    <p className="mt-1 text-[11px] text-[var(--text-sub)]">
                      {formatDateLabel(event.createdAt)} · {event.mode}
                    </p>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-xs text-[var(--text-muted)]">
              Current branch: {session?.branchId.slice(0, 8) ?? "-"}
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}

function MetricTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="soft-panel bg-[var(--surface)] p-4">
      <p className="text-[10px] font-bold tracking-[0.11em] text-[var(--text-muted)]">
        {label}
      </p>
      <p className="mt-1 font-display text-4xl text-[var(--text-main)]">{value}</p>
    </div>
  );
}

function SnapshotSkeletonList() {
  return (
    <ul className="mt-3 space-y-2">
      {Array.from({ length: 5 }).map((_, index) => (
        <li
          key={`snapshot-skeleton-${index}`}
          className="flex items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-[var(--surface-soft)] px-3 py-2"
        >
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <div className="loading-shimmer h-11 w-11 shrink-0 rounded-lg border border-[var(--line)]" />
            <div className="min-w-0 flex-1">
              <div className="loading-shimmer h-3 w-[74%] rounded-md" />
              <div className="loading-shimmer mt-2 h-2.5 w-[42%] rounded-md" />
            </div>
          </div>
          <div className="loading-shimmer h-6 w-[68px] rounded-lg" />
        </li>
      ))}
    </ul>
  );
}

function Field({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label className={`flex flex-col gap-1.5 ${className ?? ""}`}>
      <span className="field-label">{label}</span>
      {children}
    </label>
  );
}
