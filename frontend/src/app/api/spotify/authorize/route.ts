import { createHash, randomBytes } from "crypto";
import { NextRequest, NextResponse } from "next/server";

const DEFAULT_SPOTIFY_SCOPES = ["playlist-modify-private"];

function resolveScopes(): string[] {
  const raw = process.env.SPOTIFY_OAUTH_SCOPES;
  if (!raw) return DEFAULT_SPOTIFY_SCOPES;
  const parsed = raw
    .split(/[,\s]+/)
    .map((scope) => scope.trim())
    .filter(Boolean);
  return parsed.length > 0 ? parsed : DEFAULT_SPOTIFY_SCOPES;
}

function sanitizeNextPath(nextPath: string | null): string {
  if (!nextPath) return "/trail";
  if (!nextPath.startsWith("/") || nextPath.startsWith("//")) {
    return "/trail";
  }
  return nextPath;
}

function toBase64Url(value: Buffer): string {
  return value
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function createCodeVerifier(): string {
  return toBase64Url(randomBytes(64));
}

function createCodeChallenge(codeVerifier: string): string {
  return toBase64Url(createHash("sha256").update(codeVerifier).digest());
}

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const nextPath = sanitizeNextPath(url.searchParams.get("next"));
  const clientId = process.env.SPOTIFY_CLIENT_ID;
  const redirectUri = process.env.SPOTIFY_REDIRECT_URI;
  const scopes = resolveScopes();

  if (!clientId || !redirectUri) {
    return NextResponse.json(
      { error: "Missing Spotify environment variables." },
      { status: 500 }
    );
  }

  const codeVerifier = createCodeVerifier();
  const codeChallenge = createCodeChallenge(codeVerifier);
  const state = randomBytes(16).toString("hex");
  const params = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: scopes.join(" "),
    state,
    code_challenge_method: "S256",
    code_challenge: codeChallenge,
  });

  const response = NextResponse.json({
    url: `https://accounts.spotify.com/authorize?${params.toString()}`,
  });

  response.cookies.set("spotify_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 600,
    path: "/",
  });
  response.cookies.set("spotify_oauth_return_to", nextPath, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 600,
    path: "/",
  });
  response.cookies.set("spotify_oauth_pkce_verifier", codeVerifier, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 600,
    path: "/",
  });

  return response;
}
