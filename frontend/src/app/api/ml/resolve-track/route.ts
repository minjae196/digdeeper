import { NextRequest } from "next/server";

import { forwardMlJson } from "../_utils";

type ResolveTrackBody = {
  name?: string;
  artist?: string;
  album?: string;
};

export async function POST(request: NextRequest) {
  const body = (await request.json()) as ResolveTrackBody;
  return forwardMlJson("/import/resolve-track", {
    name: body.name,
    artist: body.artist,
    album: body.album,
  });
}
