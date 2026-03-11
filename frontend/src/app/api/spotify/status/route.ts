import { NextRequest, NextResponse } from "next/server";

function isExpired(expiresAt: string | undefined): boolean {
  if (!expiresAt) return true;
  const expiresAtMs = Date.parse(expiresAt);
  if (Number.isNaN(expiresAtMs)) return true;
  return expiresAtMs <= Date.now() + 60_000;
}

export async function GET(request: NextRequest) {
  const accessToken = request.cookies.get("spotify_access_token")?.value;
  const refreshToken = request.cookies.get("spotify_refresh_token")?.value;
  const expiresAt = request.cookies.get("spotify_token_expires_at")?.value;

  const hasUsableAccessToken = Boolean(accessToken) && !isExpired(expiresAt);
  const connected = hasUsableAccessToken || Boolean(refreshToken);

  return NextResponse.json({
    connected,
    expires_at: expiresAt ?? null,
  });
}
