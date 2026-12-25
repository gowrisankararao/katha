import os, sys, unittest
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from core.tags import sanitize, split_script


class TagTests(unittest.TestCase):
    def test_sanitize_drops_unknown_markup(self):
        self.assertEqual(sanitize("<b>hi</b> [YAWN] **there**"), "hi there")
        self.assertIn("<happy>", sanitize("<happy>ok [LAUGH]"))
        self.assertIn("[LAUGH]", sanitize("<happy>ok [LAUGH]"))

    def test_emotion_is_carried_and_tag_only_parts_dropped(self):
        parts = split_script("<fear>Who is there? The door is open. </fear> Silence. <happy>")
        self.assertTrue(all(len(p["text"]) <= 500 for p in parts))
        self.assertEqual(parts[0]["emotion"], "fear")
        self.assertTrue(all(p["display"] for p in parts))
        self.assertTrue(any(p["text"].startswith("Silence") for p in parts))

    def test_tag_mid_paragraph_starts_new_part(self):
        parts = split_script("It was quiet. <happy> A light glowed.")
        self.assertEqual([p["emotion"] for p in parts], [None, "happy"])

    def test_speakers(self):
        parts = split_script("Narrator: Night fell.\nMira: <whisper>Who is there?\nNarrator: Nobody answered.")
        self.assertEqual([p["speaker"] for p in parts], ["Narrator", "Mira", "Narrator"])

    def test_long_sentence_split(self):
        parts = split_script("word " * 200)
        self.assertTrue(len(parts) > 1 and all(len(p["text"]) <= 260 for p in parts))


if __name__ == "__main__":
    unittest.main()
