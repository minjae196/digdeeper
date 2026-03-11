"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Music2, Pause, Play } from "lucide-react";
import {
  createDigBranch,
  getDigSessionNext,
  getDigTrail,
  getYoutubeVideo,
  resolveImportedTrack,
  sendDigFeedback,
  type DigBranchResponse,
  type DigTrailResponse,
  type DigTrack,
} from "@/lib/api";
import {
  addTrackToCrate,
  getStoredDigSession,
  patchStoredDigSession,
  type StoredDigSession,
} from "@/lib/digSessionStore";
import { useAudioPlayer } from "@/context/AudioPlayerContext";

type BranchType =
  | "similar_tracks"
  | "artist_network"
  | "genre_neighbors"
  | "credit_chain";

function trackKey(track: DigTrack): string {
  return track.id || `${track.name} - ${track.artist}`;
}

function displayScore(score?: number): string {
  if (typeof score !== "number") return "-";
  return score.toFixed(2);
}

function trimNodeId(nodeId: string): string {
  if (nodeId.startsWith("track:")) {
    return nodeId.replace("track:", "");
  }
  if (nodeId.startsWith("seed:")) {
    return nodeId.split(":").slice(2).join(":");
  }
  if (nodeId.startsWith("branch:")) {
    return `branch ${nodeId.replace("branch:", "").slice(0, 6)}`;
  }
  return nodeId;
}

function normalize(value: string | undefined): string {
  return (value ?? "").trim().toLowerCase();
}

