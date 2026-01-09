from bandit.base import Bandit
import random

class ThompsonSampling(Bandit):
    def __init__(self, state_file="bandit_state.json", user=None):
        self.rewards = {}
        # If user is provided, create user-specific state file
        if user:
            base_name = state_file.replace('.json', '')
            self.state_file = f"{base_name}_{user}.json"
        else:
            self.state_file = state_file
        self.load_state()

    def update(self, item_id, reward):
        total_reward, total_count = self.rewards.get(item_id, (0.0, 0))
        total_reward += reward  # reward ∈ [0.0, 1.0]
        total_count += 1
        self.rewards[item_id] = (total_reward, total_count)
        self.save_state()

    def get_value(self, item_id):
        total_reward, total_count = self.rewards.get(item_id, (0.0, 1))
        return total_reward / total_count

    def get_score(self, item_id):
        total_reward, total_count = self.rewards.get(item_id, (0.0, 1))
        alpha = 1.0 + total_reward
        beta = 1.0 + total_count - total_reward
        score = random.betavariate(alpha, beta)
        # print(f"🎯 탐험/이용 {item_id} | Beta({alpha:.1f},{beta:.1f}) → score={score:.2f}")
        return score

    def save_state(self):
        import json
        try:
            with open(self.state_file, 'w') as f:
                json.dump(self.rewards, f)
            print(f"[Bandit] State saved to {self.state_file}")
        except Exception as e:
            print(f"[Bandit] Error saving state: {e}")

    def load_state(self):
        import json
        import os
        if os.path.exists(self.state_file):
            try:
                with open(self.state_file, 'r') as f:
                    # Convert lists back to tuples if JSON loaded them as lists
                    data = json.load(f)
                    self.rewards = {k: tuple(v) for k, v in data.items()}
                print(f"[Bandit] State loaded from {self.state_file}")
            except Exception as e:
                print(f"[Bandit] Error loading state: {e}")

