import requests
from config import LASTFM_API_KEY

class LastFMClient:
    def __init__(self):
        self.api_key = LASTFM_API_KEY
        self.base_url = "http://ws.audioscrobbler.com/2.0/"

    def _make_request(self, method, params):
        params.update({
            "method": method,
            "api_key": self.api_key,
            "format": "json"
        })
        try:
            response = requests.get(self.base_url, params=params, timeout=10)
            response.raise_for_status()
            return response.json()
        except requests.exceptions.RequestException as e:
            print(f"Error calling Last.fm API ({method}): {e}")
            return {}
        except ValueError:
            print(f"Error decoding Last.fm response ({method})")
            return {}

    def get_similar_tracks(self, track_name, artist_name, limit=10):
        result = self._make_request("track.getSimilar", {
            "track": track_name,
            "artist": artist_name,
            "limit": limit
        })
        return result.get("similartracks", {}).get("track", [])

    def get_top_tracks_by_artist(self, artist_name, limit=10):
        result = self._make_request("artist.getTopTracks", {
            "artist": artist_name,
            "limit": limit
        })
        return result.get("toptracks", {}).get("track", [])

    def get_top_tracks_by_tag(self, tag, limit=10):
        result = self._make_request("tag.getTopTracks", {
            "tag": tag,
            "limit": limit
        })
        return result.get("tracks", {}).get("track", [])

    def get_track_tags(self, track_name, artist_name):
        result = self._make_request("track.getTopTags", {
            "track": track_name,
            "artist": artist_name
        })
        tags = result.get("toptags", {}).get("tag", [])
        return [t["name"] for t in tags]

    def get_artist_tags(self, artist_name):
        result = self._make_request("artist.getTopTags", {
            "artist": artist_name
        })
        tags = result.get("toptags", {}).get("tag", [])
        return [t["name"] for t in tags]

    def search_artist(self, query, limit=5):
        result = self._make_request("artist.search", {
            "artist": query,
            "limit": limit
        })
        artists = result.get("results", {}).get("artistmatches", {}).get("artist", [])
        # Return simplified list
        return [{"name": a["name"], "image": a.get("image", [{}])[-1].get("#text", "")} for a in artists]

    def search_track(self, query, artist=None, limit=5):
        params = {
            "track": query,
            "limit": limit
        }
        if artist:
            params["artist"] = artist
            
        result = self._make_request("track.search", params)
        tracks = result.get("results", {}).get("trackmatches", {}).get("track", [])
        return [{"name": t["name"], "artist": t["artist"], "image": t.get("image", [{}])[-1].get("#text", "")} for t in tracks]

    def get_similar_artists(self, artist_name, limit=10):
        result = self._make_request("artist.getSimilar", {
            "artist": artist_name,
            "limit": limit
        })
        artists = result.get("similarartists", {}).get("artist", [])
        return [{"name": a["name"], "match": a.get("match", 0), "image": a.get("image", [{}])[-1].get("#text", "")} for a in artists]

    def get_similar_tags(self, tag):
        # Primary: Try tag.getSimilar
        try:
            result = self._make_request("tag.getSimilar", {"tag": tag})
            tags = result.get("similartags", {}).get("tag", [])
            if tags:
                 return [t["name"] for t in tags]
        except:
            pass
        
        # Fallback: Get top artists for tag, then their tags
        try:
            print(f"Fallback: Fetching related tags for {tag} via artists...")
            top_artists = self.get_top_tracks_by_tag(tag, limit=3) # actually top tracks but let's see
            # wait, get_top_tracks_by_tag returns tracks.
            # Let's use tag.getTopArtists
            result = self._make_request("tag.getTopArtists", {"tag": tag, "limit": 3})
            artists = result.get("topartists", {}).get("artist", [])
            
            related_tags = set()
            for art in artists:
                art_tags = self.get_artist_tags(art["name"])
                for t in art_tags:
                    if t.lower() != tag.lower():
                        related_tags.add(t)
            
            return list(related_tags)[:10]
        except Exception as e:
            print(f"Error in similar tags fallback: {e}")
            return []
