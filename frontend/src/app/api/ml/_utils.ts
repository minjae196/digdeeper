import { NextResponse } from "next/server";

export async function forwardMlJson(path: string, payload: unknown): Promise<NextResponse> {
  const apiBaseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  const internalApiKey = process.env.ML_INTERNAL_API_KEY;
  if (internalApiKey) {
    headers["X-Internal-API-Key"] = internalApiKey;
  }

  const response = await fetch(`${apiBaseUrl}${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });

  const text = await response.text();
  const contentType = response.headers.get("content-type") || "application/json";
  return new NextResponse(text, {
    status: response.status,
    headers: {
      "Content-Type": contentType,
    },
  });
}
