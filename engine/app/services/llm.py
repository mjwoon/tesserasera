"""Anthropic LLM service: generate structured summaries."""
import json
import os
from datetime import datetime, timezone

from ..errors import APIError

_SUMMARY_PROMPT = """You are a research assistant. Given the title and abstract of an academic paper,
produce a structured JSON summary with these exact keys:
- tldr: one sentence summary
- contribution: main contribution (1-2 sentences)
- method: methodology description (1-2 sentences)
- results: key results or findings (1-2 sentences)

Respond with ONLY valid JSON, no markdown fences.

Title: {title}
Abstract: {abstract}"""


async def generate_summary(title: str, abstract: str) -> dict:
    """Generate paper summary via Anthropic API. Returns dict with summary fields."""
    api_key = os.getenv("ANTHROPIC_API_KEY", "")
    if not api_key:
        raise APIError(503, "LLM_UNAVAILABLE", "ANTHROPIC_API_KEY not configured", retryable=False)

    try:
        from anthropic import AsyncAnthropic  # noqa: PLC0415
        client = AsyncAnthropic(api_key=api_key)
        message = await client.messages.create(
            model="claude-haiku-4-5-20251001",
            max_tokens=512,
            messages=[
                {
                    "role": "user",
                    "content": _SUMMARY_PROMPT.format(title=title, abstract=abstract or ""),
                }
            ],
        )
    except Exception as exc:
        raise APIError(503, "LLM_UNAVAILABLE", f"Anthropic API error: {exc}", retryable=True)

    raw = message.content[0].text.strip()
    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        # Try to extract JSON from response
        import re  # noqa: PLC0415
        match = re.search(r"\{.*\}", raw, re.DOTALL)
        if match:
            data = json.loads(match.group())
        else:
            raise APIError(503, "LLM_UNAVAILABLE", "LLM returned non-JSON summary", retryable=True)

    return {
        "tldr": data.get("tldr"),
        "contribution": data.get("contribution"),
        "method": data.get("method"),
        "results": data.get("results"),
        "model": message.model,
        # 데이터모델 §4.1: generated_at은 요약 생성 시점 ISO8601
        "generated_at": datetime.now(timezone.utc).isoformat(),
    }
