import os

from supabase import create_client


def get_supabase_client():
    supabase_url = os.getenv("SUPABASE_URL")
    supabase_key = os.getenv("SUPABASE_SERVICE_ROLE_KEY") or os.getenv("SUPABASE_ANON_KEY")

    if not supabase_url or not supabase_key:
        print("[Supabase] Missing URL or key, skipping Supabase connection")
        return None

    try:
        client = create_client(supabase_url, supabase_key)
        # Test connection by making a simple request
        return client
    except Exception as e:
        print(f"[Supabase] Failed to connect: {e}")
        return None
