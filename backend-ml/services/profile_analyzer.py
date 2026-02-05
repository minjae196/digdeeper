from collections import Counter
from lastfm_client import LastFMClient

class ProfileAnalyzer:
    def __init__(self):
        self.lastfm = LastFMClient()

    def analyze_profile(self, tracks):
        """
        Analyzes a list of tracks to determine user taste profile.
        Returns:
        {
            "top_tags": [{"tag": str, "count": int}, ...],
            "top_artists": [{"artist": str, "count": int}, ...]
        }
        """
        print(f"[ProfileAnalyzer] Analyzing {len(tracks)} tracks...")
        
        artist_counts = Counter()
        tag_counts = Counter()
        
        # 1. Artist Analysis (Local) & Tag Analysis (API Heavy)
        # To avoid rate limits, we might want to sample or batch this.
        # For ~200 tracks, 200 requests is okay but slow.
        # Strategy: 
        # - Always count artists locally.
        # - Fetch tags for Top 10 Artists + Random sample of 20 tracks?
        # - OR just fetch tags for every track if list is small (<50). 
        # - Let's try fetching artist tags for the unique artists in the playlist.
        
        for t in tracks:
            artist_raw = t.get('artist')
            if isinstance(artist_raw, dict):
                artist_name = artist_raw.get('name')
            else:
                artist_name = artist_raw

            if artist_name and artist_name != "Unknown Artist":
                artist_counts[artist_name] += 1
        
        # Get Top 20 Artists to query tags for
        top_artists = [a[0] for a in artist_counts.most_common(20)]
        
        print(f"[ProfileAnalyzer] Fetching tags for {len(top_artists)} top artists...")
        for artist in top_artists:
            tags = self.lastfm.get_artist_tags(artist)
            # Filter generic tags if needed
            filtered_tags = [tag for tag in tags if tag.lower() not in ['seen live', 'all']] 
            # Weighted by artist frequency in playlist?
            # Or just raw frequency of the tag appearing across different artists?
            # Let's count occurrence of tags across artists.
            tag_counts.update(filtered_tags[:5]) # Take top 5 tags per artist
            
        energy_values = []
        valence_values = []
        for t in tracks:
            audio = t.get("audio_features") if isinstance(t, dict) else None
            energy = None
            valence = None
            if isinstance(audio, dict):
                energy = audio.get("energy")
                valence = audio.get("valence")
            if energy is None:
                energy = t.get("energy") if isinstance(t, dict) else None
            if valence is None:
                valence = t.get("valence") if isinstance(t, dict) else None
            if isinstance(energy, (int, float)):
                energy_values.append(energy)
            if isinstance(valence, (int, float)):
                valence_values.append(valence)

        audio_preferences = None
        if energy_values or valence_values:
            audio_preferences = {
                "energy": sum(energy_values) / len(energy_values) if energy_values else None,
                "valence": sum(valence_values) / len(valence_values) if valence_values else None,
            }

        return {
            "top_tags": [{"tag": t, "count": c} for t, c in tag_counts.most_common(10)],
            "top_artists": [{"artist": a, "count": c} for a, c in artist_counts.most_common(10)],
            "audio_preferences": audio_preferences,
        }

if __name__ == "__main__":
    # Test Stub
    analyzer = ProfileAnalyzer()
    sample_tracks = [
        {"name": "Alright", "artist": "Kendrick Lamar"},
        {"name": "Ivy", "artist": "Frank Ocean"},
        {"name": "Pink + White", "artist": "Frank Ocean"},
        {"name": "Gravity", "artist": "John Mayer"}
    ]
    print(analyzer.analyze_profile(sample_tracks))
