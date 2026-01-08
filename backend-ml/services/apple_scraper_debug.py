from bs4 import BeautifulSoup
import json
import os
import sys

sys.stdout.reconfigure(encoding='utf-8')

def analyze_json_structure():
    file_path = "apple_playlist_debug.html"
    if not os.path.exists(file_path):
        file_path = "../apple_playlist_debug.html"

    print(f"Reading file: {file_path}")
    with open(file_path, "r", encoding="utf-8") as f:
        html = f.read()

    soup = BeautifulSoup(html, "html.parser")
    
    script_tag = soup.find("script", id="serialized-server-data")
    if not script_tag:
        print("Script with id 'serialized-server-data' NOT FOUND.")
        return

    try:
        data = json.loads(script_tag.string)
        print("JSON parsed successfully!")
        
        # We know structure is like [{'intent':..., 'data':...}]
        if not isinstance(data, list) or len(data) == 0:
            print("Unknown structure (not a list or empty).")
            return

        item0 = data[0]
        if 'data' not in item0:
            print("No 'data' key in first item.")
            return

        inner_data = item0['data']
        print(f"inner_data type: {type(inner_data)}")
        
        if isinstance(inner_data, dict):
            print(f"inner_data keys: {list(inner_data.keys())}")
            
            # Check for sections
            if 'sections' in inner_data:
                print(f"Found 'sections'! Count: {len(inner_data['sections'])}")
                for i, sec in enumerate(inner_data['sections']):
                    print(f"  Section {i} keys: {list(sec.keys())}")
                    if 'items' in sec:
                         print(f"    Item count: {len(sec['items'])}")
                         if len(sec['items']) > 0:
                             print(f"    Sample Item: {json.dumps(sec['items'][0], indent=2, ensure_ascii=False)[:300]}...")

            # Check for relationships (sometimes used for tracks)
            if 'relationships' in inner_data:
                 print(f"Found 'relationships': {list(inner_data['relationships'].keys())}")
                 if 'tracks' in inner_data['relationships']:
                     tracks_data = inner_data['relationships']['tracks']
                     print(f"  Tracks data keys: {list(tracks_data.keys())}")
                     if 'data' in tracks_data:
                         print(f"  Track list length: {len(tracks_data['data'])}")
                         if len(tracks_data['data']) > 0:
                             print(f"  Sample Track: {json.dumps(tracks_data['data'][0], indent=2, ensure_ascii=False)[:300]}...")

        elif isinstance(inner_data, list):
             print(f"inner_data is a list with length {len(inner_data)}")
             if len(inner_data) > 0:
                 print(f"Sample element: {inner_data[0]}")

    except json.JSONDecodeError as e:
        print(f"JSON parsing error: {e}")

if __name__ == "__main__":
    analyze_json_structure()
