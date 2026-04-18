from enum import Enum
from typing import Literal

from pydantic import BaseModel, Field, field_validator


class Language(str, Enum):
    python = "python"
    javascript = "javascript"
    typescript = "typescript"
    java = "java"
    go = "go"
    csharp = "csharp"
    cpp = "cpp"
    c = "c"
    rust = "rust"
    php = "php"
    ruby = "ruby"
    kotlin = "kotlin"
    swift = "swift"
    sql = "sql"


Severity = Literal["low", "medium", "high"]


class ReviewRequest(BaseModel):
    code: str = Field(..., min_length=1, description="Source code to review")
    language: Language = Field(..., description="Programming language of the snippet")

    @field_validator("code")
    @classmethod
    def _strip_not_empty(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("code must not be empty or whitespace only")
        return v


class Bug(BaseModel):
    line: int | None = Field(default=None, description="Line number (1-indexed) if known")
    severity: Severity = "medium"
    message: str


class Suggestion(BaseModel):
    title: str
    description: str


class ReviewResponse(BaseModel):
    score: int = Field(..., ge=0, le=100, description="Overall code quality score 0-100")
    language: str
    bugs: list[Bug] = Field(default_factory=list)
    suggestions: list[Suggestion] = Field(default_factory=list)
    refactored_code: str = Field(default="", description="Refactored version of the code")


class ErrorResponse(BaseModel):
    detail: str
    type: str
