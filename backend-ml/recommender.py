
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

    # --- Helper: Candidate Scoring & Sampling ---
    def _rank_and_sample(self, candidates, limit=15):
        unique_candidates = []
        seen = set()
        
        # 1. Deduplicate & Score
        for t in candidates:
            # Create robust ID
            artist_name = t.get("artist")
            if isinstance(artist_name, dict): artist_name = artist_name.get("name", "")
            tid = f"{t['name']} - {artist_name}"
            
            if tid in seen or tid in self.previous_ids:
                continue
            
            seen.add(tid)
            t["id"] = tid
            
            # Bandit Score + Random Noise for Variety
            base_score = self.bandit.get_score(tid)
            
            # Penalty for recently recommended (within session)
            if tid in self.recently_recommended:
                base_score *= 0.1 # Heavy penalty
                
            t["score"] = base_score + random.uniform(-0.05, 0.05)
            unique_candidates.append(t)
            
        # 2. Sort by Score
        unique_candidates.sort(key=lambda x: x["score"], reverse=True)
        
        # 3. Weighted/Random Sampling from Top N
        # Take Top 50 (or 3x limit) to maintain quality, then sample 'limit' from them to ensure variety.
        pool_size = max(limit * 3, 50)
        top_pool = unique_candidates[:pool_size]
        
        if len(top_pool) <= limit:
            selected = top_pool
        else:
            # Weighted random selection based on score? 
            # Or just simple random sample from the top tier? 
            # Simple random from top tier is safer for variety.
            selected = random.sample(top_pool, limit)
            
        # Sort selected by score again for display (best first)
        selected.sort(key=lambda x: x["score"], reverse=True)
        
        # Update History
        self.previous_ids.update(t["id"] for t in selected)
        self.recently_recommended.extend(t["id"] for t in selected)
        
        return selected

    def recommend_artist_focus(self, artist_name, limit=15, exclude_ids=None):
        """
        Artist Digging:
        - Top Tracks from Artist (Top 50 -> Sample 3)
        - Similar Artists -> Top Tracks (5 Artists * 20 Tracks -> Sample rest)
        """
        if exclude_ids: self.previous_ids.update(exclude_ids)
        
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
            
        return self._rank_and_sample(candidates, limit)

    def recommend_track_focus(self, track_name, artist_name, limit=15, exclude_ids=None):
        """
        Track Digging:
        - Similar Tracks (Get 100 -> Sample limit)
        """
        if exclude_ids: self.previous_ids.update(exclude_ids)
        
        # Fetch HUGE pool of similar tracks
        candidates = self.lastfm.get_similar_tracks(track_name, artist_name, limit=100)
        
        # If not enough, maybe fetch top tracks of the artist + similar artists?
        if len(candidates) < limit * 2:
             candidates.extend(self.lastfm.get_top_tracks_by_artist(artist_name, limit=50))
             
        return self._rank_and_sample(candidates, limit)

    def recommend_genre_focus(self, genre, limit=15, exclude_ids=None):
        """
        Genre Digging:
        - Top Tracks for Tag (Get 100 -> Sample limit)
        """
        if exclude_ids: self.previous_ids.update(exclude_ids)
        
        candidates = self.lastfm.get_top_tracks_by_tag(genre, limit=100)
        
        return self._rank_and_sample(candidates, limit)

    def recommend_from_profile(self, profile_data, limit=15, exclude_ids=None):
        """
        Personalized Digging (My Taste)
        """
        if exclude_ids: self.previous_ids.update(exclude_ids)
            
        candidates = []
        seen_ids = set()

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

        return self._rank_and_sample(candidates, limit)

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
