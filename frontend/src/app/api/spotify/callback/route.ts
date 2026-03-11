import { NextRequest, NextResponse } from "next/server";

type SpotifyTokenResponse = {
  access_token: string;
  token_type: string;
  scope: string;
  expires_in: number;
  refresh_token?: string;
};

const DEFAULT_REQUIRED_SCOPES = ["playlist-modify-private"];

function sanitizeNextPath(nextPath: string | undefined): string {
  if (!nextPath) return "/trail";
  if (!nextPath.startsWith("/") || nextPath.startsWith("//")) {
    return "/trail";
  }
  return nextPath;
}

function createRedirect(url: URL, nextPath: string, params: Record<string, string>) {
  const target = new URL(nextPath, url);
  for (const [key, value] of Object.entries(params)) {
    target.searchParams.set(key, value);
  }
  return target;
}

function parseScopeSet(scopeValue: string | undefined): Set<string> {
  if (!scopeValue) return new Set();
  return new Set(
    scopeValue
      .split(" ")
      .map((scope) => scope.trim())
      .filter(Boolean),
  );
}

function resolveRequiredScopes(): string[] {
  const raw = process.env.SPOTIFY_OAUTH_SCOPES;
  if (!raw) return DEFAULT_REQUIRED_SCOPES;
  const parsed = raw
    .split(/[,\s]+/)
    .map((scope) => scope.trim())
    .filter(Boolean);
  return parsed.length > 0 ? parsed : DEFAULT_REQUIRED_SCOPES;
}

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const error = url.searchParams.get("error");
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const storedState = request.cookies.get("spotify_oauth_state")?.value;
  const pkceVerifier = request.cookies.get("spotify_oauth_pkce_verifier")?.value;
  const returnTo = sanitizeNextPath(
    request.cookies.get("spotify_oauth_return_to")?.value,
  );

  if (error) {
    return NextResponse.redirect(
      createRedirect(url, returnTo, { spotify_error: error }),
    );
  }

  if (!code) {
    return NextResponse.redirect(
      createRedirect(url, returnTo, { spotify_error: "missing_code" }),
    );
  }

  if (!state || !storedState || state !== storedState) {
    return NextResponse.redirect(
      createRedirect(url, returnTo, { spotify_error: "state_mismatch" }),
    );
  }

  if (!pkceVerifier) {
    return NextResponse.redirect(
      createRedirect(url, returnTo, { spotify_error: "pkce_verifier_missing" }),
    );
  }

  const clientId = process.env.SPOTIFY_CLIENT_ID;
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;
  const redirectUri = process.env.SPOTIFY_REDIRECT_URI;

  if (!clientId || !clientSecret || !redirectUri) {
    return NextResponse.json(
      { error: "Missing Spotify environment variables." },
      { status: 500 },
    );
  }

  const tokenResponse = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
      code_verifier: pkceVerifier,
    }),
  });

  if (!tokenResponse.ok) {
    return NextResponse.redirect(
      createRedirect(url, returnTo, { spotify_error: "token_exchange_failed" }),
    );
  }

  const tokenPayload = (await tokenResponse.json()) as SpotifyTokenResponse;
  if (!tokenPayload.access_token) {
    return NextResponse.redirect(
      createRedirect(url, returnTo, { spotify_error: "invalid_token_response" }),
    );
  }

  const requiredScopes = resolveRequiredScopes();
  const grantedScopes = parseScopeSet(tokenPayload.scope);
  const missingScope = requiredScopes.find((scope) => !grantedScopes.has(scope));
  if (missingScope) {
    return NextResponse.redirect(
      createRedirect(url, returnTo, { spotify_error: "missing_required_scope" }),
    );
  }

  const expiresAt = new Date(
    Date.now() + tokenPayload.expires_in * 1000,
  ).toISOString();

  const response = NextResponse.redirect(
    createRedirect(url, returnTo, { spotify: "connected" }),
  );

  response.cookies.set("spotify_access_token", tokenPayload.access_token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: tokenPayload.expires_in,
    path: "/",
  });
  if (tokenPayload.refresh_token) {
    response.cookies.set("spotify_refresh_token", tokenPayload.refresh_token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 60 * 60 * 24 * 30,
      path: "/",
    });
  }
  response.cookies.set("spotify_token_expires_at", expiresAt, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 30,
    path: "/",
  });

  response.cookies.set("spotify_oauth_state", "", { maxAge: 0, path: "/" });
  response.cookies.set("spotify_oauth_return_to", "", { maxAge: 0, path: "/" });
  response.cookies.set("spotify_oauth_pkce_verifier", "", { maxAge: 0, path: "/" });
  return response;
}
