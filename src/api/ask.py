import json
import structlog
from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from dependencies import get_current_user, get_search_service, get_openai_client
from models.search import AskRequest

logger = structlog.get_logger()
router = APIRouter(prefix="/api", tags=["ask"])


@router.post("/ask")
async def ask_question(
    body: AskRequest,
    current_user: dict = Depends(get_current_user),
):
    search_service = get_search_service()
    openai_client = get_openai_client()
    query_vector = await search_service.embed_query(body.question)
    chunks = await search_service.search_chunks(
        query_vector=query_vector,
        owner=current_user["id"],
        k=5,
        collection=body.collection,
    )

    if not chunks:

        async def no_context():
            yield "data: Nenhum trecho relevante encontrado nos seus documentos.\n\n"
            yield "data: [DONE]\n\n"

        return StreamingResponse(
            no_context(),
            media_type="text/event-stream",
            headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
        )

    context = "\n\n---\n\n".join(
        f"[{c['filename']} p.{c['page']}]\n{c['text']}" for c in chunks
    )
    logger.info(
        "ask: streaming GPT response",
        owner=current_user["id"],
        chunks_used=len(chunks),
    )

    # Build source references for the frontend (includes image paths)
    sources = []
    for c in chunks:
        src = {
            "document_id": c.get("document_id", ""),
            "filename": c.get("filename", ""),
            "page": c.get("page"),
            "chunk_type": c.get("chunk_type"),
            "image_path": c.get("image_path"),
            "text": c.get("text", "")[:200],
        }
        sources.append(src)

    async def generate():
        # Send sources as first event
        yield f"event: sources\ndata: {json.dumps(sources)}\n\n"

        stream = await openai_client.chat.completions.create(
            model="gpt-4o-mini",
            stream=True,
            messages=[
                {
                    "role": "system",
                    "content": (
                        "You are a helpful assistant. Answer the user's question "
                        "using ONLY the provided document context. If the answer is "
                        "not in the context, say so. Respond in the same language as "
                        "the question."
                    ),
                },
                {
                    "role": "user",
                    "content": f"Context:\n{context}\n\nQuestion: {body.question}",
                },
            ],
        )
        async for chunk in stream:
            delta = chunk.choices[0].delta.content
            if delta:
                yield f"data: {delta}\n\n"
        yield "data: [DONE]\n\n"

    return StreamingResponse(
        generate(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
