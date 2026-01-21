"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import { supabase } from "@/lib/supabaseClient";

export default function AuthCallback() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [message, setMessage] = useState("Completing sign in...");

  useEffect(() => {
    const error = searchParams.get("error");
    const errorDescription = searchParams.get("error_description");

    if (error) {
      setMessage(errorDescription ?? "Authentication failed.");
      return;
    }

    const code = searchParams.get("code");
    if (!code) {
      setMessage("Missing auth code.");
      return;
    }

    supabase.auth
      .exchangeCodeForSession(code)
      .then(({ error: exchangeError }) => {
        if (exchangeError) {
          setMessage(exchangeError.message);
          return;
        }
        router.replace("/");
      })
      .catch(() => {
        setMessage("Authentication failed.");
      });
  }, [router, searchParams]);

  return <p>{message}</p>;
}
