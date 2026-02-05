import asyncio
import os
import time
from datetime import datetime, timezone
from typing import Callable

from realtime._async.client import AsyncRealtimeClient
from realtime.types import RealtimePostgresChangesListenEvent

from supabase_client import get_supabase_client
from worker import run_job


def _fetch_next_job_id(supabase):
    response = (
        supabase.table("analysis_jobs")
        .select("id")
        .eq("status", "queued")
        .order("created_at", desc=False)
        .limit(1)
        .execute()
    )
    if not response.data:
        return None

    job_id = response.data[0].get("id")
    if not job_id:
        return None

    claim = (
        supabase.table("analysis_jobs")
        .update({"status": "processing", "updated_at": datetime.now(timezone.utc).isoformat()})
        .eq("id", job_id)
        .eq("status", "queued")
        .execute()
    )
    if not claim.data:
        return None
    return job_id


def run_queue(poll_interval: int = 5) -> None:
    supabase = get_supabase_client()
    if supabase is None:
        raise RuntimeError("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY/ANON_KEY are required")

    while True:
        job_id = _fetch_next_job_id(supabase)
        if isinstance(job_id, str):
            asyncio.run(run_job(job_id))
        else:
            time.sleep(poll_interval)


def _claim_job(supabase, job_id: str) -> bool:
    claim = (
        supabase.table("analysis_jobs")
        .update({"status": "processing", "updated_at": datetime.now(timezone.utc).isoformat()})
        .eq("id", job_id)
        .eq("status", "queued")
        .execute()
    )
    return bool(claim.data)


async def _run_job_async(job_id: str) -> None:
    await run_job(job_id)


async def run_realtime() -> None:
    supabase_url = os.getenv("SUPABASE_URL")
    supabase_key = os.getenv("SUPABASE_SERVICE_ROLE_KEY") or os.getenv("SUPABASE_ANON_KEY")
    if not supabase_url or not supabase_key:
        raise RuntimeError("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY/ANON_KEY are required")

    supabase = get_supabase_client()
    if supabase is None:
        raise RuntimeError("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY/ANON_KEY are required")

    realtime = AsyncRealtimeClient(supabase_url, token=supabase_key)
    channel = realtime.channel("public:analysis_jobs")

    def _on_insert(payload):
        record = payload.get("record") if isinstance(payload, dict) else None
        if not isinstance(record, dict):
            return
        job_id = record.get("id")
        status = record.get("status")
        if not isinstance(job_id, str):
            return
        if status == "queued" and _claim_job(supabase, job_id):
            asyncio.create_task(_run_job_async(job_id))

    channel.on_postgres_changes(
        RealtimePostgresChangesListenEvent.Insert,
        _on_insert,
        table="analysis_jobs",
        schema="public",
    )
    await channel.subscribe()

    try:
        while True:
            await asyncio.sleep(1)
    finally:
        await channel.unsubscribe()


if __name__ == "__main__":
    mode = os.getenv("QUEUE_MODE", "realtime").lower()
    if mode == "poll":
        run_queue()
    else:
        asyncio.run(run_realtime())
