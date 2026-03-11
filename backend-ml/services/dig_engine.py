import uuid
from collections import Counter
from datetime import datetime, timezone
from typing import Any, Callable, Dict, List, Optional

from services.deezer_service import get_deezer_track_metadata
from services.state_store import read_json_file, write_json_file_atomic


MODE_WEIGHTS: Dict[str, Dict[str, float]] = {
    "safe": {
        "relevance": 0.45,
        "novelty": 0.10,
        "serendipity": 0.10,
        "diversity": 0.20,
        "rarity": 0.15,
    },
    "balanced": {
        "relevance": 0.30,
        "novelty": 0.20,
        "serendipity": 0.20,
        "diversity": 0.15,
        "rarity": 0.15,
    },
    "deep": {
        "relevance": 0.20,
        "novelty": 0.25,
        "serendipity": 0.25,
        "diversity": 0.10,
        "rarity": 0.20,
    },
}

BRANCH_TYPE_TO_SEED_TYPE = {
    "similar_tracks": "track",
    "artist_network": "artist",
    "genre_neighbors": "genre",
    "credit_chain": "track",
}

LENS_REASON = {
    "track_similar": "시드 트랙과 유사한 흐름",
    "seed_artist_top": "시드 아티스트의 핵심 트랙 확장",
    "artist_top": "아티스트 중심 디깅",
    "similar_artist_top": "유사 아티스트 네트워크 확장",
    "genre_top": "장르 중심 확장",
    "related_genre_top": "인접 장르로 확장",
}


def _clamp(value: float, min_value: float = 0.0, max_value: float = 1.0) -> float:
    return max(min_value, min(max_value, value))


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _normalize_name(value: Any) -> str:
    if value is None:
        return ""
    return str(value).strip()


def _extract_lastfm_cover(raw_track: Dict[str, Any]) -> Optional[str]:
    images = raw_track.get("image")
    if not isinstance(images, list):
        return None
    for item in reversed(images):
        if not isinstance(item, dict):
            continue
        url = item.get("#text") or item.get("url")
        if isinstance(url, str) and url.strip():
            return url.strip()
    return None


