
from lastfm_client import LastFMClient
import random
import math
from collections import deque

class Recommender:
    def __init__(self, lastfm_client, bandit):
        self.bandit = bandit
        self.lastfm = lastfm_client
        self.previous_ids = set()
        self.recently_recommended = deque(maxlen=3)

    def _normalize_artist_name(self, artist):
        if isinstance(artist, dict):
            return artist.get("name", "")
        return artist

    def _track_id(self, name, artist):
        return f"{name} - {self._normalize_artist_name(artist)}"

    def _score_candidate(self, track, context=None):
        tid = self._track_id(track.get("name"), track.get("artist"))
        base_score = self.bandit.get_score(tid)
        if not context:
            return base_score

        preferred_tags = context.get("preferred_tags") if isinstance(context, dict) else None
        if preferred_tags:
            tag_set = set(preferred_tags)
            track_tags = track.get("tags") or []
            track_tag_names = {
                t.get("name") if isinstance(t, dict) else t for t in track_tags
            }
            overlap = tag_set.intersection(track_tag_names)
            if overlap:
                base_score += 0.05 * len(overlap)

        audio_preferences = context.get("audio_preferences") if isinstance(context, dict) else None
        if isinstance(audio_preferences, dict):
            target_energy = audio_preferences.get("energy")
            target_valence = audio_preferences.get("valence")
            audio = track.get("audio_features") if isinstance(track, dict) else None
            track_energy = None
            track_valence = None
            if isinstance(audio, dict):
                track_energy = audio.get("energy")
                track_valence = audio.get("valence")
            if track_energy is None:
                track_energy = track.get("energy") if isinstance(track, dict) else None
            if track_valence is None:
                track_valence = track.get("valence") if isinstance(track, dict) else None
            if isinstance(target_energy, (int, float)) and isinstance(track_energy, (int, float)):
                base_score += 0.1 * (1 - abs(target_energy - track_energy))
            if isinstance(target_valence, (int, float)) and isinstance(track_valence, (int, float)):
                base_score += 0.1 * (1 - abs(target_valence - track_valence))
        return base_score

    def _dedupe_candidates(self, candidates, exclude_ids=None):
        unique_candidates = []
        seen_lower = set()
        if exclude_ids:
            self.previous_ids.update(exclude_ids)
        previous_ids_lower = {
            str(tid).strip().lower()
            for tid in self.previous_ids
            if isinstance(tid, str) and tid.strip()
        }

        for t in candidates:
            tid = self._track_id(t.get("name"), t.get("artist"))
            tid_lower = tid.strip().lower()
            if tid_lower in seen_lower or tid_lower in previous_ids_lower:
                continue
            seen_lower.add(tid_lower)
            t["id"] = tid
            unique_candidates.append(t)
        return unique_candidates

    def _sample_candidates(self, scored_candidates, limit=15):
        if len(scored_candidates) <= limit:
            selected = scored_candidates
        else:
            pool_size = max(limit * 3, 50)
            top_pool = scored_candidates[:pool_size]
            selected = random.sample(top_pool, limit)
        selected.sort(key=lambda x: x["score"], reverse=True)
        self.previous_ids.update(t["id"] for t in selected)
        self.recently_recommended.extend(t["id"] for t in selected)
        return selected

    def recommend_personal_top(self, top_k=1):
        # 추천 후보군 전체를 다시 수집 (랜덤 or 고정 artist 기반)
        # 또는 이전 사용 이력 기반으로 유사 트랙 수집
        # 예시로: 가장 최근 좋아요한 트랙 → 유사곡 탐색

        if not hasattr(self.bandit, "rewards"):
            return []

        # Step 1: 가장 높은 보상을 받은 트랙 ID 찾기
        best_items = sorted(
            self.bandit.rewards.items(),
            key=lambda x: x[1][0] / (x[1][0] + x[1][1] + 1e-9),
            reverse=True
        )
        if not best_items:
            return []

        best_item = best_items[0][0]  # e.g., "Gravity - John Mayer"
        name, artist = best_item.split(" - ")

        # Step 2: 유사곡 후보 수집
        candidates = self.gather_candidates(name, artist)

        # Step 3: 점수 계산
        results = []
        for t in candidates:
            tid = self._track_id(t["name"], t["artist"])
            t["id"] = tid
            t["score"] = self.bandit.get_score(tid)
            results.append(t)

        # Step 4: 상위 추천 추출
        results.sort(key=lambda x: x["score"], reverse=True)
        return results[:top_k]

    def gather_candidates(self, track_name, artist_name, tag=None):
        tracks = []
        seen_ids = set()

        sim_tracks = self.lastfm.get_similar_tracks(track_name, artist_name, limit=30)
        tracks.extend(sim_tracks)

        artist_tracks = self.lastfm.get_top_tracks_by_artist(artist_name, limit=20)
        tracks.extend(artist_tracks)

        if tag:
            tag_tracks = self.lastfm.get_top_tracks_by_tag(tag, limit=20)
            tracks.extend(tag_tracks)

        unique = []
        for t in tracks:
            tid = self._track_id(t["name"], t["artist"])
            if tid not in seen_ids:
                t["id"] = tid
                seen_ids.add(tid)
                unique.append(t)
        return unique

    # --- Helper: Candidate Scoring & Sampling ---
    def _rank_and_sample(self, candidates, limit=15, context=None):
        unique_candidates = self._dedupe_candidates(candidates)

        for t in unique_candidates:
            base_score = self._score_candidate(t, context)
            tid = t["id"]
            if tid in self.recently_recommended:
                base_score *= 0.1
            t["score"] = base_score + random.uniform(-0.05, 0.05)

        unique_candidates.sort(key=lambda x: x["score"], reverse=True)
        return self._sample_candidates(unique_candidates, limit)

    def recommend_artist_focus(self, artist_name, limit=15, exclude_ids=None, context=None):
        """
        Artist Digging:
        - Top Tracks from Artist (Top 50 -> Sample 3)
        - Similar Artists -> Top Tracks (5 Artists * 20 Tracks -> Sample rest)
        """
        if exclude_ids:
            self.previous_ids.update(exclude_ids)
        
        candidates = []
        
        # 1. Main Artist Tracks (Get lots, pick a few)
        main_tracks = self.lastfm.get_top_tracks_by_artist(artist_name, limit=50)
        # We want to force include some of the main artist's tracks?
        # Let's add them to the big pool, but maybe give them a slight score boost?
        # Or handled by _rank_and_sample?
        # User wants "Artist Digging", so the artist's tracks should be present but not dominate if boring.
        # Let's add them to candidates. 
        candidates.extend(main_tracks)
        
        # 2. Similar Artists
        similar_artists = self.lastfm.get_similar_artists(artist_name, limit=10) # Get 10 similar artists
        for sim in similar_artists:
            sim_tracks = self.lastfm.get_top_tracks_by_artist(sim["name"], limit=20)
            candidates.extend(sim_tracks)
            
        return self._rank_and_sample(candidates, limit, context)

    def recommend_track_focus(self, track_name, artist_name, limit=15, exclude_ids=None, context=None):
        """
        Track Digging:
        - Similar Tracks (Get 100 -> Sample limit)
        """
        if exclude_ids:
            self.previous_ids.update(exclude_ids)
        
        # Fetch HUGE pool of similar tracks
        candidates = self.lastfm.get_similar_tracks(track_name, artist_name, limit=100)
        
        # If not enough, maybe fetch top tracks of the artist + similar artists?
        if len(candidates) < limit * 2:
             candidates.extend(self.lastfm.get_top_tracks_by_artist(artist_name, limit=50))
             
        return self._rank_and_sample(candidates, limit, context)

    def recommend_genre_focus(self, genre, limit=15, exclude_ids=None, context=None):
        """
        Genre Digging:
        - Top Tracks for Tag (Get 100 -> Sample limit)
        """
        if exclude_ids:
            self.previous_ids.update(exclude_ids)
        
        candidates = self.lastfm.get_top_tracks_by_tag(genre, limit=100)
        
        return self._rank_and_sample(candidates, limit, context)

    def recommend_from_profile(self, profile_data, limit=15, exclude_ids=None, context=None):
        """
        Personalized Digging (My Taste)
        """
        candidates = self.collect_profile_candidates(profile_data)
        preferred_tags = [t.get("tag") for t in profile_data.get("top_tags", []) if isinstance(t, dict)]
        return self.rank_candidates(
            candidates,
            limit,
            exclude_ids,
            {
                "preferred_tags": preferred_tags,
                "audio_preferences": profile_data.get("audio_preferences"),
            },
        )

    def collect_profile_candidates(self, profile_data):
        candidates = []

        # 1. Artist-based (Top 10 Artists -> Top 10 Tracks each)
        top_artists = profile_data.get("top_artists", [])[:10]
        for artist_entry in top_artists:
            artist = artist_entry["artist"]
            tracks = self.lastfm.get_top_tracks_by_artist(artist, limit=10)
            candidates.extend(tracks)

        # 2. Tag-based (Top 5 Tags -> Top 20 Tracks each)
        top_tags = profile_data.get("top_tags", [])[:5]
        for tag_entry in top_tags:
            tag = tag_entry["tag"]
            tracks = self.lastfm.get_top_tracks_by_tag(tag, limit=20)
            candidates.extend(tracks)

        return candidates

    def rank_candidates(self, candidates, limit=15, exclude_ids=None, context=None):
        if exclude_ids:
            self.previous_ids.update(exclude_ids)
        return self._rank_and_sample(candidates, limit, context)

    def recommend_bulk(self, mode, track_name="", artist_name="", tag="", limit=15):
        # Legacy / Generic wrapper just in case
        if mode == "track":
            return self.recommend_track_focus(track_name, artist_name, limit)
        elif mode == "artist":
            return self.recommend_artist_focus(artist_name, limit)
        elif mode == "tag" or mode == "genre":
            return self.recommend_genre_focus(tag, limit)
        return []

    def give_feedback(self, track_id, reward):
        self.bandit.update(track_id, reward)
