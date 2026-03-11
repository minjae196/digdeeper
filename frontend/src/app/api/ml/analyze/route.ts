import { NextRequest } from "next/server";

import { forwardMlJson } from "../_utils";

type AnalyzeBody = {
  tracks?: unknown[];
  exclude_ids?: string[];
  user_id?: string;
};

export async function POST(request: NextRequest) {
  const body = (await request.json()) as AnalyzeBody;
  const userId =
    typeof body.user_id === "string" && body.user_id.trim()
      ? body.user_id.trim()
      : "anonymous";
  const path = `/analyze-and-recommend?user=${encodeURIComponent(userId)}`;

  return forwardMlJson(path, {
    tracks: Array.isArray(body.tracks) ? body.tracks : [],
    exclude_ids: Array.isArray(body.exclude_ids) ? body.exclude_ids : [],
  });
}
