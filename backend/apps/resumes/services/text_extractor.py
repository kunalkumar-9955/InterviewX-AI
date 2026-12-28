from dataclasses import dataclass
import io
import re
import unicodedata

import docx
from docx.oxml.table import CT_Tbl
from docx.oxml.text.paragraph import CT_P
from docx.table import Table
from docx.text.paragraph import Paragraph
import pymupdf
from django.conf import settings


class ResumeExtractionError(Exception):
    """User-safe error raised when resume text extraction cannot succeed."""

    def __init__(self, user_message: str, requires_ocr: bool = False):
        super().__init__(user_message)
        self.user_message = user_message
        self.requires_ocr = requires_ocr


@dataclass(frozen=True)
class TextExtractionResult:
    text: str
    page_count: int
    requires_ocr: bool = False


def _normalize_text(raw: str) -> str:
    if not raw:
        return ""
    text = unicodedata.normalize("NFKC", raw)
    text = text.replace("\x00", "")
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    # Normalize non-breaking spaces and excessive horizontal whitespace
    text = text.replace("\u00a0", " ")
    lines = [re.sub(r"[ \t]+", " ", line).strip() for line in text.split("\n")]
    # Collapse runs of 3+ empty lines to 2 lines
    cleaned_lines: list[str] = []
    empty_run = 0
    for line in lines:
        if not line:
            empty_run += 1
            if empty_run <= 2:
                cleaned_lines.append("")
        else:
            empty_run = 0
            cleaned_lines.append(line)
    return "\n".join(cleaned_lines).strip()


def extract_text_from_pdf(raw_bytes: bytes) -> TextExtractionResult:
    """Extract text page by page from PDF bytes using PyMuPDF, detecting scanned PDFs."""
    max_pages = getattr(settings, "RESUME_MAX_PAGES", 30)
    try:
        doc = pymupdf.open(stream=raw_bytes, filetype="pdf")
    except Exception:
        raise ResumeExtractionError("Unable to open the uploaded PDF document.")

    try:
        page_count = doc.page_count
        if page_count == 0:
            raise ResumeExtractionError("The PDF document contains no pages.")
        if doc.needs_pass:
            raise ResumeExtractionError(
                "Password-protected PDFs are not supported. Please upload an unlocked PDF."
            )
        if page_count > max_pages:
            raise ResumeExtractionError(
                f"The PDF has {page_count} pages, exceeding the maximum supported limit of {max_pages} pages."
            )

        page_texts: list[str] = []
        image_count = 0
        for page in doc:
            page_text = page.get_text("text") or ""
            if page_text.strip():
                page_texts.append(page_text)
            image_count += len(page.get_images(full=False))

        combined = _normalize_text("\n\n".join(page_texts))
        if len(combined) < 25:
            if image_count > 0 or page_count > 0:
                raise ResumeExtractionError(
                    "No selectable text could be extracted from this PDF. "
                    "It appears to be a scanned or image-only document that requires OCR, "
                    "which is currently unavailable.",
                    requires_ocr=True,
                )
            raise ResumeExtractionError("No readable text was found in the PDF document.")

        return TextExtractionResult(text=combined, page_count=page_count, requires_ocr=False)
    finally:
        doc.close()


def extract_text_from_docx(raw_bytes: bytes) -> TextExtractionResult:
    """Extract paragraphs and table rows in document order from DOCX bytes."""
    try:
        doc = docx.Document(io.BytesIO(raw_bytes))
    except Exception:
        raise ResumeExtractionError("Unable to open the uploaded DOCX document.")

    chunks: list[str] = []

    # Include header text if any (often contains candidate name/contact in DOCX templates)
    for section in doc.sections:
        for para in section.header.paragraphs:
            if para.text and para.text.strip():
                chunks.append(para.text.strip())

    for child in doc.element.body.iterchildren():
        if isinstance(child, CT_P):
            para = Paragraph(child, doc)
            if para.text and para.text.strip():
                chunks.append(para.text.strip())
        elif isinstance(child, CT_Tbl):
            table = Table(child, doc)
            for row in table.rows:
                seen_cells = set()
                row_values: list[str] = []
                for cell in row.cells:
                    tc_id = id(cell._tc)
                    if tc_id in seen_cells:
                        continue
                    seen_cells.add(tc_id)
                    cell_text = " ".join(
                        p.text.strip() for p in cell.paragraphs if p.text and p.text.strip()
                    )
                    if cell_text:
                        row_values.append(cell_text)
                if row_values:
                    chunks.append(" | ".join(row_values))

    combined = _normalize_text("\n".join(chunks))
    if len(combined) < 15:
        raise ResumeExtractionError(
            "No readable text could be extracted from this DOCX document."
        )

    return TextExtractionResult(text=combined, page_count=1, requires_ocr=False)


def extract_resume_text(file_type: str, raw_bytes: bytes) -> TextExtractionResult:
    """Dispatch text extraction based on validated resume file type."""
    if file_type == "pdf":
        return extract_text_from_pdf(raw_bytes)
    if file_type == "docx":
        return extract_text_from_docx(raw_bytes)
    raise ResumeExtractionError("Unsupported resume file type.")
