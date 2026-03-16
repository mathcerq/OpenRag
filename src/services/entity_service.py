"""Entity extraction service — extracts structured entities from document text via LLM."""

import json
import structlog

logger = structlog.get_logger()

ENTITY_TYPES = {
    "pessoa": "Pessoa (nome proprio)",
    "organizacao": "Organizacao (empresa, orgao, entidade)",
    "municipio": "Municipio ou cidade",
    "legislacao": "Legislacao (lei, resolucao, decreto, portaria, oficio)",
    "servico": "Servico ou produto",
    "local": "Local ou endereco",
    "data_evento": "Data ou evento relevante",
}

EXTRACTION_PROMPT = """Extraia todas as entidades relevantes do texto abaixo.

Tipos de entidade permitidos: {types}

Retorne APENAS um JSON array. Cada elemento deve ter:
- "name": nome da entidade como aparece no texto
- "type": um dos tipos acima

Regras:
- Extraia TODAS as entidades encontradas, nao apenas as principais
- Para legislacao, inclua o numero (ex: "Resolucao 456/2020")
- Para pessoas, use o nome completo quando disponivel
- Para organizacoes, use o nome oficial (ex: "ANATEL", nao "Agencia")
- NAO inclua entidades genericas ou vagas
- Se nao encontrar entidades, retorne []

Texto:
{text}

JSON:"""


async def extract_entities(openai_client, text: str, max_text_chars: int = 12000) -> list[dict]:
    """Extract entities from document text using GPT-4o-mini.

    Args:
        openai_client: AsyncOpenAI client.
        text: Concatenated document text.
        max_text_chars: Max chars to send (truncates to save tokens).

    Returns:
        List of dicts with name, type, normalized keys.
    """
    truncated = text[:max_text_chars]
    types_str = ", ".join(f'"{k}" ({v})' for k, v in ENTITY_TYPES.items())

    try:
        resp = await openai_client.chat.completions.create(
            model="gpt-4o-mini",
            temperature=0,
            messages=[
                {
                    "role": "system",
                    "content": "Voce e um extrator de entidades. Responda apenas com JSON valido.",
                },
                {
                    "role": "user",
                    "content": EXTRACTION_PROMPT.format(types=types_str, text=truncated),
                },
            ],
        )
        raw = resp.choices[0].message.content.strip()

        # Strip markdown fences if present
        if raw.startswith("```"):
            raw = raw.split("\n", 1)[1] if "\n" in raw else raw[3:]
            if raw.endswith("```"):
                raw = raw[:-3]
            raw = raw.strip()

        entities_raw = json.loads(raw)
        if not isinstance(entities_raw, list):
            logger.warning("Entity extraction returned non-list", raw=raw[:200])
            return []

        # Normalize and deduplicate
        seen = set()
        entities = []
        for e in entities_raw:
            name = e.get("name", "").strip()
            etype = e.get("type", "").strip().lower()
            if not name or etype not in ENTITY_TYPES:
                continue
            normalized = name.lower().strip()
            key = (normalized, etype)
            if key in seen:
                continue
            seen.add(key)
            entities.append({"name": name, "type": etype, "normalized": normalized})

        logger.info("Entities extracted", count=len(entities))
        return entities

    except json.JSONDecodeError as exc:
        logger.warning("Entity extraction JSON parse failed", error=str(exc))
        return []
    except Exception as exc:
        logger.error("Entity extraction failed", error=str(exc))
        return []
