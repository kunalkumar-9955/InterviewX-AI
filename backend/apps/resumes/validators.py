from dataclasses import dataclass
import hashlib
import io
from pathlib import Path
import zipfile

import docx
import pymupdf
from django.conf import settings
from rest_framework import serializers

ALLOWED_EXTENSIONS = {".pdf": "pdf", ".docx": "docx"}

ALLOWED_MIME_TYPES = {
    "pdf": {
        "application/pdf",
        "application/x-pdf",
        "application/octet-stream",
    },
    "docx": {
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "application/zip",
        "application/x-zip-compressed",
        "application/octet-stream",
    },
}

DISALLOWED_MIME_PREFIXES = ("text/", "image/", "audio/", "video/")


@dataclass(frozen=True)
class ValidatedResumeUpload:
    original_filename: str
    file_type: str
    mime_type: str
    file_size: int
    sha256: str
    raw_bytes: bytes


def sanitize_original_filename(raw_name: str | None) -> str:
    """Extract safe basename and reject traversal or null-byte filenames."""
    if not raw_name or not isinstance(raw_name, str):
        raise serializers.ValidationError("A valid file name is required.")
    if "\x00" in raw_name or ".." in raw_name.replace("\\", "/").split("/"):
        raise serializers.ValidationError("Invalid filename.")
    cleaned = Path(raw_name.replace("\\", "/")).name.strip()
    if not cleaned or cleaned in {".", ".."}:
        raise serializers.ValidationError("Invalid filename.")
    return cleaned[:255]


def validate_resume_upload(uploaded_file) -> ValidatedResumeUpload:
    """Validate uploaded resume extension, size, MIME type, signature, and structural integrity."""
    if uploaded_file is None:
        raise serializers.ValidationError("Please select a PDF or DOCX resume file to upload.")

    original_filename = sanitize_original_filename(getattr(uploaded_file, "name", None))
    ext = Path(original_filename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise serializers.ValidationError(
            "Unsupported file format. Only PDF (.pdf) and DOCX (.docx) files are accepted."
        )
    file_type = ALLOWED_EXTENSIONS[ext]

    file_size = getattr(uploaded_file, "size", None)
    max_bytes = getattr(settings, "RESUME_MAX_FILE_SIZE_BYTES", 5 * 1024 * 1024)
    max_mb = getattr(settings, "RESUME_MAX_FILE_SIZE_MB", 5)

    if file_size is not None and file_size <= 0:
        raise serializers.ValidationError("The uploaded file is empty.")
    if file_size is not None and file_size > max_bytes:
        raise serializers.ValidationError(
            f"File exceeds the maximum allowed size of {max_mb} MB."
        )

    uploaded_file.seek(0)
    raw_bytes = uploaded_file.read(max_bytes + 1)
    uploaded_file.seek(0)

    if len(raw_bytes) == 0:
        raise serializers.ValidationError("The uploaded file is empty.")
    if len(raw_bytes) > max_bytes:
        raise serializers.ValidationError(
            f"File exceeds the maximum allowed size of {max_mb} MB."
        )

    content_type = (getattr(uploaded_file, "content_type", "") or "").split(";")[0].strip().lower()
    if content_type:
        if content_type.startswith(DISALLOWED_MIME_PREFIXES) or (
            content_type not in ALLOWED_MIME_TYPES[file_type]
        ):
            raise serializers.ValidationError(
                f"Invalid MIME type '{content_type}' for a .{file_type} file."
            )

    if file_type == "pdf":
        _validate_pdf_bytes(raw_bytes)
        canonical_mime = "application/pdf"
    else:
        _validate_docx_bytes(raw_bytes)
        canonical_mime = (
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        )

    sha256 = hashlib.sha256(raw_bytes).hexdigest()
    return ValidatedResumeUpload(
        original_filename=original_filename,
        file_type=file_type,
        mime_type=canonical_mime,
        file_size=len(raw_bytes),
        sha256=sha256,
        raw_bytes=raw_bytes,
    )


def _validate_pdf_bytes(raw_bytes: bytes) -> None:
    if b"%PDF-" not in raw_bytes[:1024]:
        raise serializers.ValidationError(
            "The uploaded file does not have a valid PDF signature."
        )
    try:
        doc = pymupdf.open(stream=raw_bytes, filetype="pdf")
    except Exception:
        raise serializers.ValidationError(
            "The uploaded PDF file appears corrupted or malformed."
        )
    try:
        if doc.page_count == 0:
            raise serializers.ValidationError("The uploaded PDF contains no pages.")
        if doc.needs_pass:
            raise serializers.ValidationError(
                "Password-protected PDFs are not supported. Please upload an unlocked PDF."
            )
    finally:
        doc.close()


def _validate_docx_bytes(raw_bytes: bytes) -> None:
    if not raw_bytes.startswith((b"PK\x03\x04", b"PK\x05\x06")):
        raise serializers.ValidationError(
            "The uploaded file does not have a valid DOCX signature."
        )
    try:
        with zipfile.ZipFile(io.BytesIO(raw_bytes)) as archive:
            names = set(archive.namelist())
            if "[Content_Types].xml" not in names or "word/document.xml" not in names:
                raise serializers.ValidationError(
                    "The uploaded file is not a valid Word (.docx) document."
                )
        docx.Document(io.BytesIO(raw_bytes))
    except serializers.ValidationError:
        raise
    except Exception:
        raise serializers.ValidationError(
            "The uploaded DOCX file appears corrupted or malformed."
        )
