import random
import time
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from typing import Any

import requests

_RETRYABLE_STATUS_CODES = {429, 500, 502, 503, 504}


def _parse_retry_after_seconds(value: str | None) -> float | None:
    if not value:
        return None
    stripped = value.strip()
    if not stripped:
        return None

    try:
        seconds = float(stripped)
        return max(0.0, seconds)
    except ValueError:
        pass

    try:
        retry_at = parsedate_to_datetime(stripped)
        if retry_at.tzinfo is None:
            retry_at = retry_at.replace(tzinfo=timezone.utc)
        delta = (retry_at - datetime.now(timezone.utc)).total_seconds()
        return max(0.0, delta)
    except Exception:
        return None


def _compute_backoff(attempt: int, response: requests.Response | None, base_delay: float, cap_delay: float) -> float:
    retry_after = None
    if response is not None:
        retry_after = _parse_retry_after_seconds(response.headers.get("Retry-After"))
    if retry_after is not None:
        return min(cap_delay, retry_after)

    exponential = min(cap_delay, base_delay * (2 ** max(attempt - 1, 0)))
    jitter = random.uniform(0.0, base_delay)
    return min(cap_delay, exponential + jitter)


def request_with_retry(
    method: str,
    url: str,
    *,
    headers: dict[str, str] | None = None,
    params: dict[str, Any] | None = None,
    data: Any = None,
    json: Any = None,
    timeout: int | float = 10,
    max_retries: int = 3,
    base_delay: float = 0.4,
    cap_delay: float = 8.0,
    retry_on_connection_errors: bool = True,
) -> requests.Response:
    last_exception: Exception | None = None

    for attempt in range(1, max_retries + 2):
        try:
            response = requests.request(
                method=method,
                url=url,
                headers=headers,
                params=params,
                data=data,
                json=json,
                timeout=timeout,
            )
        except requests.RequestException as exc:
            last_exception = exc
            if not retry_on_connection_errors:
                raise
            if attempt > max_retries:
                raise
            time.sleep(_compute_backoff(attempt, None, base_delay, cap_delay))
            continue

        if response.status_code not in _RETRYABLE_STATUS_CODES:
            return response

        if attempt > max_retries:
            return response

        time.sleep(_compute_backoff(attempt, response, base_delay, cap_delay))

    if last_exception is not None:
        raise last_exception
    raise RuntimeError("request_with_retry exhausted without response")
