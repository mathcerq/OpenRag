"""LLM configuration service — manages providers and service mappings.

Persists to a JSON file so API keys survive backend restarts.
"""

import json
import os
import structlog
from pathlib import Path

from models.llm_config import LLMProvider, ServiceMapping, PROVIDER_TYPES, SERVICE_TYPES

logger = structlog.get_logger()

CONFIG_PATH = Path(os.getenv("LLM_CONFIG_PATH", "/app/data/llm_config.json"))

IMAGE_CATEGORIES = {
    "mapa": "Mapas",
    "foto": "Fotos",
    "grafico": "Graficos e Charts",
    "diagrama": "Diagramas",
    "tabela": "Tabelas",
    "logo": "Logotipos",
    "assinatura": "Assinaturas",
    "carimbo": "Carimbos e Selos",
    "captura": "Capturas de Tela",
    "outro": "Outros",
}


class LLMConfigService:
    def __init__(self) -> None:
        self._providers: dict[str, LLMProvider] = {}
        self._mappings: dict[str, ServiceMapping] = {}
        self._image_filters: dict[str, bool] = {k: True for k in IMAGE_CATEGORIES}
        self._load()

    # -- Persistence ----------------------------------------------------------

    def _load(self) -> None:
        if not CONFIG_PATH.exists():
            logger.info("No LLM config file found, starting fresh", path=str(CONFIG_PATH))
            return
        try:
            data = json.loads(CONFIG_PATH.read_text())
            for p in data.get("providers", []):
                provider = LLMProvider(**p)
                self._providers[provider.provider_id] = provider
            for m in data.get("mappings", []):
                mapping = ServiceMapping(**m)
                self._mappings[mapping.service] = mapping
            saved_filters = data.get("image_filters", {})
            for k in IMAGE_CATEGORIES:
                if k in saved_filters:
                    self._image_filters[k] = saved_filters[k]
            logger.info("LLM config loaded", providers=len(self._providers), mappings=len(self._mappings))
        except Exception as e:
            logger.error("Failed to load LLM config", error=str(e))

    def _save(self) -> None:
        CONFIG_PATH.parent.mkdir(parents=True, exist_ok=True)
        data = {
            "providers": [
                {
                    "provider_id": p.provider_id,
                    "name": p.name,
                    "provider_type": p.provider_type,
                    "api_key": p.api_key,
                    "default_model": p.default_model,
                    "created_at": p.created_at,
                }
                for p in self._providers.values()
            ],
            "mappings": [
                {
                    "service": m.service,
                    "provider_id": m.provider_id,
                    "model": m.model,
                }
                for m in self._mappings.values()
            ],
            "image_filters": self._image_filters,
        }
        CONFIG_PATH.write_text(json.dumps(data, indent=2))

    # -- Providers ------------------------------------------------------------

    def create_provider(self, name: str, provider_type: str, api_key: str, default_model: str) -> LLMProvider:
        provider = LLMProvider(
            name=name,
            provider_type=provider_type,
            api_key=api_key,
            default_model=default_model,
        )
        self._providers[provider.provider_id] = provider
        self._save()
        return provider

    def list_providers(self) -> list[dict]:
        return [p.to_dict(mask_key=True) for p in self._providers.values()]

    def get_provider(self, provider_id: str) -> LLMProvider | None:
        return self._providers.get(provider_id)

    def update_provider(self, provider_id: str, **kwargs) -> LLMProvider | None:
        provider = self._providers.get(provider_id)
        if not provider:
            return None
        for key, value in kwargs.items():
            if value is not None and hasattr(provider, key):
                setattr(provider, key, value)
        self._save()
        return provider

    def delete_provider(self, provider_id: str) -> bool:
        if provider_id not in self._providers:
            return False
        del self._providers[provider_id]
        # Remove any mappings using this provider
        for service, mapping in list(self._mappings.items()):
            if mapping.provider_id == provider_id:
                mapping.provider_id = None
                mapping.model = ""
        self._save()
        return True

    # -- Service Mappings -----------------------------------------------------

    def get_mappings(self) -> list[dict]:
        result = []
        for service_key, service_label in SERVICE_TYPES.items():
            mapping = self._mappings.get(service_key)
            provider = None
            if mapping and mapping.provider_id:
                p = self._providers.get(mapping.provider_id)
                if p:
                    provider = {"provider_id": p.provider_id, "name": p.name, "provider_type": p.provider_type}
            result.append({
                "service": service_key,
                "service_label": service_label,
                "provider": provider,
                "model": mapping.model if mapping else "",
            })
        return result

    def set_mapping(self, service: str, provider_id: str | None, model: str) -> dict | None:
        if service not in SERVICE_TYPES:
            return None
        if provider_id and provider_id not in self._providers:
            return None
        self._mappings[service] = ServiceMapping(
            service=service,
            provider_id=provider_id,
            model=model,
        )
        self._save()
        return self.get_mappings()

    # -- Lookup for pipeline usage --------------------------------------------

    def get_provider_for_service(self, service: str) -> tuple[LLMProvider | None, str]:
        """Return (provider, model) for a given service, or (None, '') if unmapped."""
        mapping = self._mappings.get(service)
        if not mapping or not mapping.provider_id:
            return None, ""
        provider = self._providers.get(mapping.provider_id)
        return provider, mapping.model

    @staticmethod
    def provider_types() -> dict:
        return PROVIDER_TYPES

    @staticmethod
    def service_types() -> dict:
        return SERVICE_TYPES

    # -- Image Filters ----------------------------------------------------------

    def get_image_filters(self) -> list[dict]:
        return [
            {"key": k, "label": IMAGE_CATEGORIES[k], "enabled": self._image_filters.get(k, True)}
            for k in IMAGE_CATEGORIES
        ]

    def set_image_filters(self, filters: dict[str, bool]) -> list[dict]:
        for k in IMAGE_CATEGORIES:
            if k in filters:
                self._image_filters[k] = filters[k]
        self._save()
        return self.get_image_filters()

    def is_image_category_enabled(self, category: str) -> bool:
        return self._image_filters.get(category, True)
