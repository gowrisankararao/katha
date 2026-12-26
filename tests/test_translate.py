import unittest
from core.sarvam import translate_script


class TranslateScript(unittest.TestCase):
    def fake(self, seg):
        return "~" + seg.upper() + "~"

    def test_tags_and_labels_survive(self):
        src = "Narrator: <happy>Hello there. [LAUGH] Nice day.</happy>\nMira: <whisper>Be quiet.</whisper>"
        out = translate_script(src, "hi-IN", fn=self.fake)
        self.assertIn("Narrator: <happy>", out)
        self.assertIn("[LAUGH]", out)
        self.assertIn("Mira: <whisper>", out)
        self.assertIn("</whisper>", out)
        self.assertIn("HELLO THERE. [LAUGH] NICE DAY.", out)

    def test_tag_only_text_not_sent(self):
        sent = []
        translate_script("<sad>[SIGH]</sad>", "hi-IN", fn=lambda s: sent.append(s) or s)
        self.assertEqual(sent, [])


if __name__ == "__main__":
    unittest.main()
