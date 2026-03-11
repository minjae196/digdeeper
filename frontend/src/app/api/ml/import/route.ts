import { NextRequest, NextResponse } from "next/server";

import { forwardMlJson } from "../_utils";

type ImportRequestBody = {
  url?: string;
  max_tracks?: number;
  enrich_metadata?: boolean;
  enrich_limit?: number;
};

function resolveImportEndpoint(rawUrl: string): string | null {
  if (rawUrl.includes("spotify.com")) return "/import/spotify-url";
  if (rawUrl.includes("music.apple.com")) return "/import/apple-music-url";
  if (rawUrl.includes("youtube.com") || rawUrl.includes("youtu.be")) {
    return "/import/youtube-music-url";
  }
  return null;
}

export async function POST(request: NextRequest) {
  const body = (await request.json()) as ImportRequestBody;
  const url = typeof body.url === "string" ? body.url.trim() : "";
  if (!url) {
    return NextResponse.json({ error: "Playlist URL is required." }, { status: 400 });
  }

  const endpoint = resolveImportEndpoint(url);
  if (!endpoint) {
    return NextResponse.json({ error: "Unsupported platform URL." }, { status: 400 });
  }

  return forwardMlJson(endpoint, {
    url,
    max_tracks: body.max_tracks,
    enrich_metadata: body.enrich_metadata,
    enrich_limit: body.enrich_limit,
  });
}
