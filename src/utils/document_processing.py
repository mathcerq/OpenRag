"""DoclingDocument to chunks extractor and text file processor."""

import os
from collections import defaultdict
from typing import List


def extract_relevant(doc_dict: dict) -> dict:
    """
    Parse the DoclingDocument dict returned by docling-serve into a slim
    representation with grouped, page-level text chunks and table chunks.

    Args:
        doc_dict: Full DoclingDocument as returned by docling-serve json_content.

    Returns:
        Dict with keys: id, filename, mimetype, chunks (list of page/table chunks).
    """
    origin = doc_dict.get("origin", {})
    chunks = []

    # 1) Free-text fragments grouped by page
    page_texts = defaultdict(list)
    for txt in doc_dict.get("texts", []):
        prov = txt.get("prov", [])
        page_no = prov[0].get("page_no") if prov else None
        if page_no is not None:
            page_texts[page_no].append(txt.get("text", "").strip())

    for page in sorted(page_texts):
        chunks.append(
            {"page": page, "type": "text", "text": "\n".join(page_texts[page])}
        )

    # 2) Tables — flatten cells to tab-separated rows
    for t_idx, table in enumerate(doc_dict.get("tables", [])):
        prov = table.get("prov", [])
        page_no = prov[0].get("page_no") if prov else None

        rows = defaultdict(list)
        for cell in table.get("data", {}).get("table_cells", []):
            r = cell.get("start_row_offset_idx")
            c = cell.get("start_col_offset_idx")
            text = cell.get("text", "").strip()
            rows[r].append((c, text))

        flat_rows = []
        for r in sorted(rows):
            cells = [t for _, t in sorted(rows[r], key=lambda x: x[0])]
            flat_rows.append("\t".join(cells))

        chunks.append(
            {
                "page": page_no,
                "type": "table",
                "table_index": t_idx,
                "text": "\n".join(flat_rows),
            }
        )

    # 3) Pictures — extract embedded images with base64 data
    import structlog
    _log = structlog.get_logger()

    raw_pictures = doc_dict.get("pictures", [])
    _log.info("Docling pictures field", count=len(raw_pictures))

    # Log first picture's full keys for debugging
    if raw_pictures:
        first = raw_pictures[0]
        _log.info(
            "First picture structure",
            top_keys=list(first.keys()),
            image_val=type(first.get("image")).__name__,
            has_annotations="annotations" in first,
            has_data="data" in first,
            has_uri="uri" in first,
            raw_sample=str(first)[:500],
        )

    pictures = []
    for p_idx, pic in enumerate(raw_pictures):
        prov = pic.get("prov", [])
        page_no = prov[0].get("page_no") if prov else None
        image_data = pic.get("image") or {}
        uri = image_data.get("uri", "")

        if uri and uri.startswith("data:image/"):
            pictures.append({
                "index": p_idx,
                "page": page_no,
                "uri": uri,
            })

    return {
        "id": origin.get("binary_hash"),
        "filename": origin.get("filename"),
        "mimetype": origin.get("mimetype"),
        "chunks": chunks,
        "pictures": pictures,
    }


def process_text_file(file_path: str) -> dict:
    """
    Process a plain text or markdown file without using docling.

    Splits content into ~1000-character chunks by paragraph.
    Returns the same structure as extract_relevant() for consistency.

    Args:
        file_path: Path to the .txt or .md file.

    Returns:
        Dict with keys: filename, mimetype, chunks.
    """
    chunk_size = 1000
    with open(file_path, "r", encoding="utf-8", errors="replace") as f:
        content = f.read()

    filename = os.path.basename(file_path)
    paragraphs = content.split("\n\n")
    chunks = []
    current_chunk = ""
    chunk_index = 0

    for para in paragraphs:
        para = para.strip()
        if not para:
            continue
        if len(current_chunk) + len(para) + 2 > chunk_size and current_chunk:
            chunks.append({"page": chunk_index + 1, "type": "text", "text": current_chunk.strip()})
            chunk_index += 1
            current_chunk = para
        else:
            current_chunk = (current_chunk + "\n\n" + para).lstrip("\n") if current_chunk else para

    if current_chunk.strip():
        chunks.append({"page": chunk_index + 1, "type": "text", "text": current_chunk.strip()})

    return {
        "filename": filename,
        "mimetype": "text/plain",
        "chunks": chunks,
    }


def chunk_texts_for_embeddings(
    texts: List[str], max_tokens: int = 8000
) -> List[List[str]]:
    """
    Split a list of text strings into batches that stay within the token limit.

    Uses tiktoken cl100k_base encoding for accurate counts. If a single text
    exceeds max_tokens, it is sub-chunked by token boundaries.

    Args:
        texts: List of text strings to batch.
        max_tokens: Maximum tokens per batch (default 8000, below 8191 API limit).

    Returns:
        List of batches, each batch being a list of text strings.
    """
    import tiktoken

    encoding = tiktoken.get_encoding("cl100k_base")
    batches: List[List[str]] = []
    current_batch: List[str] = []
    current_tokens = 0

    for text in texts:
        token_count = len(encoding.encode(text))

        if token_count > max_tokens:
            # Save pending batch first
            if current_batch:
                batches.append(current_batch)
                current_batch = []
                current_tokens = 0
            # Sub-chunk the oversized text
            tokens = encoding.encode(text)
            for i in range(0, len(tokens), max_tokens):
                chunk_tokens = tokens[i: i + max_tokens]
                batches.append([encoding.decode(chunk_tokens)])
        elif current_tokens + token_count > max_tokens:
            batches.append(current_batch)
            current_batch = [text]
            current_tokens = token_count
        else:
            current_batch.append(text)
            current_tokens += token_count

    if current_batch:
        batches.append(current_batch)

    return batches


def is_text_file(filename: str) -> bool:
    """Return True if filename has a plain-text extension."""
    ext = os.path.splitext(filename)[1].lower()
    return ext in (".txt", ".md")


def is_image_file(filename: str) -> bool:
    """Return True if filename has an image extension that benefits from OCR."""
    ext = os.path.splitext(filename)[1].lower()
    return ext in (".jpg", ".jpeg", ".png", ".tiff", ".tif", ".bmp", ".gif")
