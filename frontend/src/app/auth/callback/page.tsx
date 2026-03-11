"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";

export default function AuthCallbackPage() {
  return (
    <Suspense fallback={<AuthStatus text="Completing sign in..." />}>
      <AuthCallbackInner />
    </Suspense>
  );
}

function AuthCallbackInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [message, setMessage] = useState("Completing sign in...");
  const error = searchParams.get("error");
  const errorDescription = searchParams.get("error_description");
  const code = searchParams.get("code");
  const client = supabase;
  const missingSupabase = !client;

  useEffect(() => {
    if (error || !code || missingSupabase) {
      return;
    }

    let isMounted = true;

    client.auth
      .exchangeCodeForSession(code)
      .then(({ error: exchangeError }) => {
        if (!isMounted) return;
        if (exchangeError) {
          setMessage(exchangeError.message);
          return;
        }
        router.replace("/");
      })
      .catch(() => {
        if (!isMounted) return;
        setMessage("Authentication failed.");
      });

    return () => {
      isMounted = false;
    };
  }, [client, code, error, missingSupabase, router]);

  const displayText = error
    ? errorDescription ?? "Authentication failed."
    : missingSupabase
      ? "Supabase is not configured. Please check env variables."
      : code
        ? message
        : "Missing auth code.";

  return <AuthStatus text={displayText} />;
}

function AuthStatus({ text }: { text: string }) {
  return (
    <div className="page-shell page-enter flex min-h-screen items-center justify-center px-4 py-10 sm:px-6 lg:px-10">
      <div className="glass-panel w-full max-w-md p-6 text-center">
        <p className="kicker mx-auto">Auth</p>
        <h1 className="mt-3 font-display text-3xl text-[var(--text-main)]">Sign-in Callback</h1>
        <p className="mt-3 text-sm text-[var(--text-sub)]">{text}</p>
      </div>
    </div>
  );
}
