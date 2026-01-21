import { createClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";

type SpotifyTokenResponse = {
  access_token: string;
  token_type: string;
  scope: string;
  expires_in: number;
  refresh_token?: string;
};

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const error = url.searchParams.get("error");
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const storedState = request.cookies.get("spotify_oauth_state")?.value;

  if (error) {
    return NextResponse.redirect(new URL(`/?spotify_error=${error}`, url));
  }

  if (!code) {
    return NextResponse.redirect(new URL("/?spotify_error=missing_code", url));
  }

  if (!state || !storedState || state !== storedState) {
    return NextResponse.redirect(new URL("/?spotify_error=state_mismatch", url));
  }

  const clientId = process.env.SPOTIFY_CLIENT_ID;
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;
  const redirectUri = process.env.SPOTIFY_REDIRECT_URI;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!clientId || !clientSecret || !redirectUri) {
    return NextResponse.json(
      { error: "Missing Spotify environment variables." },
      { status: 500 }
    );
  }

  if (!supabaseUrl || !supabaseAnonKey) {
    return NextResponse.json(
      { error: "Missing Supabase environment variables." },
      { status: 500 }
    );
  }

  const supabaseAccessToken = request.cookies.get("supabase_access_token")?.value;
  if (!supabaseAccessToken) {
    return NextResponse.redirect(new URL("/?spotify_error=missing_session", url));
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
    }),
  });

  if (!tokenResponse.ok) {
    return NextResponse.redirect(new URL("/?spotify_error=token_exchange_failed", url));
  }

  const tokenPayload = (await tokenResponse.json()) as SpotifyTokenResponse;
  if (!tokenPayload.access_token) {
    return NextResponse.redirect(new URL("/?spotify_error=invalid_token_response", url));
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: `Bearer ${supabaseAccessToken}` } },
    auth: { persistSession: false },
  });

  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) {
    return NextResponse.redirect(new URL("/?spotify_error=invalid_session", url));
  }

  const expiresAt = new Date(Date.now() + tokenPayload.expires_in * 1000).toISOString();
  const { error: upsertError } = await supabase.from("spotify_tokens").upsert({
    user_id: userData.user.id,
    access_token: tokenPayload.access_token,
    refresh_token: tokenPayload.refresh_token ?? null,
    expires_at: expiresAt,
    updated_at: new Date().toISOString(),
  });

  if (upsertError) {
    return NextResponse.redirect(new URL("/?spotify_error=token_store_failed", url));
  }

  const response = NextResponse.redirect(new URL("/?spotify=connected", url));
  response.cookies.set("spotify_oauth_state", "", { maxAge: 0, path: "/" });
  response.cookies.set("supabase_access_token", "", { maxAge: 0, path: "/" });
  return response;
}
