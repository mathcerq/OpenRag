"""LLM provider and service mapping models."""

from dataclasses import dataclass, field
from datetime import datetime, timezone
from uuid import uuid4


PROVIDER_TYPES = {
    "openai": "OpenAI",
    "google": "Google Gemini",
    "anthropic": "Anthropic Claude",
    "ollama": "Ollama (Local)",
}

SERVICE_TYPES = {
    "classify": "Classificar Documento",
    "embed": "Vetorizar (Embeddings)",
    "chat": "Chat / Perguntas",
}


@dataclass
class LLMProvider:
    provider_id: str = field(default_factory=lambda: str(uuid4()))
    name: str = ""
    provider_type: str = ""  # openai, google, anthropic, ollama
    api_key: str = ""
    default_model: str = ""
    created_at: str = field(
        default_factory=lambda: datetime.now(timezone.utc).isoformat()
    )

    def to_dict(self, mask_key: bool = True) -> dict:
        key_display = ""
        if self.api_key:
            key_display = f"****{self.api_key[-4:]}" if mask_key else self.api_key
        return {
            "provider_id": self.provider_id,
            "name": self.name,
            "provider_type": self.provider_type,
            "api_key": key_display,
            "default_model": self.default_model,
            "created_at": self.created_at,
        }


@dataclass
class ServiceMapping:
    service: str = ""  # classify, embed, chat
    provider_id: str | None = None
    model: str = ""
