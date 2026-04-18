from __future__ import annotations

import json
import logging
from functools import lru_cache

from groq import AsyncGroq

from app.config import Settings, get_settings
from app.prompts import SYSTEM_PROMPT, build_user_prompt
from app.schemas import ReviewResponse

logger = logging.getLogger(__name__)


class GroqServiceError(Exception):
    """Raised when the Groq call or its response cannot be processed."""


class GroqClient:
    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._client = AsyncGroq(
            api_key=settings.GROQ_API_KEY,
            timeout=settings.GROQ_TIMEOUT_SECONDS,
        )

    async def review(self, code: str, language: str) -> ReviewResponse:
        try:
            completion = await self._client.chat.completions.create(
                model=self._settings.GROQ_MODEL,
                messages=[
                    {"role": "system", "content": SYSTEM_PROMPT},
                    {"role": "user", "content": build_user_prompt(code, language)},
                ],
                response_format={"type": "json_object"},
                temperature=0.2,
                max_tokens=2048,
            )
        except Exception as exc:
            logger.exception("Groq API call failed")
            raise GroqServiceError(f"Groq API call failed: {exc}") from exc

        if not completion.choices:
            raise GroqServiceError("Groq returned no choices")

        raw_content = completion.choices[0].message.content or ""
        if not raw_content.strip():
            raise GroqServiceError("Groq returned an empty response")

        try:
            payload = json.loads(raw_content)
        except json.JSONDecodeError as exc:
            logger.error("Failed to parse JSON from model: %s", raw_content[:500])
            raise GroqServiceError(f"Model did not return valid JSON: {exc}") from exc

        payload.setdefault("language", language)

        try:
            return ReviewResponse.model_validate(payload)
        except Exception as exc:
            logger.error("Model JSON did not match schema: %s", payload)
            raise GroqServiceError(f"Model JSON did not match schema: {exc}") from exc


@lru_cache
def get_groq_client() -> GroqClient:
    return GroqClient(get_settings())
