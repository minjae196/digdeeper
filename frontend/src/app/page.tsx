"use client";

import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";

import { supabase } from "@/lib/supabaseClient";

type AuthMode = "sign-in" | "sign-up";
type OAuthProvider = "google" | "kakao";

const oauthProviders: { label: string; provider: OAuthProvider }[] = [
  { label: "Google", provider: "google" },
  { label: "Kakao", provider: "kakao" },
];

export default function Home() {
  const [session, setSession] = useState<Session | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [authMode, setAuthMode] = useState<AuthMode>("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [spotifyLinked, setSpotifyLinked] = useState(false);
  const [spotifyChecking, setSpotifyChecking] = useState(false);

  useEffect(() => {
    let mounted = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) {
        return;
      }
      setSession(data.session);
      setInitializing(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, currentSession) => {
      setSession(currentSession);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!session) {
      setSpotifyLinked(false);
      return;
    }

    setSpotifyChecking(true);
    supabase
      .from("spotify_tokens")
      .select("updated_at")
      .maybeSingle()
      .then(({ data }) => {
        setSpotifyLinked(Boolean(data));
      })
      .finally(() => {
        setSpotifyChecking(false);
      });
  }, [session]);

  const handleEmailSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setStatus(null);
    setBusy(true);

    const redirectTo = `${window.location.origin}/auth/callback`;
    const result =
      authMode === "sign-up"
        ? await supabase.auth.signUp({
            email,
            password,
            options: { emailRedirectTo: redirectTo },
          })
        : await supabase.auth.signInWithPassword({ email, password });

    if (result.error) {
      setStatus(result.error.message);
      setBusy(false);
      return;
    }

    if (authMode === "sign-up") {
      setStatus("Check your email to confirm your account.");
    } else {
      setStatus("Signed in successfully.");
    }
    setBusy(false);
  };

  const handleOAuth = async (provider: OAuthProvider) => {
    setStatus(null);
    const redirectTo = `${window.location.origin}/auth/callback`;
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo },
    });

    if (error) {
      setStatus(error.message);
    }
  };

  const handleSignOut = async () => {
    setStatus(null);
    await supabase.auth.signOut();
  };

  const handleSpotifyConnect = async () => {
    setStatus(null);
    if (!session) {
      setStatus("Please sign in first.");
      return;
    }

    try {
      localStorage.setItem("supabase_access_token", session.access_token);
      const cookieParts = [
        `supabase_access_token=${encodeURIComponent(session.access_token)}`,
        "Path=/",
        "Max-Age=600",
        "SameSite=Lax",
      ];
      if (window.location.protocol === "https:") {
        cookieParts.push("Secure");
      }
      document.cookie = cookieParts.join("; ");
      const response = await fetch("/api/spotify/authorize");
      if (!response.ok) {
        const payload = await response.json();
        throw new Error(payload.error || "Failed to start Spotify auth.");
      }
      const payload = await response.json();
      window.location.href = payload.url;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Spotify auth failed.";
      setStatus(message);
    }
  };

  return (
    <div className="min-h-screen">
      <main className="mx-auto flex w-full max-w-6xl flex-col gap-12 px-6 py-12 md:flex-row md:items-start">
        <section className="flex-1 space-y-8">
          <div className="space-y-4">
            <p className="text-xs font-semibold uppercase tracking-[0.3em] text-[#b05841]">
              Dig Deeper
            </p>
            <h1 className="font-display text-4xl leading-tight text-[#1f1a16] md:text-5xl">
              Autonomy-first music digging for curious listeners.
            </h1>
            <p className="max-w-xl text-lg text-[#4a3f35]">
              Discover the hidden layers of your taste. Trace credits, map micro-genres, and
              own the trail you carve.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {[
              {
                title: "Iceberg Vibe",
                description: "Simple on the surface, deep when you dive into audio, tags, and credits.",
              },
              {
                title: "Rarity Score",
                description: "Quantify the value of finding what others miss.",
              },
              {
                title: "Explainable Digs",
                description: "Every recommendation comes with the why, not just the what.",
              },
              {
                title: "Seamless Rabbit Holes",
                description: "Follow the people behind the music without losing context.",
              },
            ].map((item) => (
              <div
                key={item.title}
                className="rounded-2xl border border-[#e5dbcd] bg-white/70 p-5 shadow-sm backdrop-blur"
              >
                <h3 className="text-base font-semibold text-[#2a221c]">{item.title}</h3>
                <p className="mt-2 text-sm text-[#5b4f45]">{item.description}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="w-full max-w-md rounded-3xl border border-[#e5dbcd] bg-white/80 p-6 shadow-lg backdrop-blur">
          <div className="space-y-6">
            <div>
              <h2 className="font-display text-2xl text-[#1f1a16]">Sign in to start digging</h2>
              <p className="mt-2 text-sm text-[#6a5e54]">
                Use email, Google, or Kakao. Connect Spotify once you&apos;re in.
              </p>
            </div>

            {initializing ? (
              <div className="rounded-2xl border border-dashed border-[#d8ccbe] px-4 py-6 text-sm text-[#6a5e54]">
                Checking your session...
              </div>
            ) : session ? (
              <div className="space-y-4">
                <div className="rounded-2xl border border-[#e5dbcd] bg-[#fff7ec] px-4 py-4">
                  <p className="text-sm text-[#6a5e54]">Signed in as</p>
                  <p className="text-base font-semibold text-[#1f1a16]">
                    {session.user.email}
                  </p>
                </div>

                <button
                  className="flex w-full items-center justify-center rounded-full bg-[#1f1a16] px-4 py-3 text-sm font-semibold text-white transition hover:bg-black"
                  onClick={handleSpotifyConnect}
                >
                  {spotifyChecking
                    ? "Checking Spotify..."
                    : spotifyLinked
                    ? "Spotify Connected"
                    : "Connect Spotify"}
                </button>

                <button
                  className="flex w-full items-center justify-center rounded-full border border-[#d6cabb] px-4 py-3 text-sm font-semibold text-[#1f1a16] transition hover:border-transparent hover:bg-[#f1e7da]"
                  onClick={handleSignOut}
                >
                  Sign out
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex rounded-full border border-[#e5dbcd] bg-white">
                  {([
                    { id: "sign-in", label: "Sign in" },
                    { id: "sign-up", label: "Create account" },
                  ] as const).map((option) => (
                    <button
                      key={option.id}
                      className={`flex-1 rounded-full px-4 py-2 text-sm font-semibold transition ${
                        authMode === option.id
                          ? "bg-[#1f1a16] text-white"
                          : "text-[#6a5e54] hover:text-[#1f1a16]"
                      }`}
                      onClick={() => setAuthMode(option.id)}
                      type="button"
                    >
                      {option.label}
                    </button>
                  ))}
                </div>

                <form className="space-y-3" onSubmit={handleEmailSubmit}>
                  <div>
                    <label className="text-xs font-semibold uppercase tracking-[0.2em] text-[#6a5e54]">
                      Email
                    </label>
                    <input
                      className="mt-2 w-full rounded-2xl border border-[#e5dbcd] bg-white px-4 py-3 text-sm text-[#1f1a16] outline-none transition focus:border-[#e26a4a] focus:ring-4 focus:ring-[var(--ring)]"
                      type="email"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      required
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold uppercase tracking-[0.2em] text-[#6a5e54]">
                      Password
                    </label>
                    <input
                      className="mt-2 w-full rounded-2xl border border-[#e5dbcd] bg-white px-4 py-3 text-sm text-[#1f1a16] outline-none transition focus:border-[#e26a4a] focus:ring-4 focus:ring-[var(--ring)]"
                      type="password"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      required
                    />
                  </div>
                  <button
                    className="flex w-full items-center justify-center rounded-full bg-[#e26a4a] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#c9553a] disabled:opacity-70"
                    disabled={busy}
                    type="submit"
                  >
                    {busy ? "Working..." : authMode === "sign-up" ? "Create account" : "Sign in"}
                  </button>
                </form>

                <div className="space-y-2">
                  {oauthProviders.map((provider) => (
                    <button
                      key={provider.provider}
                      className="flex w-full items-center justify-center rounded-full border border-[#d6cabb] px-4 py-3 text-sm font-semibold text-[#1f1a16] transition hover:border-transparent hover:bg-[#f1e7da]"
                      onClick={() => handleOAuth(provider.provider)}
                      type="button"
                    >
                      Continue with {provider.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {status ? (
              <p className="text-sm text-[#7a4a3a]">{status}</p>
            ) : null}
          </div>
        </section>
      </main>
    </div>
  );
}
