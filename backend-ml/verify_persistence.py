from bandit.thompson_sampling import ThompsonSampling
import os
import json

def test_persistence():
    state_file = "test_state.json"
    
    # 1. Init and Update
    print("1. Initializing Bandit...")
    bandit = ThompsonSampling(state_file=state_file)
    bandit.update("track_123", 1.0) # Reward 1.0
    
    # 2. Check File
    if os.path.exists(state_file):
        print(f"2. File {state_file} created successfully.")
        with open(state_file, 'r') as f:
            print(f"   Content: {f.read()}")
    else:
        print(f"2. FAILURE: File {state_file} not created.")
        return

    # 3. Re-init (Simulate Restart)
    print("3. Re-initializing Bandit (Simulate Restart)...")
    bandit2 = ThompsonSampling(state_file=state_file)
    
    # 4. Verify State
    val = bandit2.get_value("track_123")
    print(f"4. Value for track_123: {val}")
    
    if val == 1.0:
        print("SUCCESS: State persisted and loaded correctly.")
    else:
        print(f"FAILURE: Expected 1.0, got {val}")

    # Cleanup
    os.remove(state_file)

if __name__ == "__main__":
    test_persistence()
