"""Tests for services/llm.generate_summary — mocks Anthropic client (no real API call)."""
import json
from datetime import datetime
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest

from app.services.llm import generate_summary


def _fake_message(payload: dict, model: str = "claude-haiku-4-5-20251001"):
    """Build a stand-in for the Anthropic Message object."""
    block = SimpleNamespace(text=json.dumps(payload))
    return SimpleNamespace(content=[block], model=model)


async def test_generate_summary_fills_all_fields(monkeypatch):
    monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-test-dummy")
    payload = {
        "tldr": "One-line summary",
        "contribution": "Main contribution",
        "method": "Method description",
        "results": "Key results",
    }

    fake_client = SimpleNamespace(
        messages=SimpleNamespace(create=AsyncMock(return_value=_fake_message(payload)))
    )
    with patch("anthropic.AsyncAnthropic", return_value=fake_client):
        result = await generate_summary("Title", "Abstract text")

    assert result["tldr"] == "One-line summary"
    assert result["contribution"] == "Main contribution"
    assert result["method"] == "Method description"
    assert result["results"] == "Key results"
    assert result["model"] == "claude-haiku-4-5-20251001"


async def test_generate_summary_generated_at_is_valid_iso8601(monkeypatch):
    """generated_at must be a parseable ISO8601 timestamp (데이터모델 §4.1)."""
    monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-test-dummy")
    payload = {"tldr": "t", "contribution": "c", "method": "m", "results": "r"}

    fake_client = SimpleNamespace(
        messages=SimpleNamespace(create=AsyncMock(return_value=_fake_message(payload)))
    )
    with patch("anthropic.AsyncAnthropic", return_value=fake_client):
        result = await generate_summary("Title", "Abstract")

    generated_at = result["generated_at"]
    assert generated_at is not None
    # Must round-trip through datetime.fromisoformat without error
    parsed = datetime.fromisoformat(generated_at)
    assert parsed.tzinfo is not None  # timezone-aware (UTC)


async def test_generate_summary_no_api_key_raises(monkeypatch):
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    with pytest.raises(Exception) as exc_info:
        await generate_summary("Title", "Abstract")
    # APIError with LLM_UNAVAILABLE
    assert "LLM_UNAVAILABLE" in str(exc_info.value) or getattr(exc_info.value, "code", "") == "LLM_UNAVAILABLE"
