"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import {
  exportCrateToSpotify,
  getDigTrail,
  getSpotifyAuthorizeUrl,
  getSpotifyConnectionStatus,
  resumeDigTrail,
  type DigTrailResponse,
  type DigTrack,
} from "@/lib/api";
import {
  formatSeedLabel,
  getCrateTracks,
  getStoredDigSession,
  getTrailHistory,
  removeTrackFromCrate,
  saveSessionFromResponse,
  type StoredDigSession,
  type TrailHistoryItem,
} from "@/lib/digSessionStore";

function crateTrackId(track: DigTrack): string {
  return track.id || `${track.name} - ${track.artist}`;
}

function extractSpotifyTrackId(track: DigTrack): string | null {
  const spotifyId = track.spotify_id?.trim();
  if (spotifyId) {
    if (spotifyId.startsWith("spotify:track:")) {
      return spotifyId.replace("spotify:track:", "");
    }
    return spotifyId;
  }

  const id = track.id?.trim();
  if (!id) return null;
  if (id.startsWith("spotify:track:")) {
    return id.replace("spotify:track:", "");
  }
  if (/^[A-Za-z0-9]{22}$/.test(id)) {
    return id;
  }
  return null;
}

export default function TrailPage() {
  return (
    <Suspense fallback={<TrailPageFallback />}>
      <TrailPageContent />
    </Suspense>
  );
}

function TrailPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [session, setSession] = useState<StoredDigSession | null>(null);
  const [trail, setTrail] = useState<DigTrailResponse | null>(null);
  const [history, setHistory] = useState<TrailHistoryItem[]>([]);
  const [crateTracks, setCrateTracks] = useState<DigTrack[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isResuming, setIsResuming] = useState(false);
  const [isConnectingSpotify, setIsConnectingSpotify] = useState(false);
  const [isExportingSpotify, setIsExportingSpotify] = useState(false);
  const [spotifyConnected, setSpotifyConnected] = useState(false);
  const [spotifyExpiresAt, setSpotifyExpiresAt] = useState<string | null>(null);
  const [playlistUrl, setPlaylistUrl] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const stored = getStoredDigSession();
    setSession(stored);
    setHistory(getTrailHistory());
    setCrateTracks(getCrateTracks());

    if (stored?.trailId) {
      void fetchTrail(stored.trailId);
    }
    void refreshSpotifyStatus();
  }, []);

  useEffect(() => {
    const connected = searchParams.get("spotify");
    const spotifyError = searchParams.get("spotify_error");

    if (connected === "connected") {
      setMessage("Spotify 연결이 완료되었습니다.");
      setError(null);
      void refreshSpotifyStatus();
      router.replace("/trail");
      return;
    }

    if (spotifyError) {
      setError(`Spotify 연결 실패: ${spotifyError}`);
      router.replace("/trail");
    }
  }, [router, searchParams]);

  async function refreshSpotifyStatus(): Promise<void> {
    try {
      const status = await getSpotifyConnectionStatus();
      setSpotifyConnected(status.connected);
      setSpotifyExpiresAt(status.expires_at);
    } catch (statusError) {
      console.error(statusError);
      setSpotifyConnected(false);
      setSpotifyExpiresAt(null);
    }
  }

  async function fetchTrail(trailId: string): Promise<void> {
    setIsLoading(true);
    setError(null);
    try {
      const result = await getDigTrail(trailId);
      setTrail(result);
    } catch (fetchError) {
      const messageText =
        fetchError instanceof Error
          ? fetchError.message
          : "Trail 정보를 가져오지 못했습니다.";
      setError(messageText);
    } finally {
      setIsLoading(false);
    }
  }

  async function handleResumeTrail(): Promise<void> {
    if (!session) return;

    setIsResuming(true);
    setMessage(null);
    setError(null);
    try {
      const resumed = await resumeDigTrail({
        trailId: session.trailId,
        mode: session.mode,
        limit: 10,
      });
      saveSessionFromResponse(resumed);
      setMessage("Trail을 기반으로 새 세션을 시작했습니다.");
      router.push("/sessions");
    } catch (resumeError) {
      const messageText =
        resumeError instanceof Error
          ? resumeError.message
          : "Trail 재시작에 실패했습니다.";
      setError(messageText);
    } finally {
      setIsResuming(false);
    }
  }

  async function handleConnectSpotify(): Promise<void> {
    setIsConnectingSpotify(true);
    setError(null);
    try {
      const authorizeUrl = await getSpotifyAuthorizeUrl("/trail");
      window.location.assign(authorizeUrl);
    } catch (connectError) {
      const messageText =
        connectError instanceof Error
          ? connectError.message
          : "Spotify 연결 URL을 가져오지 못했습니다.";
      setError(messageText);
      setIsConnectingSpotify(false);
    }
  }

  async function handleExportSpotify(): Promise<void> {
    setError(null);
    setMessage(null);
    setPlaylistUrl(null);

    if (!spotifyConnected) {
      setError("Spotify 연결이 필요합니다.");
      return;
    }

    if (exportableTrackIds.length === 0) {
      setError("Spotify ID가 있는 트랙이 없어 내보낼 수 없습니다.");
      return;
    }

    setIsExportingSpotify(true);
    try {
      const result = await exportCrateToSpotify(exportableTrackIds);
      const nextPlaylistUrl =
        typeof result.playlist_url === "string" ? result.playlist_url : null;
      setPlaylistUrl(nextPlaylistUrl);
      setMessage(
        nextPlaylistUrl
          ? "Spotify 플레이리스트를 생성했습니다."
          : "Spotify 내보내기가 완료되었습니다.",
      );
      await refreshSpotifyStatus();
    } catch (exportError) {
      const messageText =
        exportError instanceof Error
          ? exportError.message
          : "Spotify 내보내기에 실패했습니다.";
      setError(messageText);
    } finally {
      setIsExportingSpotify(false);
    }
  }

  const relationSummary = useMemo(() => {
    const counter = new Map<string, number>();
    for (const edge of trail?.edges ?? []) {
      counter.set(edge.relation, (counter.get(edge.relation) ?? 0) + 1);
    }
    return [...counter.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
  }, [trail]);

  const crateBuckets = useMemo(() => {
    const warmUp = crateTracks.filter((track) => (track.dig_score ?? 0) >= 0.75);
    const deepPicks = crateTracks.filter(
      (track) => (track.dig_score ?? 0) >= 0.6 && (track.dig_score ?? 0) < 0.75,
    );
    const weirdFinds = crateTracks.filter((track) => (track.dig_score ?? 0) < 0.6);
    return { warmUp, deepPicks, weirdFinds };
  }, [crateTracks]);

  const exportableTrackIds = useMemo(() => {
    const uniqueIds = new Set<string>();
    for (const track of crateTracks) {
      const spotifyId = extractSpotifyTrackId(track);
      if (spotifyId) {
        uniqueIds.add(spotifyId);
      }
    }
    return [...uniqueIds];
  }, [crateTracks]);

  const exportHealth = useMemo(() => {
    if (crateTracks.length === 0) return 0;
    return Math.round((exportableTrackIds.length / crateTracks.length) * 100);
  }, [crateTracks.length, exportableTrackIds.length]);

  const rareFinds = useMemo(() => {
    return crateTracks.filter(
      (track) =>
        (typeof track.popularity === "number" && track.popularity <= 40) ||
        (track.score_components?.rarity ?? 0) >= 0.7,
    ).length;
  }, [crateTracks]);

  const handleRemoveCrateTrack = (track: DigTrack) => {
    const next = removeTrackFromCrate(crateTrackId(track));
    setCrateTracks(next);
  };

  return (
    <div className="page-shell page-enter space-y-5 px-4 py-5 sm:px-6 lg:px-9 lg:py-7">
      <header className="glass-panel flex flex-col gap-4 p-5 lg:flex-row lg:items-end lg:justify-between lg:p-6">
        <div>
          <p className="kicker">Trail Lab</p>
          <h1 className="mt-3 font-display text-4xl text-[var(--text-main)] sm:text-5xl">
            Trail & Crate Workspace
          </h1>
          <p className="mt-2 text-sm text-[var(--text-sub)]">
            탐색 이력을 저장하고 crate를 정리한 뒤 바로 Spotify로 내보낼 수 있습니다.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => session?.trailId && fetchTrail(session.trailId)}
            disabled={isLoading || !session}
            className="btn-secondary rounded-xl px-4 py-2.5 disabled:cursor-not-allowed disabled:opacity-55"
          >
            Sync Trail
          </button>
          <button
            type="button"
            onClick={handleResumeTrail}
            disabled={isResuming || !session}
            className="btn-primary rounded-xl px-4 py-2.5 disabled:cursor-not-allowed disabled:opacity-55"
          >
            {isResuming ? "Resuming..." : "Resume Trail"}
          </button>
        </div>
      </header>

      <section className="stagger-in grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <MetricCard label="Saved Trails" value={String(history.length)} sub="세션 히스토리 누적" />
        <MetricCard label="Rare Finds" value={String(rareFinds)} sub="rarity 기준 후보" />
        <MetricCard label="Export Health" value={`${exportHealth}%`} sub={`${crateTracks.length} tracks in crate`} />
      </section>

      {error && <p className="text-sm font-semibold text-[var(--error)]">{error}</p>}
      {message && <p className="text-sm font-semibold text-[var(--ok)]">{message}</p>}

      <section className="grid gap-5 xl:grid-cols-[1fr_390px]">
        <div className="space-y-5">
          <div className="soft-panel p-5 lg:p-6">
            <h2 className="font-display text-2xl text-[var(--text-main)]">Trail Timeline</h2>
            <p className="mt-1 text-xs text-[var(--text-sub)]">
              최근 dig route와 branch 이동 기록입니다.
            </p>
            {history.length === 0 ? (
              <p className="mt-4 text-sm text-[var(--text-sub)]">저장된 trail이 없습니다.</p>
            ) : (
              <div className="mt-4 space-y-2">
                {history.map((item) => (
                  <div
                    key={item.trailId}
                    className="flex items-center justify-between rounded-xl border border-[var(--line)] bg-[var(--surface-soft)] px-4 py-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[var(--text-main)]">
                        {item.seedLabel}
                      </p>
                      <p className="text-xs text-[var(--text-sub)]">
                        {new Date(item.createdAt).toLocaleString()}
                      </p>
                    </div>
                    <span className="font-mono text-xs font-bold uppercase text-[var(--accent)]">
                      {item.mode}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="soft-panel p-5 lg:p-6">
            <h2 className="font-display text-2xl text-[var(--text-main)]">Cluster Atlas</h2>
            <p className="mt-1 text-xs text-[var(--text-sub)]">
              최근 trail에서 많이 등장한 relation 타입입니다.
            </p>
            {trail && (
              <p className="mt-3 text-xs text-[var(--text-sub)]">
                seed: {formatSeedLabel(trail.seed)} · nodes {trail.nodes.length} / edges{" "}
                {trail.edges.length}
              </p>
            )}
            {relationSummary.length === 0 ? (
              <p className="mt-4 text-sm text-[var(--text-sub)]">
                trail relation 데이터가 아직 부족합니다.
              </p>
            ) : (
              <ul className="mt-4 space-y-2">
                {relationSummary.map(([relation, count]) => (
                  <li
                    key={relation}
                    className="rounded-lg border border-[var(--line)] bg-[var(--surface-soft)] px-3 py-2 text-sm text-[var(--text-main)]"
                  >
                    {relation} / {count} edges
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="space-y-4">
          <div className="soft-panel p-4 sm:p-5">
            <h3 className="font-display text-xl text-[var(--text-main)]">Crate Buckets</h3>
            <p className="mt-1 text-xs text-[var(--text-sub)]">추천 결과를 성향별로 분류합니다.</p>
            <div className="mt-3 space-y-2">
              <BucketRow label="Warm Up" count={crateBuckets.warmUp.length} />
              <BucketRow label="Deep Picks" count={crateBuckets.deepPicks.length} />
              <BucketRow label="Weird Finds" count={crateBuckets.weirdFinds.length} />
            </div>
          </div>

          <div className="soft-panel p-4 sm:p-5">
            <h3 className="font-display text-xl text-[var(--text-main)]">Playlist Draft</h3>
            {crateTracks.length === 0 ? (
              <p className="mt-2 text-sm text-[var(--text-sub)]">
                sessions에서 Save를 누르면 draft가 만들어집니다.
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {crateTracks.slice(0, 6).map((track, index) => (
                  <li
                    key={crateTrackId(track)}
                    className="flex items-center justify-between gap-3 rounded-lg border border-[var(--line)] bg-[var(--surface-soft)] px-3 py-2"
                  >
                    <span className="min-w-0 break-words text-xs text-[var(--text-main)]">
                      {index + 1}. {track.artist} - {track.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemoveCrateTrack(track)}
                      className="btn-ghost rounded-lg px-2 py-1"
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-xs text-[var(--text-sub)]">{crateTracks.length} tracks · draft ready</p>
          </div>

          <div className="glass-panel p-4 sm:p-5">
            <h3 className="font-display text-xl text-[var(--text-main)]">Publish Panel</h3>
            <p className="mt-1 text-xs text-[var(--text-sub)]">
              Spotify 연결 후 crate 트랙을 플레이리스트로 발행합니다.
            </p>
            <p className="mt-2 text-[11px] text-[var(--text-sub)]">
              Spotify: {spotifyConnected ? "Connected" : "Not Connected"}
              {spotifyExpiresAt
                ? ` · expires ${new Date(spotifyExpiresAt).toLocaleTimeString()}`
                : ""}
            </p>

            <div className="mt-3 flex flex-col gap-2">
              <button
                type="button"
                onClick={handleConnectSpotify}
                disabled={isConnectingSpotify}
                className="btn-secondary rounded-xl px-4 py-2.5 disabled:cursor-not-allowed disabled:opacity-55"
              >
                {isConnectingSpotify ? "Connecting..." : "Connect Spotify"}
              </button>

              <button
                type="button"
                onClick={handleExportSpotify}
                disabled={
                  isExportingSpotify || !spotifyConnected || exportableTrackIds.length === 0
                }
                className="btn-primary rounded-xl px-4 py-2.5 disabled:cursor-not-allowed disabled:opacity-55"
              >
                {isExportingSpotify
                  ? "Exporting..."
                  : `Export to Spotify (${exportableTrackIds.length})`}
              </button>

              {playlistUrl && (
                <a
                  href={playlistUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-ghost rounded-lg px-2 py-1 text-center"
                >
                  Open Created Playlist
                </a>
              )}

              <Link href="/sessions" className="btn-ghost rounded-lg px-2 py-1 text-center">
                Back to Session
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

function TrailPageFallback() {
  return (
    <div className="page-shell page-enter flex min-h-screen items-center justify-center px-4 py-10 sm:px-6 lg:px-9 lg:py-7">
      <div className="glass-panel w-full max-w-md p-6 text-center">
        <p className="kicker mx-auto">Trail Lab</p>
        <h1 className="mt-3 font-display text-3xl text-[var(--text-main)]">Loading Workspace</h1>
        <p className="mt-3 text-sm text-[var(--text-sub)]">Preparing your trail and crate data...</p>
      </div>
    </div>
  );
}

function MetricCard({
  label,
  value,
  sub,
}: {
  label: string;
  value: string;
  sub: string;
}) {
  return (
    <div className="soft-panel p-4 sm:p-5">
      <p className="text-xs text-[var(--text-sub)]">{label}</p>
      <p className="mt-2 font-display text-4xl text-[var(--text-main)] sm:text-5xl">{value}</p>
      <p className="mt-1 text-xs font-semibold text-[var(--accent-cool)]">{sub}</p>
    </div>
  );
}

function BucketRow({ label, count }: { label: string; count: number }) {
  return (
    <div className="flex items-center justify-between rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2">
      <span className="text-xs text-[var(--text-main)]">{label}</span>
      <span className="font-mono text-xs font-bold text-[var(--accent)]">{count}</span>
    </div>
  );
}
