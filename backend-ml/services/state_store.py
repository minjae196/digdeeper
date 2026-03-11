import json
import os
import tempfile
import threading
from contextlib import contextmanager

try:
    import fcntl  # type: ignore
except Exception:  # pragma: no cover
    fcntl = None

_LOCKS: dict[str, threading.RLock] = {}
_LOCKS_GUARD = threading.Lock()


def _normalize_path(path: str) -> str:
    return os.path.abspath(path)


def _get_path_lock(path: str) -> threading.RLock:
    normalized = _normalize_path(path)
    with _LOCKS_GUARD:
        lock = _LOCKS.get(normalized)
        if lock is None:
            lock = threading.RLock()
            _LOCKS[normalized] = lock
        return lock


def _ensure_parent(path: str) -> None:
    parent = os.path.dirname(path) or "."
    os.makedirs(parent, exist_ok=True)


@contextmanager
def _file_lock(path: str):
    lock_path = f"{path}.lock"
    _ensure_parent(lock_path)
    with open(lock_path, "a+", encoding="utf-8") as lock_file:
        if fcntl is not None:
            fcntl.flock(lock_file.fileno(), fcntl.LOCK_EX)
        try:
            yield
        finally:
            if fcntl is not None:
                fcntl.flock(lock_file.fileno(), fcntl.LOCK_UN)


def read_json_file(path: str):
    normalized = _normalize_path(path)
    path_lock = _get_path_lock(normalized)
    with path_lock:
        with _file_lock(normalized):
            with open(normalized, "r", encoding="utf-8") as fp:
                return json.load(fp)


def write_json_file_atomic(path: str, payload) -> None:
    normalized = _normalize_path(path)
    path_lock = _get_path_lock(normalized)
    with path_lock:
        with _file_lock(normalized):
            _ensure_parent(normalized)
            directory = os.path.dirname(normalized) or "."
            fd, temp_path = tempfile.mkstemp(prefix=".state-", suffix=".json", dir=directory)
            try:
                with os.fdopen(fd, "w", encoding="utf-8") as fp:
                    json.dump(payload, fp, ensure_ascii=False)
                    fp.flush()
                    os.fsync(fp.fileno())

                os.replace(temp_path, normalized)

                try:
                    dir_fd = os.open(directory, os.O_RDONLY)
                    try:
                        os.fsync(dir_fd)
                    finally:
                        os.close(dir_fd)
                except Exception:
                    # Directory fsync may fail depending on filesystem; safe to ignore.
                    pass
            finally:
                if os.path.exists(temp_path):
                    os.remove(temp_path)