class DigEngine:
    def __init__(
        self,
        lastfm_client,
        spotify_auth_manager,
        spotify_search_fn: Callable[..., Optional[Dict[str, Any]]],
        state_file: str = "dig_state.json",
        attach_audio_features_fn: Optional[Callable[[List[Dict[str, Any]]], None]] = None,
    ):
        self.lastfm = lastfm_client
        self.spotify_auth_manager = spotify_auth_manager
        self.spotify_search_fn = spotify_search_fn
        self.attach_audio_features_fn = attach_audio_features_fn
        self.state_file = state_file

        self.sessions: Dict[str, Dict[str, Any]] = {}
        self.trails: Dict[str, Dict[str, Any]] = {}
        self.user_blocks: Dict[str, Dict[str, set]] = {}
        self.user_history: Dict[str, Dict[str, Any]] = {}
        self.load_state()

    def set_audio_feature_attacher(self, attach_audio_features_fn: Callable[[List[Dict[str, Any]]], None]) -> None:
        self.attach_audio_features_fn = attach_audio_features_fn

    def create_session(
        self,
        user_id: str,
        mode: str,
        seed: Dict[str, Any],
        limit: int = 12,
        preferred_tags: Optional[List[str]] = None,
        audio_preferences: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        normalized_mode = mode if mode in MODE_WEIGHTS else "balanced"
        normalized_seed = self._normalize_seed(seed)
        if not normalized_seed:
            raise ValueError("Invalid seed")

        self._ensure_user_state(user_id)
        session_id = str(uuid.uuid4())
        trail_id = str(uuid.uuid4())
        branch_id = str(uuid.uuid4())

        session = {
            "id": session_id,
            "user_id": user_id,
            "mode": normalized_mode,
            "seed": normalized_seed,
            "trail_id": trail_id,
            "active_branch_id": branch_id,
            "branches": {
                branch_id: {
                    "id": branch_id,
                    "type": "root",
                    "branch_type": "root",
                    "seed": normalized_seed,
                    "source_track_id": None,
                    "source_track_name": None,
                    "source_artist": None,
                    "created_at": _now_iso(),
                }
            },
            "preferred_tags": preferred_tags or [],
            "audio_preferences": audio_preferences or {},
            "blocked_tracks": set(self.user_blocks[user_id]["tracks"]),
            "blocked_artists": set(self.user_blocks[user_id]["artists"]),
            "seen_track_ids": set(),
            "seen_artists": set(),
            "catalog": {},
            "created_at": _now_iso(),
            "updated_at": _now_iso(),
        }
        self.sessions[session_id] = session

        self.trails[trail_id] = {
            "id": trail_id,
            "user_id": user_id,
            "session_id": session_id,
            "seed": normalized_seed,
            "nodes": [
                {
                    "id": f"seed:{normalized_seed['type']}:{normalized_seed['value'].lower()}",
                    "type": "seed",
                    "seed_type": normalized_seed["type"],
                    "value": normalized_seed["value"],
                    "artist": normalized_seed.get("artist"),
                    "created_at": _now_iso(),
                }
            ],
            "edges": [],
            "created_at": _now_iso(),
            "updated_at": _now_iso(),
        }

        tracks = self.get_next_recommendations(session_id, limit=limit)
        self.save_state()
        return {
            "session_id": session_id,
            "trail_id": trail_id,
            "branch_id": branch_id,
            "mode": normalized_mode,
            "seed": normalized_seed,
            "tracks": tracks,
        }

    def get_next_recommendations(self, session_id: str, limit: int = 12) -> List[Dict[str, Any]]:
        session = self.sessions.get(session_id)
        if not session:
            raise KeyError("Session not found")

        branch = session["branches"][session["active_branch_id"]]
        candidates = self._collect_candidates_for_branch(session, branch)
        if not candidates:
            return []

        self._attach_audio_features(candidates)
        token = self.spotify_auth_manager.get_client_credentials_token()
        enriched = self._enrich_candidates_with_spotify(candidates, token)
        filtered = self._filter_candidates(enriched, session)
        if not filtered:
            return []

        scored = [self._score_candidate(candidate, session) for candidate in filtered]
        selected = self._select_with_diversity(scored, session, max(1, min(limit, 30)))

        self._update_session_and_trail(session, selected, branch)
        session["updated_at"] = _now_iso()
        self.save_state()
        return selected

    def register_feedback(
        self,
        session_id: str,
        action: str,
        track_id: Optional[str] = None,
        track_name: Optional[str] = None,
        artist_name: Optional[str] = None,
    ) -> Dict[str, Any]:
        session = self.sessions.get(session_id)
        if not session:
            raise KeyError("Session not found")

        user_id = session["user_id"]
        self._ensure_user_state(user_id)

        resolved_track_id = track_id
        resolved_artist = _normalize_name(artist_name)
        if not resolved_track_id and track_name and artist_name:
            resolved_track_id = self._track_id(track_name, artist_name)

        if resolved_track_id and resolved_track_id in session["catalog"] and not resolved_artist:
            resolved_artist = _normalize_name(session["catalog"][resolved_track_id].get("artist"))

        if action == "block_track" and resolved_track_id:
            session["blocked_tracks"].add(resolved_track_id)
            self.user_blocks[user_id]["tracks"].add(resolved_track_id)
        elif action == "block_artist" and resolved_artist:
            session["blocked_artists"].add(resolved_artist.lower())
            self.user_blocks[user_id]["artists"].add(resolved_artist.lower())

        if resolved_track_id:
            interactions = self.user_history[user_id]["interactions"]
            stats = interactions.setdefault(
                resolved_track_id, {"plays": 0, "likes": 0, "skips": 0, "saves": 0}
            )
            if action == "play":
                stats["plays"] += 1
            elif action == "skip":
                stats["skips"] += 1
            elif action == "like":
                stats["likes"] += 1
            elif action == "save":
                stats["saves"] += 1

        self.save_state()
        return {
            "status": "ok",
            "session_id": session_id,
            "action": action,
            "track_id": resolved_track_id,
            "artist_name": resolved_artist or None,
        }

    def create_branch(
        self,
        session_id: str,
        branch_type: str,
        source_track_id: Optional[str] = None,
        source_track_name: Optional[str] = None,
        source_artist: Optional[str] = None,
        query: Optional[str] = None,
        limit: int = 12,
    ) -> Dict[str, Any]:
        session = self.sessions.get(session_id)
        if not session:
            raise KeyError("Session not found")

        normalized_branch_type = branch_type if branch_type in BRANCH_TYPE_TO_SEED_TYPE else "similar_tracks"
        seed = self._derive_branch_seed(
            session,
            normalized_branch_type,
            source_track_id=source_track_id,
            source_track_name=source_track_name,
            source_artist=source_artist,
            query=query,
        )
        if not seed:
            raise ValueError("Cannot derive branch seed")

        branch_id = str(uuid.uuid4())
        session["branches"][branch_id] = {
            "id": branch_id,
            "type": "branch",
            "branch_type": normalized_branch_type,
            "seed": seed,
            "source_track_id": source_track_id,
            "source_track_name": source_track_name,
            "source_artist": source_artist,
            "created_at": _now_iso(),
        }
        session["active_branch_id"] = branch_id

        trail = self.trails.get(session["trail_id"])
        if trail:
            branch_node_id = f"branch:{branch_id}"
            trail["nodes"].append(
                {
                    "id": branch_node_id,
                    "type": "branch",
                    "branch_type": normalized_branch_type,
                    "seed": seed,
                    "created_at": _now_iso(),
                }
            )
            from_node = (
                f"track:{source_track_id}"
                if source_track_id
                else f"seed:{session['seed']['type']}:{session['seed']['value'].lower()}"
            )
            trail["edges"].append(
                {
                    "from": from_node,
                    "to": branch_node_id,
                    "relation": f"deep_dig:{normalized_branch_type}",
                    "created_at": _now_iso(),
                }
            )
            trail["updated_at"] = _now_iso()

        tracks = self.get_next_recommendations(session_id, limit=limit)
        self.save_state()
        return {
            "session_id": session_id,
            "trail_id": session["trail_id"],
            "branch_id": branch_id,
            "branch_type": normalized_branch_type,
            "seed": seed,
            "tracks": tracks,
        }

    def get_trail(self, trail_id: str) -> Optional[Dict[str, Any]]:
        trail = self.trails.get(trail_id)
        if not trail:
            return None
        return trail

    def resume_trail(
        self,
        trail_id: str,
        user_id: str,
        mode: Optional[str] = None,
        limit: int = 12,
    ) -> Dict[str, Any]:
        trail = self.trails.get(trail_id)
        if not trail:
            raise KeyError("Trail not found")

        resume_mode = mode if mode in MODE_WEIGHTS else "balanced"
        seed = trail.get("seed")
        if not seed:
            raise ValueError("Trail has no seed")

        return self.create_session(
            user_id=user_id,
            mode=resume_mode,
            seed=seed,
            limit=limit,
            preferred_tags=[],
            audio_preferences={},
        )

    def _collect_candidates_for_branch(self, session: Dict[str, Any], branch: Dict[str, Any]) -> List[Dict[str, Any]]:
        seed = branch.get("seed") or session.get("seed")
        seed_type = seed.get("type")
        value = seed.get("value")
        artist = seed.get("artist")

        candidates: List[Dict[str, Any]] = []
        if seed_type == "track":
            similar_tracks = self.lastfm.get_similar_tracks(value, artist, limit=80)
            candidates.extend(self._normalize_candidates(similar_tracks, "track_similar", default_seed_match=0.75))
            if artist:
                artist_tracks = self.lastfm.get_top_tracks_by_artist(artist, limit=40)
                candidates.extend(self._normalize_candidates(artist_tracks, "seed_artist_top", default_seed_match=0.55))
        elif seed_type == "artist":
            artist_tracks = self.lastfm.get_top_tracks_by_artist(value, limit=50)
            candidates.extend(self._normalize_candidates(artist_tracks, "artist_top", default_seed_match=0.70))
            similar_artists = self.lastfm.get_similar_artists(value, limit=10)
            for sim in similar_artists:
                sim_artist = _normalize_name(sim.get("name"))
                if not sim_artist:
                    continue
                sim_match = self._to_float(sim.get("match"), fallback=0.55)
                sim_tracks = self.lastfm.get_top_tracks_by_artist(sim_artist, limit=20)
                candidates.extend(
                    self._normalize_candidates(
                        sim_tracks,
                        "similar_artist_top",
                        default_seed_match=_clamp(sim_match),
                    )
                )
        elif seed_type == "genre":
            genre_tracks = self.lastfm.get_top_tracks_by_tag(value, limit=100)
            candidates.extend(self._normalize_candidates(genre_tracks, "genre_top", default_seed_match=0.60))
            related_tags = self.lastfm.get_similar_tags(value, limit=8)
            for tag in related_tags:
                tag_name = _normalize_name(tag if isinstance(tag, str) else tag.get("name"))
                if not tag_name:
                    continue
                related_tracks = self.lastfm.get_top_tracks_by_tag(tag_name, limit=20)
                candidates.extend(
                    self._normalize_candidates(
                        related_tracks,
                        "related_genre_top",
                        default_seed_match=0.50,
                    )
                )

        deduped: Dict[str, Dict[str, Any]] = {}
        for candidate in candidates:
            track_id = candidate["id"]
            if track_id not in deduped or candidate["seed_match"] > deduped[track_id]["seed_match"]:
                deduped[track_id] = candidate
        return list(deduped.values())

    def _normalize_candidates(
        self,
        raw_candidates: List[Dict[str, Any]],
        lens: str,
        default_seed_match: float,
    ) -> List[Dict[str, Any]]:
        normalized: List[Dict[str, Any]] = []
        for raw in raw_candidates:
            name = _normalize_name(raw.get("name"))
            artist = raw.get("artist")
            artist_name = _normalize_name(artist.get("name") if isinstance(artist, dict) else artist)
            if not name or not artist_name:
                continue
            track_id = self._track_id(name, artist_name)
            seed_match = self._to_float(raw.get("match"), fallback=default_seed_match)
            tags = raw.get("tags") if isinstance(raw.get("tags"), list) else []
            normalized.append(
                {
                    "id": track_id,
                    "name": name,
                    "artist": artist_name,
                    "lens": lens,
                    "seed_match": _clamp(seed_match),
                    "tags": tags,
                    "raw": raw,
                }
            )
        return normalized

    def _attach_audio_features(self, tracks: List[Dict[str, Any]]) -> None:
        if not self.attach_audio_features_fn:
            return
        try:
            self.attach_audio_features_fn(tracks)
        except Exception as exc:
            print(f"[DigEngine] Failed to attach audio features: {exc}")

    def _enrich_candidates_with_spotify(
        self, candidates: List[Dict[str, Any]], token: Optional[str]
    ) -> List[Dict[str, Any]]:
        cache: Dict[str, Optional[Dict[str, Any]]] = {}
        deezer_cache: Dict[str, Optional[Dict[str, Any]]] = {}
        for candidate in candidates[:80]:
            key = candidate["id"]
            spotify_track = None
            if token:
                if key in cache:
                    spotify_track = cache[key]
                else:
                    spotify_track = self.spotify_search_fn(candidate["name"], candidate["artist"], access_token=token)
                    cache[key] = spotify_track

                if spotify_track:
                    candidate["spotify_id"] = spotify_track.get("id")
                    candidate["preview_url"] = spotify_track.get("preview_url")
                    album = spotify_track.get("album") or {}
                    images = album.get("images") or []
                    candidate["album_cover_url"] = images[0]["url"] if images else None
                    candidate["popularity"] = spotify_track.get("popularity")
                    artists = spotify_track.get("artists") or []
                    if artists:
                        candidate["artist"] = _normalize_name(artists[0].get("name")) or candidate["artist"]

            if not candidate.get("album_cover_url"):
                raw = candidate.get("raw") if isinstance(candidate.get("raw"), dict) else {}
                raw_cover = _extract_lastfm_cover(raw)
                if raw_cover:
                    candidate["album_cover_url"] = raw_cover

            if not candidate.get("album_cover_url"):
                fallback_key = candidate["id"]
                if fallback_key in deezer_cache:
                    deezer_match = deezer_cache[fallback_key]
                else:
                    deezer_match = get_deezer_track_metadata(
                        candidate["name"],
                        candidate["artist"],
                        require_preview=False,
                    )
                    deezer_cache[fallback_key] = deezer_match

                if deezer_match:
                    if not candidate.get("preview_url") and deezer_match.get("preview_url"):
                        candidate["preview_url"] = deezer_match.get("preview_url")
                    if not candidate.get("album_cover_url") and deezer_match.get("album_cover_url"):
                        candidate["album_cover_url"] = deezer_match.get("album_cover_url")
                    if not candidate.get("artist") and deezer_match.get("artist"):
                        candidate["artist"] = deezer_match.get("artist")

            if candidate.get("album_cover_url") and not candidate.get("image"):
                candidate["image"] = candidate.get("album_cover_url")
        return candidates

    def _filter_candidates(self, candidates: List[Dict[str, Any]], session: Dict[str, Any]) -> List[Dict[str, Any]]:
        filtered = []
        for candidate in candidates:
            if candidate["id"] in session["blocked_tracks"]:
                continue
            if candidate["artist"].lower() in session["blocked_artists"]:
                continue
            if candidate["id"] in session["seen_track_ids"]:
                continue
            filtered.append(candidate)
        return filtered

    def _score_candidate(self, candidate: Dict[str, Any], session: Dict[str, Any]) -> Dict[str, Any]:
        user_id = session["user_id"]
        history = self.user_history[user_id]
        interactions = history["interactions"].get(candidate["id"], {})

        seed_similarity = _clamp(self._to_float(candidate.get("seed_match"), fallback=0.5))
        tag_affinity = self._compute_tag_affinity(candidate, session.get("preferred_tags") or [])
        audio_affinity = self._compute_audio_affinity(candidate, session.get("audio_preferences") or {})
        artist_affinity = 1.0 if candidate["artist"] in history["liked_artists"] else 0.0
        relevance = _clamp(0.45 * seed_similarity + 0.25 * tag_affinity + 0.20 * audio_affinity + 0.10 * artist_affinity)

        seen_track = 1.0 if candidate["id"] in history["seen_track_ids"] else 0.0
        seen_artist = 1.0 if candidate["artist"] in history["seen_artists"] else 0.0
        interaction_weight = min((interactions.get("plays", 0) + interactions.get("likes", 0)) / 5.0, 1.0)
        familiarity = _clamp(0.60 * seen_track + 0.30 * seen_artist + 0.10 * interaction_weight)
        novelty = _clamp(1.0 - familiarity)

        unexpectedness = _clamp((1.0 - tag_affinity) + (0.15 if candidate["lens"] in {"similar_artist_top", "related_genre_top"} else 0.0))
        serendipity = _clamp(relevance * unexpectedness + 0.15 * novelty)

        popularity = candidate.get("popularity")
        rarity = self._rarity_from_popularity(popularity)
        rarity_confidence = 1.0 if isinstance(popularity, (int, float)) else 0.0

        penalty = 0.0
        if not candidate.get("preview_url"):
            penalty += 0.03

        weights = MODE_WEIGHTS[session["mode"]]
        rarity_weight = weights["rarity"] * (0.35 + 0.65 * rarity_confidence)
        base_without_diversity = (
            weights["relevance"] * relevance
            + weights["novelty"] * novelty
            + weights["serendipity"] * serendipity
            + rarity_weight * rarity
            - penalty
        )

        candidate["score_components"] = {
            "relevance": round(relevance, 4),
            "novelty": round(novelty, 4),
            "serendipity": round(serendipity, 4),
            "diversity": 0.0,
            "rarity": round(rarity, 4),
            "rarity_confidence": round(rarity_confidence, 4),
            "penalty": round(penalty, 4),
        }
        candidate["score_base"] = base_without_diversity
        return candidate

    def _select_with_diversity(
        self, scored_candidates: List[Dict[str, Any]], session: Dict[str, Any], limit: int
    ) -> List[Dict[str, Any]]:
        selected: List[Dict[str, Any]] = []
        remaining = scored_candidates[:]
        weights = MODE_WEIGHTS[session["mode"]]
        artist_counter: Counter = Counter()
        tag_counter: Counter = Counter()

        while remaining and len(selected) < limit:
            best_idx = -1
            best_score = -10.0
            for idx, candidate in enumerate(remaining):
                diversity = self._compute_diversity(candidate, selected)
                quota_penalty = 0.0
                artist_key = candidate["artist"].lower()
                if artist_counter[artist_key] >= 2:
                    quota_penalty += 0.25
                primary_tag = self._primary_tag(candidate)
                if primary_tag and tag_counter[primary_tag] >= 3:
                    quota_penalty += 0.15

                total_penalty = candidate["score_components"]["penalty"] + quota_penalty
                final_score = candidate["score_base"] + weights["diversity"] * diversity - quota_penalty

                if final_score > best_score:
                    best_score = final_score
                    best_idx = idx
                    candidate["score_components"]["diversity"] = round(diversity, 4)
                    candidate["score_components"]["penalty"] = round(total_penalty, 4)
                    candidate["dig_score"] = round(_clamp(final_score), 4)

            if best_idx < 0:
                break

            chosen = remaining.pop(best_idx)
            chosen["why"] = self._build_why(chosen, session)
            selected.append(chosen)
            artist_counter[chosen["artist"].lower()] += 1
            primary_tag = self._primary_tag(chosen)
            if primary_tag:
                tag_counter[primary_tag] += 1

        selected.sort(key=lambda item: item.get("dig_score", 0.0), reverse=True)
        return selected

    def _compute_diversity(self, candidate: Dict[str, Any], selected: List[Dict[str, Any]]) -> float:
        if not selected:
            return 1.0

        max_similarity = 0.0
        candidate_tags = self._tag_set(candidate)
        candidate_pop = self._popularity_norm(candidate)
        for current in selected:
            similarity = 0.0
            if candidate["artist"].lower() == current["artist"].lower():
                similarity += 0.60
            current_tags = self._tag_set(current)
            if candidate_tags and current_tags:
                overlap_ratio = len(candidate_tags.intersection(current_tags)) / max(len(candidate_tags.union(current_tags)), 1)
                similarity += 0.30 * overlap_ratio
            current_pop = self._popularity_norm(current)
            similarity += 0.10 * (1.0 - abs(candidate_pop - current_pop))
            max_similarity = max(max_similarity, _clamp(similarity))
        return _clamp(1.0 - max_similarity)

    def _update_session_and_trail(self, session: Dict[str, Any], selected: List[Dict[str, Any]], branch: Dict[str, Any]) -> None:
        user_id = session["user_id"]
        history = self.user_history[user_id]
        trail = self.trails.get(session["trail_id"])
        from_node = f"branch:{branch['id']}" if branch.get("type") == "branch" else f"seed:{session['seed']['type']}:{session['seed']['value'].lower()}"

        for track in selected:
            session["catalog"][track["id"]] = track
            session["seen_track_ids"].add(track["id"])
            session["seen_artists"].add(track["artist"])
            history["seen_track_ids"].add(track["id"])
            history["seen_artists"].add(track["artist"])

            if track["score_components"]["novelty"] > 0.6:
                history["novelty_hits"] += 1

            if track["score_components"]["relevance"] > 0.7 and track["score_components"]["novelty"] > 0.5:
                history["serendipity_hits"] += 1

            if trail is not None:
                track_node_id = f"track:{track['id']}"
                if not any(node.get("id") == track_node_id for node in trail["nodes"]):
                    trail["nodes"].append(
                        {
                            "id": track_node_id,
                            "type": "track",
                            "name": track["name"],
                            "artist": track["artist"],
                            "dig_score": track.get("dig_score"),
                            "created_at": _now_iso(),
                        }
                    )
                trail["edges"].append(
                    {
                        "from": from_node,
                        "to": track_node_id,
                        "relation": f"recommend:{track.get('lens', 'unknown')}",
                        "created_at": _now_iso(),
                    }
                )

        if trail is not None:
            trail["updated_at"] = _now_iso()

    def _build_why(self, track: Dict[str, Any], session: Dict[str, Any]) -> List[str]:
        reasons = []
        lens = track.get("lens")
        if lens in LENS_REASON:
            reasons.append(LENS_REASON[lens])

        components = track.get("score_components", {})
        if components.get("novelty", 0.0) >= 0.7:
            reasons.append("최근 청취 이력에서 노출이 적은 영역")
        if isinstance(track.get("popularity"), (int, float)) and track["popularity"] <= 40:
            reasons.append("상대적으로 덜 알려진 트랙")

        preferred_tags = session.get("preferred_tags") or []
        tag_overlap = self._tag_set(track).intersection({tag.lower() for tag in preferred_tags})
        if tag_overlap:
            reasons.append(f"선호 태그와 연결: {', '.join(sorted(tag_overlap)[:2])}")

        if not reasons:
            reasons.append("현재 디깅 모드에 맞춘 탐색 후보")
        return reasons[:3]

    def _compute_tag_affinity(self, candidate: Dict[str, Any], preferred_tags: List[str]) -> float:
        if not preferred_tags:
            return 0.5
        tags = self._tag_set(candidate)
        if not tags:
            return 0.0
        preferred = {tag.lower() for tag in preferred_tags}
        overlap = tags.intersection(preferred)
        return _clamp(len(overlap) / max(len(preferred), 1))

    def _compute_audio_affinity(self, candidate: Dict[str, Any], audio_preferences: Dict[str, Any]) -> float:
        if not audio_preferences:
            return 0.5
        audio = candidate.get("audio_features") if isinstance(candidate.get("audio_features"), dict) else {}
        track_energy = audio.get("energy", candidate.get("energy"))
        track_valence = audio.get("valence", candidate.get("valence"))
        target_energy = audio_preferences.get("energy")
        target_valence = audio_preferences.get("valence")
        scores = []
        if isinstance(track_energy, (int, float)) and isinstance(target_energy, (int, float)):
            scores.append(_clamp(1.0 - abs(float(track_energy) - float(target_energy))))
        if isinstance(track_valence, (int, float)) and isinstance(target_valence, (int, float)):
            scores.append(_clamp(1.0 - abs(float(track_valence) - float(target_valence))))
        if not scores:
            return 0.5
        return _clamp(sum(scores) / len(scores))

    def _derive_branch_seed(
        self,
        session: Dict[str, Any],
        branch_type: str,
        source_track_id: Optional[str],
        source_track_name: Optional[str],
        source_artist: Optional[str],
        query: Optional[str],
    ) -> Optional[Dict[str, Any]]:
        seed_type = BRANCH_TYPE_TO_SEED_TYPE.get(branch_type, "track")
        if query:
            if seed_type == "track":
                return {"type": "track", "value": _normalize_name(query), "artist": _normalize_name(source_artist)}
            return {"type": seed_type, "value": _normalize_name(query), "artist": None}

        catalog_track = session["catalog"].get(source_track_id) if source_track_id else None
        if catalog_track:
            if seed_type == "track":
                return {
                    "type": "track",
                    "value": catalog_track.get("name"),
                    "artist": catalog_track.get("artist"),
                }
            if seed_type == "artist":
                return {"type": "artist", "value": catalog_track.get("artist"), "artist": None}
            if seed_type == "genre":
                primary_tag = self._primary_tag(catalog_track)
                if primary_tag:
                    return {"type": "genre", "value": primary_tag, "artist": None}
                return {"type": "genre", "value": session["seed"]["value"], "artist": None}

        if source_track_name and source_artist:
            if seed_type == "track":
                return {"type": "track", "value": _normalize_name(source_track_name), "artist": _normalize_name(source_artist)}
            if seed_type == "artist":
                return {"type": "artist", "value": _normalize_name(source_artist), "artist": None}

        return session.get("seed")

    def _normalize_seed(self, seed: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        seed_type = _normalize_name(seed.get("type")).lower()
        if seed_type not in {"artist", "track", "genre"}:
            return None
        value = _normalize_name(seed.get("value"))
        if not value:
            return None
        artist = _normalize_name(seed.get("artist"))
        return {"type": seed_type, "value": value, "artist": artist or None}

    def _track_id(self, name: str, artist: str) -> str:
        return f"{_normalize_name(name)} - {_normalize_name(artist)}"

    def _tag_set(self, item: Dict[str, Any]) -> set:
        tags = item.get("tags")
        if not isinstance(tags, list):
            return set()
        out = set()
        for tag in tags:
            if isinstance(tag, dict):
                value = _normalize_name(tag.get("name") or tag.get("tag_name"))
            else:
                value = _normalize_name(tag)
            if value:
                out.add(value.lower())
        return out

    def _primary_tag(self, item: Dict[str, Any]) -> Optional[str]:
        tags = self._tag_set(item)
        return sorted(tags)[0] if tags else None

    def _popularity_norm(self, item: Dict[str, Any]) -> float:
        popularity = item.get("popularity")
        if isinstance(popularity, (int, float)):
            return _clamp(float(popularity) / 100.0)
        return 0.5

    def _rarity_from_popularity(self, popularity: Any) -> float:
        if isinstance(popularity, (int, float)):
            return _clamp(1.0 - (float(popularity) / 100.0))
        return 0.5

    def _ensure_user_state(self, user_id: str) -> None:
        if user_id not in self.user_blocks:
            self.user_blocks[user_id] = {"tracks": set(), "artists": set()}
        if user_id not in self.user_history:
            self.user_history[user_id] = {
                "seen_track_ids": set(),
                "seen_artists": set(),
                "liked_artists": set(),
                "interactions": {},
                "novelty_hits": 0,
                "serendipity_hits": 0,
            }

    def _to_float(self, value: Any, fallback: float = 0.0) -> float:
        try:
            return float(value)
        except (TypeError, ValueError):
            return fallback

    def save_state(self) -> None:
        payload = {
            "sessions": self._serialize_sessions(self.sessions),
            "trails": self.trails,
            "user_blocks": self._serialize_sets_map(self.user_blocks),
            "user_history": self._serialize_history(self.user_history),
        }
        try:
            write_json_file_atomic(self.state_file, payload)
        except Exception as exc:
            print(f"[DigEngine] Failed to save state: {exc}")

    def load_state(self) -> None:
        try:
            payload = read_json_file(self.state_file)
        except FileNotFoundError:
            return
        except Exception as exc:
            print(f"[DigEngine] Failed to load state: {exc}")
            return

        self.sessions = self._deserialize_sessions(payload.get("sessions", {}))
        self.trails = payload.get("trails", {})
        self.user_blocks = self._deserialize_sets_map(payload.get("user_blocks", {}))
        self.user_history = self._deserialize_history(payload.get("user_history", {}))

    def _serialize_sets_map(self, data: Dict[str, Dict[str, Any]]) -> Dict[str, Dict[str, Any]]:
        serialized = {}
        for user_id, values in data.items():
            serialized[user_id] = {}
            for key, value in values.items():
                if isinstance(value, set):
                    serialized[user_id][key] = sorted(list(value))
                else:
                    serialized[user_id][key] = value
        return serialized

    def _deserialize_sets_map(self, data: Dict[str, Dict[str, Any]]) -> Dict[str, Dict[str, Any]]:
        deserialized = {}
        for user_id, values in data.items():
            deserialized[user_id] = {}
            for key, value in values.items():
                if key in {"tracks", "artists"} and isinstance(value, list):
                    deserialized[user_id][key] = set(value)
                else:
                    deserialized[user_id][key] = value
            deserialized[user_id].setdefault("tracks", set())
            deserialized[user_id].setdefault("artists", set())
        return deserialized

    def _serialize_sessions(self, sessions: Dict[str, Dict[str, Any]]) -> Dict[str, Dict[str, Any]]:
        serialized = {}
        for session_id, session in sessions.items():
            copied = dict(session)
            copied["blocked_tracks"] = sorted(list(session["blocked_tracks"]))
            copied["blocked_artists"] = sorted(list(session["blocked_artists"]))
            copied["seen_track_ids"] = sorted(list(session["seen_track_ids"]))
            copied["seen_artists"] = sorted(list(session["seen_artists"]))
            serialized[session_id] = copied
        return serialized

    def _deserialize_sessions(self, sessions: Dict[str, Dict[str, Any]]) -> Dict[str, Dict[str, Any]]:
        out = {}
        for session_id, session in sessions.items():
            copied = dict(session)
            copied["blocked_tracks"] = set(session.get("blocked_tracks", []))
            copied["blocked_artists"] = set(session.get("blocked_artists", []))
            copied["seen_track_ids"] = set(session.get("seen_track_ids", []))
            copied["seen_artists"] = set(session.get("seen_artists", []))
            copied.setdefault("catalog", {})
            copied.setdefault("branches", {})
            out[session_id] = copied
        return out

    def _serialize_history(self, history: Dict[str, Dict[str, Any]]) -> Dict[str, Dict[str, Any]]:
        out = {}
        for user_id, data in history.items():
            out[user_id] = {
                "seen_track_ids": sorted(list(data.get("seen_track_ids", set()))),
                "seen_artists": sorted(list(data.get("seen_artists", set()))),
                "liked_artists": sorted(list(data.get("liked_artists", set()))),
                "interactions": data.get("interactions", {}),
                "novelty_hits": data.get("novelty_hits", 0),
                "serendipity_hits": data.get("serendipity_hits", 0),
            }
        return out

    def _deserialize_history(self, history: Dict[str, Dict[str, Any]]) -> Dict[str, Dict[str, Any]]:
        out = {}
        for user_id, data in history.items():
            out[user_id] = {
                "seen_track_ids": set(data.get("seen_track_ids", [])),
                "seen_artists": set(data.get("seen_artists", [])),
                "liked_artists": set(data.get("liked_artists", [])),
                "interactions": data.get("interactions", {}),
                "novelty_hits": data.get("novelty_hits", 0),
                "serendipity_hits": data.get("serendipity_hits", 0),
            }
        return out
