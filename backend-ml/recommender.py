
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
            tid = f"{t['name']} - {t['artist']['name']}"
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
            tid = f"{t['name']} - {t['artist']['name']}"
            if tid not in seen_ids:
                t["id"] = tid
                seen_ids.add(tid)
                unique.append(t)
        return unique

    def recommend_bulk(self, mode, track_name="", artist_name="", tag="", limit=50, exclude_ids=None):
        if exclude_ids is None:
            exclude_ids = []
        
        candidates = self.gather_candidates(track_name, artist_name, tag if mode == "tag" else None)

        results = []
        for t in candidates:
            tid = t["id"]
            if tid in exclude_ids: # Skip if ID is in exclude_ids
                continue

            t["score"] = self.bandit.get_score(tid)

            if tid in self.recently_recommended:
                t["score"] *= 0.5

            t["score"] += random.uniform(-0.2, 0.2)
            results.append(t)

        epsilon = 0.3 # Increased exploration
        if random.random() < epsilon:
            selected = random.sample(results, k=min(limit, len(results)))
        else:
            results.sort(key=lambda x: x["score"], reverse=True)
            selected = results[:limit]

        self.previous_ids = set(r["id"] for r in selected)
        self.recently_recommended.extend(self.previous_ids)
        return selected

    def recommend_from_profile(self, profile_data, limit=50, exclude_ids=None):
        """
        Generates recommendations based on User Profile (Top Tags, Top Artists).
        """
        if exclude_ids is None:
            exclude_ids = []
            
        candidates = []
        seen_ids = set()

        # 1. Artist-based Recommendations (Exploitation/Similarity)
        # For top 5 artists, get their top tracks or similar tracks
        top_artists = profile_data.get("top_artists", [])[:5]
        for artist_entry in top_artists:
            artist = artist_entry["artist"]
            # Get similar tracks to this artist's hits
            tracks = self.lastfm.get_top_tracks_by_artist(artist, limit=5)
            candidates.extend(tracks)

        # 2. Tag-based Recommendations (Exploration)
        # For top 3 tags, get top tracks
        top_tags = profile_data.get("top_tags", [])[:3]
        for tag_entry in top_tags:
            tag = tag_entry["tag"]
            tracks = self.lastfm.get_top_tracks_by_tag(tag, limit=10)
            candidates.extend(tracks)

        # 3. Process Candidates & Score with Bandit
        results = []
        for t in candidates:
            tid = f"{t['name']} - {t['artist']['name']}"
            if tid in seen_ids:
                continue
            if tid in exclude_ids:
                continue
            seen_ids.add(tid)
            
            t["id"] = tid
            # Thompson Sampling Score
            t["score"] = self.bandit.get_score(tid)
            
            # Penalize recently recommended
            if tid in self.recently_recommended:
                t["score"] *= 0.5
            
            # Add some noise for variety
            t["score"] += random.uniform(-0.1, 0.1)
            
            results.append(t)

        # 4. Select Top K
        results.sort(key=lambda x: x["score"], reverse=True)
        
        # Update history
        selected = results[:limit]
        self.previous_ids = set(r["id"] for r in selected)
        self.recently_recommended.extend(self.previous_ids)
        
        return selected

        return selected

    def give_feedback(self, track_id, reward):
        self.bandit.update(track_id, reward)
