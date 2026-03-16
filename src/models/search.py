from pydantic import BaseModel


class SearchRequest(BaseModel):
    query: str
    k: int = 10
    collection: str | None = None
    mimetype: str | None = None
    date_from: str | None = None
    date_to: str | None = None


class EntityInfo(BaseModel):
    name: str
    type: str
    normalized: str = ""


class SearchResult(BaseModel):
    document_id: str
    filename: str
    mimetype: str
    page: int
    text: str
    collection: str | None = None
    indexed_time: str
    score: float
    chunk_type: str | None = None
    image_path: str | None = None
    entities: list[EntityInfo] = []
    graph_expanded: bool = False


class AskRequest(BaseModel):
    question: str
    collection: str | None = None
