import os, sys, unittest
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
os.environ.update(LIM_STORY="2", DAY_STORY="3", LIM_TTS="5", DAY_TTS="100")
from core import limits


class LimitTests(unittest.TestCase):
    def test_per_ip_hourly_limit(self):
        self.assertIsNone(limits.check("1.1.1.1", "/api/story", 1000))
        self.assertIsNone(limits.check("1.1.1.1", "/api/story", 1001))
        self.assertIn("hourly", limits.check("1.1.1.1", "/api/story", 1002))
        self.assertIsNone(limits.check("1.1.1.1", "/api/story", 1000 + 3700 + 1))  # window passed

    def test_daily_cap_for_everyone(self):
        out = [limits.check(f"9.9.9.{i}", "/api/translate", 5_000_000) for i in range(5)]
        self.assertIn("daily", " ".join(m for m in out if m))

    def test_unlimited_routes(self):
        self.assertIsNone(limits.check("1.1.1.1", "/api/split", 1000))


if __name__ == "__main__":
    unittest.main()