function hashString(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash << 5) - hash + value.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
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
  const hash = hashString(key || "dig-live");
  const hueA = hash % 360;
  const hueB = (hueA + 44) % 360;
  const title = escapeSvgText((track.name || "Unknown Track").slice(0, 18));
  const subtitle = escapeSvgText((track.artist || "Unknown Artist").slice(0, 16));
  const initials = escapeSvgText(
    `${(track.artist || "D")[0] ?? "D"}${(track.name || "S")[0] ?? "S"}`.toUpperCase(),
  );

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 240 240" fill="none">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="240" y2="240" gradientUnits="userSpaceOnUse">
          <stop stop-color="hsl(${hueA} 80% 52%)" />
          <stop offset="1" stop-color="hsl(${hueB} 78% 44%)" />
        </linearGradient>
      </defs>
      <rect width="240" height="240" fill="url(#g)" />
      <rect x="16" y="16" width="208" height="208" rx="20" fill="rgba(16, 24, 40, 0.2)" />
      <text x="120" y="122" text-anchor="middle" fill="white" font-size="52" font-family="Arial, sans-serif" font-weight="700">${initials}</text>
      <text x="120" y="184" text-anchor="middle" fill="rgba(255,255,255,0.92)" font-size="14" font-family="Arial, sans-serif">${title}</text>
      <text x="120" y="202" text-anchor="middle" fill="rgba(255,255,255,0.78)" font-size="12" font-family="Arial, sans-serif">${subtitle}</text>
    </svg>
  `;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function getTrackCoverUrl(track: DigTrack): string {
  const cover = track.album_cover_url || track.image;
  if (cover && cover.trim()) return cover;
  return buildFallbackCover(track);
}

function hasTrackCover(track: DigTrack): boolean {
  const cover = track.album_cover_url || track.image;
  return Boolean(cover && cover.trim());
}

function getTrackAlbumName(track: DigTrack): string | undefined {
  if (typeof track.album === "string") return track.album;
  if (track.album && typeof track.album === "object" && "name" in track.album) {
    return track.album.name;
  }
  return undefined;
}

function isSameTrack(a: DigTrack, b: DigTrack): boolean {
  if (a.id && b.id) return a.id === b.id;
  return normalize(a.name) === normalize(b.name) && normalize(a.artist) === normalize(b.artist);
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

export default function SessionsPage() {
  const [session, setSession] = useState<StoredDigSession | null>(null);
  const [tracks, setTracks] = useState<DigTrack[]>([]);
  const [selectedTrackId, setSelectedTrackId] = useState<string>("");
  const [branchType, setBranchType] = useState<BranchType>("artist_network");
  const [trail, setTrail] = useState<DigTrailResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isActionLoading, setIsActionLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resolvingTrackIds, setResolvingTrackIds] = useState<Record<string, boolean>>({});
  const { currentTrack, isPlaying, pause, play, resume } = useAudioPlayer();
  const attemptedResolveKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const stored = getStoredDigSession();
    if (!stored) return;

    attemptedResolveKeysRef.current.clear();
    setSession(stored);
    setTracks(stored.tracks ?? []);
    const firstTrack = stored.tracks?.find((track) => Boolean(track.preview_url));
    if (firstTrack) setSelectedTrackId(trackKey(firstTrack));
    void fetchTrail(stored.trailId);
  }, []);

  const previewableTracks = useMemo(
    () => tracks.filter((track) => Boolean(track.preview_url)),
    [tracks],
  );

  const selectedTrack = useMemo(
    () => previewableTracks.find((track) => trackKey(track) === selectedTrackId) || previewableTracks[0],
    [previewableTracks, selectedTrackId],
  );

  const resolveTrackMetadata = useCallback(async (track: DigTrack): Promise<DigTrack | null> => {
    const identity = trackKey(track);
    setResolvingTrackIds((prev) => ({ ...prev, [identity]: true }));
    try {
      const resolved = (await resolveImportedTrack({
        name: track.name,
        artist: track.artist || "",
        album: getTrackAlbumName(track),
      })) as DigTrack;

      const mergedTrack = mergeResolvedTrack(track, resolved);
      setTracks((prev) => {
        const next = prev.map((item) => (isSameTrack(item, track) ? mergeResolvedTrack(item, resolved) : item));
        patchStoredDigSession({ tracks: next });
        return next;
      });
      return mergedTrack;
    } catch {
      return null;
    } finally {
      setResolvingTrackIds((prev) => {
        const next = { ...prev };
        delete next[identity];
        return next;
      });
    }
  }, []);

  useEffect(() => {
    const candidates = tracks
      .filter((track) => {
        const identity = trackKey(track);
        if (attemptedResolveKeysRef.current.has(identity)) return false;
        return !track.preview_url || !hasTrackCover(track);
      })
      .slice(0, 5);

    if (candidates.length === 0) return;

    let cancelled = false;
    const hydrate = async () => {
      for (const track of candidates) {
        const identity = trackKey(track);
        attemptedResolveKeysRef.current.add(identity);
        if (cancelled) return;
        await resolveTrackMetadata(track);
      }
    };

    void hydrate();
    return () => {
      cancelled = true;
    };
  }, [tracks, resolveTrackMetadata]);

  async function fetchTrail(trailId: string): Promise<void> {
    try {
      const result = await getDigTrail(trailId);
      setTrail(result);
    } catch (fetchError) {
      console.error(fetchError);
    }
  }

  async function handleLoadNext(): Promise<void> {
    if (!session) return;

    setIsLoading(true);
    setError(null);
    setMessage(null);
    try {
      const result = await getDigSessionNext(session.sessionId, 10);
      attemptedResolveKeysRef.current.clear();
      setTracks(result.tracks);
      const firstPreviewable = result.tracks.find((track) => Boolean(track.preview_url));
      if (firstPreviewable) {
        setSelectedTrackId(trackKey(firstPreviewable));
      }
      patchStoredDigSession({ tracks: result.tracks });
      await fetchTrail(session.trailId);
      setMessage("다음 추천 묶음을 불러왔습니다.");
    } catch (requestError) {
      const messageText =
        requestError instanceof Error
          ? requestError.message
          : "다음 추천 로딩에 실패했습니다.";
      setError(messageText);
    } finally {
      setIsLoading(false);
    }
  }

  async function handleFeedback(
    action: "play" | "skip" | "like" | "save" | "block_track" | "block_artist",
  ): Promise<void> {
    if (!session || !selectedTrack) return;

    setIsActionLoading(true);
    setError(null);
    setMessage(null);
    try {
      await sendDigFeedback({
        sessionId: session.sessionId,
        action,
        trackId: selectedTrack.id,
        trackName: selectedTrack.name,
        artistName: selectedTrack.artist,
      });

      if (action === "save") {
        addTrackToCrate(selectedTrack);
      }

      if (action === "block_track") {
        const nextTracks = tracks.filter(
          (track) => trackKey(track) !== trackKey(selectedTrack),
        );
        setTracks(nextTracks);
        patchStoredDigSession({ tracks: nextTracks });
      }
      setMessage(`피드백 반영: ${action}`);
    } catch (requestError) {
      const messageText =
        requestError instanceof Error
          ? requestError.message
          : "피드백 전송에 실패했습니다.";
      setError(messageText);
    } finally {
      setIsActionLoading(false);
    }
  }

  async function handleDeepDig(): Promise<void> {
    if (!session || !selectedTrack) return;

    setIsLoading(true);
    setError(null);
    setMessage(null);
    try {
      const result: DigBranchResponse = await createDigBranch({
        sessionId: session.sessionId,
        branchType,
        sourceTrackId: selectedTrack.id,
        sourceTrackName: selectedTrack.name,
        sourceArtist: selectedTrack.artist,
        limit: 10,
      });

      const nextSession = patchStoredDigSession({
        branchId: result.branch_id,
        tracks: result.tracks,
      });
      if (nextSession) {
        setSession(nextSession);
      }

      attemptedResolveKeysRef.current.clear();
      setTracks(result.tracks);
      const firstPreviewable = result.tracks.find((track) => Boolean(track.preview_url));
      if (firstPreviewable) {
        setSelectedTrackId(trackKey(firstPreviewable));
      }

      await fetchTrail(session.trailId);
      setMessage(`새 브랜치 생성: ${result.branch_type}`);
    } catch (requestError) {
      const messageText =
        requestError instanceof Error
          ? requestError.message
          : "브랜치 생성에 실패했습니다.";
      setError(messageText);
    } finally {
      setIsLoading(false);
    }
  }

  async function handlePreview(track: DigTrack): Promise<void> {
    let playableTrack = track;
    if (!playableTrack.preview_url || !hasTrackCover(playableTrack)) {
      const resolved = await resolveTrackMetadata(playableTrack);
      if (resolved) playableTrack = resolved;
    }

    if (!playableTrack.preview_url) {
      const youtubeQuery = `${playableTrack.name} ${playableTrack.artist} official audio`.trim();
      try {
        const result = await getYoutubeVideo(youtubeQuery);
        const url = result.videoId
          ? `https://www.youtube.com/watch?v=${result.videoId}`
          : `https://www.youtube.com/results?search_query=${encodeURIComponent(youtubeQuery)}`;
        window.open(url, "_blank", "noopener,noreferrer");
        setMessage("미리듣기 URL이 없어 YouTube 대체 열기를 실행했습니다.");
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
  }

  if (!session) {
    return (
      <div className="page-shell page-enter flex items-center justify-center px-4 py-12 sm:px-6 lg:px-10">
        <div className="glass-panel w-full max-w-xl p-8 text-center">
          <span className="kicker mx-auto">Live Session</span>
          <h1 className="mt-4 font-display text-4xl text-[var(--text-main)]">
            Session Not Started
          </h1>
          <p className="mt-3 text-sm text-[var(--text-sub)]">
            먼저 Discover 화면에서 seed를 선택해 세션을 시작해주세요.
          </p>
          <Link href="/" className="btn-primary mt-6 inline-flex rounded-xl px-5 py-2.5">
            Go to Discover
          </Link>
        </div>
      </div>
    );
  }

  const branchEvents = (trail?.edges ?? []).slice(-5).reverse();
  const progress = Math.min(100, Math.round((selectedTrack?.dig_score ?? 0) * 100));
  const activeTrackKey = selectedTrack ? trackKey(selectedTrack) : "";
  const currentPlaybackKey = currentTrack
    ? `${normalize(currentTrack.name)}::${normalize(currentTrack.artist)}`
    : "";
  const selectedPlaybackKey = selectedTrack
    ? `${normalize(selectedTrack.name)}::${normalize(selectedTrack.artist)}`
    : "";
  const isSelectedTrackPlaying = Boolean(
    selectedTrack && isPlaying && currentPlaybackKey === selectedPlaybackKey,
  );
  const selectedCoverUrl = selectedTrack ? getTrackCoverUrl(selectedTrack) : "";
  const selectedTrackResolving = Boolean(
    selectedTrack && resolvingTrackIds[trackKey(selectedTrack)],
  );

  return (
    <div className="page-shell page-enter space-y-5 px-4 py-5 sm:px-6 lg:px-9 lg:py-7">
      <header className="glass-panel flex flex-col gap-4 p-5 lg:flex-row lg:items-center lg:justify-between lg:p-6">
        <div>
          <p className="kicker">Live Session</p>
          <h1 className="mt-3 font-display text-4xl text-[var(--text-main)] sm:text-5xl">
            Adaptive Dig Console
          </h1>
          <p className="mt-2 text-sm text-[var(--text-sub)]">
            seed: {session.seed.value} · mode: {session.mode}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={branchType}
            onChange={(event) => setBranchType(event.target.value as BranchType)}
            className="field-input w-auto min-w-[170px]"
          >
            <option value="artist_network">artist_network</option>
            <option value="similar_tracks">similar_tracks</option>
            <option value="genre_neighbors">genre_neighbors</option>
            <option value="credit_chain">credit_chain</option>
          </select>
          <button
            type="button"
            onClick={handleDeepDig}
            disabled={isLoading || isActionLoading || !selectedTrack}
            className="btn-secondary rounded-xl px-4 py-2.5 disabled:cursor-not-allowed disabled:opacity-55"
          >
            Deep Dig Branch
          </button>
        </div>
      </header>

      <section className="soft-panel p-5 lg:p-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--text-muted)]">
              Current Path
            </p>
            <p className="mt-1 text-sm text-[var(--text-sub)]">
              {selectedTrack?.name ?? "-"} · {displayScore(selectedTrack?.dig_score)}
            </p>
          </div>
          <p className="font-mono text-sm font-semibold text-[var(--accent)]">{progress}%</p>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-[var(--line)]">
          <div className="h-full rounded-full bg-[var(--accent)]" style={{ width: `${progress}%` }} />
        </div>
        {isLoading && (
          <p className="loading-inline-chip mt-3" role="status" aria-live="polite">
            <Loader2 size={11} className="animate-spin" />
            <span>Searching Tracks</span>
          </p>
        )}
        {error && <p className="mt-3 text-sm font-semibold text-[var(--error)]">{error}</p>}
        {message && <p className="mt-3 text-sm font-semibold text-[var(--ok)]">{message}</p>}
      </section>

      <section className="grid gap-5 xl:grid-cols-[1fr_370px]">
        <div className="soft-panel p-5 lg:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-2xl text-[var(--text-main)]">Recommended Digs</h2>
            <button
              type="button"
              onClick={handleLoadNext}
              disabled={isLoading}
              className="btn-primary rounded-xl px-4 py-2 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isLoading ? "Searching..." : "Next Picks"}
            </button>
          </div>

          <div className="relative">
            {isLoading && (
              <div className="loading-panel-overlay" role="status" aria-live="polite">
                <p className="text-sm font-semibold text-[var(--text-main)]">
                  음원 후보를 다시 탐색 중입니다
                </p>
                <p className="text-xs text-[var(--text-sub)]">
                  새 추천 묶음을 정렬하고 점수를 계산하고 있어요.
                </p>
                <div className="loading-bars mt-1.5" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                  <span />
                </div>
              </div>
            )}

            <div
              className={`space-y-2 transition-opacity ${
                isLoading ? "pointer-events-none opacity-45" : "opacity-100"
              }`}
            >
              {previewableTracks.length === 0 && isLoading ? (
                <RecommendedTrackSkeletonList />
              ) : previewableTracks.length === 0 ? (
                <p className="text-sm text-[var(--text-sub)]">
                  프리뷰 가능한 추천이 아직 없습니다. Next Picks를 눌러주세요.
                </p>
              ) : (
                previewableTracks.map((track) => {
                  const key = trackKey(track);
                  const isActive = key === activeTrackKey;
                  const why = track.why?.[0] ?? "현재 디깅 모드에 맞춘 후보";
                  const coverUrl = getTrackCoverUrl(track);
                  const trackPlaybackKey = `${normalize(track.name)}::${normalize(track.artist)}`;
                  const isTrackPlaying = Boolean(isPlaying && currentPlaybackKey === trackPlaybackKey);
                  const isResolving = Boolean(resolvingTrackIds[key]);

                  return (
                    <div
                      key={key}
                      className={`w-full rounded-xl border px-4 py-3 text-left transition-all ${
                        isActive
                          ? "border-transparent bg-[var(--surface-soft)] shadow-[var(--shadow-card)]"
                          : "border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-soft)]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => setSelectedTrackId(key)}
                          className="flex min-w-0 flex-1 items-center gap-3 text-left"
                        >
                          <div
                            className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[var(--line)] bg-[var(--surface-soft)]"
                            style={{
                              backgroundImage: `url(${coverUrl})`,
                              backgroundSize: "cover",
                              backgroundPosition: "center",
                            }}
                          />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-[var(--text-main)]">
                              {track.name}
                            </p>
                            <p className="truncate text-xs text-[var(--text-sub)]">{track.artist}</p>
                            <p className="mt-1 line-clamp-1 text-[11px] text-[var(--text-muted)]">{why}</p>
                            <p className="mt-1 text-[10px] font-semibold uppercase tracking-[0.09em] text-[var(--accent-cool)]">
                              {isResolving ? "Resolving..." : "Preview Ready"}
                            </p>
                          </div>
                        </button>

                        <div className="flex shrink-0 items-center gap-2">
                          <span className="font-mono text-sm font-bold text-[var(--accent)]">
                            {displayScore(track.dig_score)}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedTrackId(key);
                              void handlePreview(track);
                            }}
                            disabled={isResolving}
                            className="btn-secondary flex h-8 min-w-[84px] items-center justify-center gap-1 rounded-lg px-2 text-[11px] disabled:cursor-not-allowed disabled:opacity-55"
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
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="soft-panel p-4 sm:p-5">
            <h3 className="font-display text-xl text-[var(--text-main)]">Now Previewing</h3>
            {selectedTrack ? (
              <>
                <div className="mt-3 flex items-center gap-3">
                  <div
                    className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--surface-soft)]"
                    style={{
                      backgroundImage: `url(${selectedCoverUrl})`,
                      backgroundSize: "cover",
                      backgroundPosition: "center",
                    }}
                  >
                    {!selectedCoverUrl && <Music2 size={18} className="text-[var(--text-sub)]" />}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[var(--text-main)]">
                      {selectedTrack.name}
                    </p>
                    <p className="truncate text-xs text-[var(--text-sub)]">{selectedTrack.artist}</p>
                    <p className="mt-1 text-xs text-[var(--text-sub)]">
                      score {displayScore(selectedTrack.dig_score)} · rarity{" "}
                      {displayScore(selectedTrack.score_components?.rarity)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handlePreview(selectedTrack)}
                  disabled={selectedTrackResolving}
                  className="btn-primary mt-3 w-full rounded-xl px-3 py-2.5 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {selectedTrackResolving
                    ? "Finding Preview..."
                    : selectedTrack.preview_url
                    ? isSelectedTrackPlaying
                      ? "Pause Preview"
                      : "Play Preview"
                    : "Find Preview"}
                </button>
              </>
            ) : (
              <p className="mt-2 text-xs text-[var(--text-sub)]">추천 트랙이 없습니다.</p>
            )}
          </div>

          <div className="soft-panel p-4 sm:p-5">
            <h3 className="font-display text-xl text-[var(--text-main)]">Branch Map</h3>
            {branchEvents.length === 0 ? (
              <p className="mt-2 text-xs text-[var(--text-sub)]">trail 이벤트가 아직 없습니다.</p>
            ) : (
              <div className="mt-3 space-y-2">
                {branchEvents.map((edge, index) => (
                  <p
                    key={`${edge.created_at}-${index}`}
                    className="rounded-lg border border-[var(--line)] bg-[var(--surface-soft)] px-2.5 py-2 text-xs text-[var(--text-sub)]"
                  >
                    {trimNodeId(edge.from)} → {trimNodeId(edge.to)} ({edge.relation})
                  </p>
                ))}
              </div>
            )}
          </div>

          <div className="soft-panel p-4 sm:p-5">
            <h3 className="font-display text-xl text-[var(--text-main)]">Quick Feedback</h3>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <FeedbackButton
                label="Like"
                disabled={isActionLoading || !selectedTrack}
                onClick={() => handleFeedback("like")}
              />
              <FeedbackButton
                label="Skip"
                disabled={isActionLoading || !selectedTrack}
                onClick={() => handleFeedback("skip")}
              />
              <FeedbackButton
                label="Save"
                disabled={isActionLoading || !selectedTrack}
                onClick={() => handleFeedback("save")}
              />
              <FeedbackButton
                label="Block"
                disabled={isActionLoading || !selectedTrack}
                onClick={() => handleFeedback("block_track")}
              />
            </div>
            <p className="mt-3 text-[11px] text-[var(--text-sub)]">
              Saved는 Crate로 누적되고, Block은 현재 세션 후보에서 제거됩니다.
            </p>
            <Link href="/trail" className="btn-ghost mt-3 inline-flex rounded-lg px-2 py-1.5">
              Open Trail / Crate
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}

function RecommendedTrackSkeletonList() {
  return (
    <div className="space-y-2">
      {Array.from({ length: 6 }).map((_, index) => (
        <div
          key={`recommended-track-skeleton-${index}`}
          className="rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="loading-shimmer h-3.5 w-[72%] rounded-md" />
              <div className="loading-shimmer mt-2 h-2.5 w-[40%] rounded-md" />
              <div className="loading-shimmer mt-2 h-2.5 w-[62%] rounded-md" />
            </div>
            <div className="loading-shimmer h-4 w-10 rounded-md" />
          </div>
        </div>
      ))}
    </div>
  );
}

function FeedbackButton({
  label,
  disabled,
  onClick,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="btn-secondary rounded-xl px-3 py-2 disabled:cursor-not-allowed disabled:opacity-55"
    >
      {label}
    </button>
  );
}
