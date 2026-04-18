from fastapi import APIRouter, Depends, HTTPException, status

from app.config import Settings, get_settings
from app.schemas import ReviewRequest, ReviewResponse
from app.services.groq_client import GroqClient, GroqServiceError, get_groq_client

router = APIRouter(prefix="/api", tags=["review"])


@router.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


@router.post(
    "/review",
    response_model=ReviewResponse,
    summary="Analyse a code snippet and return a structured review",
)
async def review_code(
    payload: ReviewRequest,
    settings: Settings = Depends(get_settings),
    groq: GroqClient = Depends(get_groq_client),
) -> ReviewResponse:
    if len(payload.code) > settings.MAX_CODE_CHARS:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"Code exceeds maximum size of {settings.MAX_CODE_CHARS} characters",
        )

    try:
        return await groq.review(code=payload.code, language=payload.language.value)
    except GroqServiceError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=str(exc),
        ) from exc
