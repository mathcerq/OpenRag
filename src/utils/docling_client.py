"""Async HTTP client for docling-serve document conversion."""

from pathlib import Path

import httpx

from config.settings import DOCLING_SERVE_URL


class DoclingUnavailableError(Exception):
    """Raised when docling-serve is not reachable or returns an unexpected error."""


async def convert_file(
    file_path: str,
    *,
    httpx_client: httpx.AsyncClient,
    do_ocr: bool = False,
    extract_images: bool = True,
) -> dict:
    """
    Convert a local file via docling-serve and return the DoclingDocument dict.

    Args:
        file_path: Absolute path to the file to convert.
        httpx_client: Shared httpx.AsyncClient instance (caller manages lifecycle).
        do_ocr: If True, enable OCR (for image files like JPEG, PNG, TIFF).
        extract_images: If True, request embedded images at 2x scale.

    Returns:
        The ``json_content`` field from docling-serve response
        (i.e., the DoclingDocument dictionary).

    Raises:
        DoclingUnavailableError: When docling-serve is not reachable.
        httpx.HTTPStatusError: For non-connection HTTP errors.
    """
    url = f"{DOCLING_SERVE_URL}/v1alpha/convert/file"
    path = Path(file_path)
    file_bytes = path.read_bytes()

    form_data = {"to_formats": "json", "do_ocr": str(do_ocr).lower()}
    if extract_images:
        form_data["images_scale"] = "2.0"
        form_data["image_export_mode"] = "embedded"
        form_data["include_images"] = "true"

    try:
        response = await httpx_client.post(
            url,
            files={"files": (path.name, file_bytes)},
            data=form_data,
        )
        response.raise_for_status()
    except httpx.ConnectError as exc:
        raise DoclingUnavailableError(
            f"docling-serve is not reachable at {DOCLING_SERVE_URL}. "
            "It may still be loading models (takes 60-120s after container start)."
        ) from exc
    except httpx.TimeoutException as exc:
        raise DoclingUnavailableError(
            f"Timeout converting document via docling-serve: {exc}"
        ) from exc

    resp_json = response.json()

    errors = resp_json.get("errors", [])
    if errors:
        raise DoclingUnavailableError(f"docling-serve conversion errors: {errors}")

    doc_content = resp_json.get("document", {}).get("json_content")
    if doc_content is None:
        raise DoclingUnavailableError(
            "docling-serve response missing document.json_content"
        )

    return doc_content
