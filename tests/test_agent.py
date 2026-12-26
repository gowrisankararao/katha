import asyncio
import runpy
import sys
import types
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, patch

from core import agent
from core.sarvam import ApiError


class AgentTests(unittest.TestCase):
    def test_agent_key_config_and_legacy_fallback(self):
        config_path = Path(__file__).resolve().parent.parent / "core" / "config.py"
        with patch.object(Path, "exists", return_value=False):
            with patch.dict("os.environ", {"SARVAM_API_KEY": "model-key"}, clear=True):
                self.assertEqual(runpy.run_path(str(config_path))["AGENT_KEY"], "")
            with patch.dict("os.environ", {
                "SARVAM_API_KEY": "model-key", "SARVAM_AGENT_API_KEY": "agent-key"
            }, clear=True):
                self.assertEqual(runpy.run_path(str(config_path))["AGENT_KEY"], "agent-key")
            with patch.dict("os.environ", {"SARVAM_AGENT_KEY": "legacy-key"}, clear=True):
                self.assertEqual(runpy.run_path(str(config_path))["AGENT_KEY"], "legacy-key")

    def test_agent_passes_voice_agent_key_to_sdk(self):
        sdk = types.ModuleType("sarvam_conv_ai_sdk")
        messages = types.ModuleType("sarvam_conv_ai_sdk.messages")
        message_types = types.ModuleType("sarvam_conv_ai_sdk.messages.types")
        pydantic = types.ModuleType("pydantic")
        pydantic.SecretStr = lambda value: value
        sdk.InteractionConfig = lambda **kwargs: kwargs
        sdk.InteractionType = types.SimpleNamespace(CHAT="chat")
        sdk.SarvamToolLanguageName = types.SimpleNamespace(ENGLISH="English")
        message_types.UserIdentifierType = types.SimpleNamespace(CUSTOM="custom")
        captured = {}

        class FakeAgent:
            def __init__(self, **kwargs):
                captured.update(kwargs)

            async def start(self):
                pass

            async def wait_for_connect(self, timeout):
                pass

            async def send_text(self, message):
                await captured["text_callback"](types.SimpleNamespace(text="A story"))

            async def stop(self):
                captured["stopped"] = True

        sdk.AsyncSamvaadAgent = FakeAgent
        modules = {
            "pydantic": pydantic,
            "sarvam_conv_ai_sdk": sdk,
            "sarvam_conv_ai_sdk.messages": messages,
            "sarvam_conv_ai_sdk.messages.types": message_types,
        }
        with patch.dict(sys.modules, modules), \
             patch.object(agent.C, "AGENT_KEY", "agent-key"), \
             patch.object(agent.asyncio, "sleep", new_callable=AsyncMock):
            self.assertEqual(asyncio.run(agent._ask("Hello", "session")), "A story")
        self.assertEqual(captured["api_key"], "agent-key")
        self.assertTrue(captured["stopped"])

    def test_signed_url_401_explains_voice_agent_credentials(self):
        with patch.object(agent, "configured", return_value=True), \
             patch.dict(sys.modules, {"sarvam_conv_ai_sdk": types.ModuleType("sarvam_conv_ai_sdk")}), \
             patch.object(agent, "_ask", new_callable=AsyncMock,
                          side_effect=Exception("Failed to get signed URL: 401")):
            with self.assertRaises(ApiError) as caught:
                agent.ask("Hello")
        self.assertEqual(caught.exception.status, 502)
        self.assertIn("SARVAM_AGENT_API_KEY", str(caught.exception))

    def test_signed_url_404_explains_agent_identifiers(self):
        with patch.object(agent, "configured", return_value=True), \
             patch.dict(sys.modules, {"sarvam_conv_ai_sdk": types.ModuleType("sarvam_conv_ai_sdk")}), \
             patch.object(agent, "_ask", new_callable=AsyncMock,
                          side_effect=Exception("Failed to get signed URL: 404")):
            with self.assertRaises(ApiError) as caught:
                agent.ask("Hello")
        self.assertEqual(caught.exception.status, 502)
        for name in ("SARVAM_APP_ID", "SARVAM_ORG_ID", "SARVAM_WORKSPACE_ID"):
            self.assertIn(name, str(caught.exception))


if __name__ == "__main__":
    unittest.main()
