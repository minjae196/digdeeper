import requests
import json
import time

SPRING_BASE_URL = "http://localhost:8080/api/playlist"

# Mock Data (Same as verify_recommender.py)
mock_tracks = [
    {"name": "HUMBLE.", "artist": "Kendrick Lamar", "album": "DAMN."},
    {"name": "DNA.", "artist": "Kendrick Lamar", "album": "DAMN."},
    {"name": "Nights", "artist": "Frank Ocean", "album": "Blonde"},
    {"name": "Pink + White", "artist": "Frank Ocean", "album": "Blonde"},
    {"name": "GINZA", "artist": "J Balvin", "album": "Energia"},
]

def test_analyze_and_recommend():
    print(f"\n[Test] Testing Spring Boot Proxy: POST {SPRING_BASE_URL}/analyze")
    
    payload = {"tracks": mock_tracks}
    
    try:
        start_time = time.time()
        response = requests.post(f"{SPRING_BASE_URL}/analyze", json=payload)
        end_time = time.time()
        
        if response.status_code == 200:
            print(f"✅ Success! (Time: {end_time - start_time:.2f}s)")
            data = response.json()
            
            # Verify structure
            if "profile" in data and "recommendations" in data:
                print("✅ Response structure valid")
                print(f"   - User Profile: {json.dumps(data['profile'], indent=2, ensure_ascii=False)}")
                print(f"   - Recommendations Count: {len(data['recommendations'])}")
                
                if len(data['recommendations']) > 0:
                    rec = data['recommendations'][0]
                    print(f"   - Sample Recommendation: {rec.get('artist')} - {rec.get('name')}")
            else:
                print("❌ Invalid response structure")
                print(data)
        else:
            print(f"❌ Failed with Status Code: {response.status_code}")
            print(response.text)
            
    except requests.exceptions.ConnectionError:
        print("❌ Connection Error: Is the Spring Boot Server running on port 8080?")

if __name__ == "__main__":
    print("=== Spring Boot Integration Verification ===")
    test_analyze_and_recommend()
