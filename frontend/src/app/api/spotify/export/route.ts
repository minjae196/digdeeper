import { NextRequest, NextResponse } from "next/server";

type ExportRequestBody = {
  track_ids?: string[];
};

type SpotifyRefreshResponse = {
  access_token: string;
  token_type: string;
  scope: string;
  expires_in: number;
  refresh_token?: string;
};

function isExpired(expiresAt: string | undefined): boolean {
  if (!expiresAt) return true;
  const expiresAtMs = Date.parse(expiresAt);
  if (Number.isNaN(expiresAtMs)) return true;
  return expiresAtMs <= Date.now() + 60_000;
}

async function refreshSpotifyToken(refreshToken: string) {
  const clientId = process.env.SPOTIFY_CLIENT_ID;
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error("Missing Spotify environment variables.");
  }

  const response = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    }),
  });

  if (!response.ok) {
    throw new Error("Failed to refresh Spotify access token.");
  }

  const payload = (await response.json()) as SpotifyRefreshResponse;
  if (!payload.access_token) {
    throw new Error("Spotify refresh response missing access_token.");
  }
  return payload;
}

export async function POST(request: NextRequest) {
  const body = (await request.json()) as ExportRequestBody;
  const trackIds = Array.isArray(body.track_ids)
    ? body.track_ids.filter((id): id is string => typeof id === "string")
    : [];

  if (trackIds.length === 0) {
    return NextResponse.json(
      { error: "No Spotify track IDs provided." },
      { status: 400 },
    );
  }

  let accessToken = request.cookies.get("spotify_access_token")?.value;
  let refreshToken = request.cookies.get("spotify_refresh_token")?.value;
  const expiresAt = request.cookies.get("spotify_token_expires_at")?.value;

  let refreshed: SpotifyRefreshResponse | null = null;
  if (!accessToken || isExpired(expiresAt)) {
    if (!refreshToken) {
      return NextResponse.json(
        { error: "Spotify connection required. Connect Spotify first." },
        { status: 401 },
      );
    }
    try {
      refreshed = await refreshSpotifyToken(refreshToken);
      accessToken = refreshed.access_token;
      refreshToken = refreshed.refresh_token ?? refreshToken;
    } catch (refreshError) {
      const detail =
        refreshError instanceof Error
          ? refreshError.message
          : "Failed to refresh Spotify token.";
      return NextResponse.json({ error: detail }, { status: 401 });
    }
  }

  const apiBaseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
  const internalApiKey = process.env.ML_INTERNAL_API_KEY;
  const forwardHeaders: Record<string, string> = { "Content-Type": "application/json" };
  if (internalApiKey) {
    forwardHeaders["X-Internal-API-Key"] = internalApiKey;
  }
  const exportResponse = await fetch(`${apiBaseUrl}/export/spotify`, {
    method: "POST",
    headers: forwardHeaders,
    body: JSON.stringify({
      token: accessToken,
      track_ids: trackIds.map((trackId) => trackId.trim()).filter(Boolean),
    }),
  });

  const payload = (await exportResponse.json()) as Record<string, unknown>;
  if (!exportResponse.ok) {
    const detail =
      (typeof payload.detail === "string" && payload.detail) ||
      (typeof payload.error === "string" && payload.error) ||
      "Failed to export Spotify playlist.";
    return NextResponse.json({ error: detail }, { status: exportResponse.status });
  }

  const response = NextResponse.json(payload);
  if (refreshed) {
    const refreshedExpiresAt = new Date(
      Date.now() + refreshed.expires_in * 1000,
    ).toISOString();
    response.cookies.set("spotify_access_token", refreshed.access_token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: refreshed.expires_in,
      path: "/",
    });
    response.cookies.set("spotify_token_expires_at", refreshedExpiresAt, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 60 * 60 * 24 * 30,
      path: "/",
    });
    if (refreshToken) {
      response.cookies.set("spotify_refresh_token", refreshToken, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        maxAge: 60 * 60 * 24 * 30,
        path: "/",
      });
    }
  }
  return response;
}
