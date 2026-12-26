"""Sarvam Voice Agents: "Ask the storyteller", a chat with an agent you build on the Sarvam platform.

Needs the optional package `sarvam-conv-ai-sdk` and these environment variables
(all from the agent's "Deploy with code" page on the Sarvam platform):
SARVAM_APP_ID, SARVAM_ORG_ID, SARVAM_WORKSPACE_ID and SARVAM_AGENT_API_KEY (the Voice Agents API key).
"""
import asyncio
import uuid

from . import config as C
from .sarvam import ApiError


def configured():
    return bool((C.AGENT_KEY or C.KEY) and C.APP_ID and C.ORG_ID and C.WORKSPACE_ID)


async def _ask(message, session_id):
    from pydantic import SecretStr
    from sarvam_conv_ai_sdk import (AsyncSamvaadAgent, InteractionConfig, InteractionType,
                                    SarvamToolLanguageName)
    from sarvam_conv_ai_sdk.messages.types import UserIdentifierType

    replies, got = [], asyncio.Event()

    async def on_text(msg):
        replies.append(msg.text)
        got.set()

    config = InteractionConfig(
        user_identifier_type=UserIdentifierType.CUSTOM, user_identifier=session_id,
        org_id=C.ORG_ID, workspace_id=C.WORKSPACE_ID, app_id=C.APP_ID,
        interaction_type=InteractionType.CHAT,
        initial_language_name=SarvamToolLanguageName.ENGLISH, sample_rate=16000)
    agent = AsyncSamvaadAgent(api_key=SecretStr(C.AGENT_KEY or C.KEY), config=config, text_callback=on_text)
    await agent.start()
    try:
        await agent.wait_for_connect(timeout=8.0)
        got.clear(); replies.clear()               # drop the greeting, keep the real answer
        await agent.send_text(message)
        await asyncio.wait_for(got.wait(), timeout=25)
        await asyncio.sleep(1.2)                   # let a multi-part answer finish
    finally:
        await agent.stop()
    return " ".join(r for r in replies if r).strip()


def ask(message):
    if not configured():
        raise ApiError("The storyteller agent is not set up on this server.", 503)
    try:
        import sarvam_conv_ai_sdk  # noqa: F401
    except ImportError:
        raise ApiError("Install the package: pip install sarvam-conv-ai-sdk", 503)
    try:
        text = asyncio.run(_ask(message[:500], "katha-" + uuid.uuid4().hex[:10]))
    except ApiError:
        raise
    except Exception as e:
        if str(e) == "Failed to get signed URL: 404":
            raise ApiError(
                "Sarvam Voice Agents could not find the signed-URL endpoint or agent. "
                "Check SARVAM_APP_ID, SARVAM_ORG_ID and SARVAM_WORKSPACE_ID against "
                "the same agent's Deploy with code settings, and restart the server.", 502
            ) from e
        if str(e) == "Failed to get signed URL: 401":
            raise ApiError(
                "Sarvam Voice Agents rejected the credentials. Check SARVAM_AGENT_API_KEY "
                "and the agent IDs, then restart the server.", 502
            ) from e
        raise ApiError(f"The storyteller agent could not answer: {str(e)[:250]}", 502)
    if not text:
        raise ApiError("The agent did not reply. Please try again.", 504)
    return text
