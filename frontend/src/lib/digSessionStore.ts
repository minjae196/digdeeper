import type {
  DigMode,
  DigSeed,
  DigSessionResponse,
  DigTrack,
} from "@/lib/api";

const DIG_SESSION_KEY = "dig_session_state_v2";
const DIG_TRAIL_HISTORY_KEY = "dig_trail_history_v2";
const DIG_CRATE_KEY = "dig_crate_tracks_v2";

export interface StoredDigSession {
  sessionId: string;
  trailId: string;
  branchId: string;
  mode: DigMode;
  seed: DigSeed;
  tracks: DigTrack[];
  updatedAt: string;
}

export interface TrailHistoryItem {
  trailId: string;
  seedLabel: string;
  mode: DigMode;
  createdAt: string;
}

function isBrowser(): boolean {
  return typeof window !== "undefined";
}

function safeJsonParse<T>(value: string | null, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export function getStoredDigSession(): StoredDigSession | null {
  if (!isBrowser()) return null;
  return safeJsonParse<StoredDigSession | null>(
    window.localStorage.getItem(DIG_SESSION_KEY),
    null,
  );
}

export function setStoredDigSession(value: StoredDigSession): void {
  if (!isBrowser()) return;
  window.localStorage.setItem(DIG_SESSION_KEY, JSON.stringify(value));
}

export function saveSessionFromResponse(
  session: DigSessionResponse,
): StoredDigSession {
  const normalized: StoredDigSession = {
    sessionId: session.session_id,
    trailId: session.trail_id,
    branchId: session.branch_id,
    mode: session.mode,
    seed: session.seed,
    tracks: session.tracks ?? [],
    updatedAt: new Date().toISOString(),
  };
  setStoredDigSession(normalized);
  appendTrailHistory({
    trailId: normalized.trailId,
    seedLabel: formatSeedLabel(normalized.seed),
    mode: normalized.mode,
    createdAt: normalized.updatedAt,
  });
  return normalized;
}

export function patchStoredDigSession(
  patch: Partial<StoredDigSession>,
): StoredDigSession | null {
  const current = getStoredDigSession();
  if (!current) return null;
  const next = { ...current, ...patch, updatedAt: new Date().toISOString() };
  setStoredDigSession(next);
  return next;
}

export function getTrailHistory(): TrailHistoryItem[] {
  if (!isBrowser()) return [];
  return safeJsonParse<TrailHistoryItem[]>(
    window.localStorage.getItem(DIG_TRAIL_HISTORY_KEY),
    [],
  );
}

export function appendTrailHistory(item: TrailHistoryItem): void {
  if (!isBrowser()) return;
  const history = getTrailHistory();
  const withoutDuplicate = history.filter(
    (existing) => existing.trailId !== item.trailId,
  );
  const next = [item, ...withoutDuplicate].slice(0, 12);
  window.localStorage.setItem(DIG_TRAIL_HISTORY_KEY, JSON.stringify(next));
}

export function getCrateTracks(): DigTrack[] {
  if (!isBrowser()) return [];
  return safeJsonParse<DigTrack[]>(
    window.localStorage.getItem(DIG_CRATE_KEY),
    [],
  );
}

export function addTrackToCrate(track: DigTrack): DigTrack[] {
  if (!isBrowser()) return [];
  const current = getCrateTracks();
  const trackId = track.id || `${track.name} - ${track.artist}`;
  const next = [
    track,
    ...current.filter((existing) => {
      const existingId = existing.id || `${existing.name} - ${existing.artist}`;
      return existingId !== trackId;
    }),
  ].slice(0, 60);
  window.localStorage.setItem(DIG_CRATE_KEY, JSON.stringify(next));
  return next;
}

export function removeTrackFromCrate(trackId: string): DigTrack[] {
  if (!isBrowser()) return [];
  const next = getCrateTracks().filter((track) => {
    const id = track.id || `${track.name} - ${track.artist}`;
    return id !== trackId;
  });
  window.localStorage.setItem(DIG_CRATE_KEY, JSON.stringify(next));
  return next;
}

export function formatSeedLabel(seed: DigSeed): string {
  if (seed.type === "track") {
    return seed.artist ? `${seed.value} - ${seed.artist}` : seed.value;
  }
  return seed.value;
}
