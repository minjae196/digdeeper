import base64
import requests
import time

from services.http_retry import request_with_retry


class SpotifyAuthManager:
    def __init__(self, client_id, client_secret, redirect_uri, scope):
        self.client_id = client_id
        self.client_secret = client_secret
        self.redirect_uri = redirect_uri
        self.scope = scope
        # Authorization Code token store (user-scoped).
        self.user_token_info = None
        # Client Credentials token store (app-scoped).
        self.client_token_info = None

    def get_authorize_url(self):
        params = {
            "client_id": self.client_id,
            "response_type": "code",
            "redirect_uri": self.redirect_uri,
            "scope": self.scope,
        }
        return "https://accounts.spotify.com/authorize?" + requests.compat.urlencode(params)

    def get_token(self, code):
        auth_header = base64.b64encode(f"{self.client_id}:{self.client_secret}".encode()).decode()
        headers = {
            "Authorization": f"Basic {auth_header}",
            "Content-Type": "application/x-www-form-urlencoded"
        }
        data = {
            "grant_type": "authorization_code",
            "code": code,
            "redirect_uri": self.redirect_uri
        }
        response = request_with_retry(
            "POST",
            "https://accounts.spotify.com/api/token",
            headers=headers,
            data=data,
            timeout=10,
            max_retries=3,
        )
        response.raise_for_status()
        token_info = response.json()
        token_info["expires_at"] = time.time() + token_info["expires_in"]
        self.user_token_info = token_info
        return token_info

    def refresh_token(self):
        if not self.user_token_info or "refresh_token" not in self.user_token_info:
            raise Exception("No refresh token available.")

        auth_header = base64.b64encode(f"{self.client_id}:{self.client_secret}".encode()).decode()
        headers = {
            "Authorization": f"Basic {auth_header}",
            "Content-Type": "application/x-www-form-urlencoded"
        }
        data = {
            "grant_type": "refresh_token",
            "refresh_token": self.user_token_info["refresh_token"]
        }
        response = request_with_retry(
            "POST",
            "https://accounts.spotify.com/api/token",
            headers=headers,
            data=data,
            timeout=10,
            max_retries=3,
        )
        response.raise_for_status()
        new_token_info = response.json()
        previous_refresh_token = self.user_token_info.get("refresh_token")
        self.user_token_info.update(new_token_info)
        if previous_refresh_token and "refresh_token" not in self.user_token_info:
            self.user_token_info["refresh_token"] = previous_refresh_token
        self.user_token_info["expires_at"] = time.time() + self.user_token_info["expires_in"]
        return self.user_token_info

    def get_access_token(self):
        if self.user_token_info and time.time() < self.user_token_info["expires_at"]:
            return self.user_token_info["access_token"]
        elif self.user_token_info and "refresh_token" in self.user_token_info:
            return self.refresh_token()["access_token"]
        return None

    def get_client_credentials_token(self):
        """
        Obtains an access token using Client Credentials Flow (for public data/search).
        Caches the token and reuses it if still valid.
        Returns None if network/connection fails.
        """
        # Check if we already have a valid token
        if self.client_token_info and "access_token" in self.client_token_info:
            # Check if token is still valid (with 5 minute buffer)
            if "expires_at" in self.client_token_info and time.time() < (self.client_token_info["expires_at"] - 300):
                print(
                    "✅ Reusing cached Spotify token "
                    f"(expires in {int(self.client_token_info['expires_at'] - time.time())}s)"
                )
                return self.client_token_info["access_token"]
        
        # Token expired or doesn't exist, get a new one
        try:
            print("🔄 Fetching new Spotify Client Credentials token...")
            auth_header = base64.b64encode(f"{self.client_id}:{self.client_secret}".encode()).decode()
            headers = {
                "Authorization": f"Basic {auth_header}",
                "Content-Type": "application/x-www-form-urlencoded"
            }
            data = {"grant_type": "client_credentials"}
            
            response = request_with_retry(
                "POST",
                "https://accounts.spotify.com/api/token",
                headers=headers,
                data=data,
                timeout=10,
                max_retries=3,
            )
            response.raise_for_status()
            
            token_data = response.json()
            # For client credentials, we don't get a refresh token, just an access token with expiry
            token_data["expires_at"] = time.time() + token_data["expires_in"]
            self.client_token_info = token_data
            
            print(f"✅ New Spotify token obtained (valid for {token_data['expires_in']}s)")
            return token_data["access_token"]
        except (requests.exceptions.ConnectionError, requests.exceptions.Timeout, requests.exceptions.RequestException) as e:
            print(f"⚠️ Failed to get Spotify token: {e}")
            return None
