import re
from pathlib import Path


class DocxExtractor:

    def extract_text(self, file_path: str) -> dict:
        try:
            from docx import Document
            from docx.opc.exceptions import PackageNotFoundError
        except ImportError:
            return {"error": "python-docx not installed. Run: pip install python-docx"}

        try:
            path = Path(file_path)
            if not path.exists():
                return {"error": f"File not found: {file_path}"}

            try:
                doc = Document(str(path))
            except (PackageNotFoundError, Exception) as exc:
                return {"error": f"Could not open file (corrupt or not a valid docx): {exc}"}

            sections = self._extract_sections(doc)
            tables_text = self._extract_tables(doc)

            full_parts = []
            for sec in sections:
                if sec["heading"]:
                    full_parts.append(sec["heading"])
                if sec["content"]:
                    full_parts.append(sec["content"])
            if tables_text:
                full_parts.append(tables_text)

            full_text = "\n\n".join(full_parts)

            return {
                "full_text": full_text,
                "sections": sections,
                "tables_text": tables_text,
                "word_count": len(full_text.split()),
            }

        except Exception as exc:
            return {"error": str(exc)}

    # ------------------------------------------------------------------

    def _extract_sections(self, doc) -> list[dict]:
        sections: list[dict] = []
        current_heading = ""
        current_content: list[str] = []

        for para in doc.paragraphs:
            style = para.style.name if para.style else ""
            text = self._clean(para.text)

            if not text:
                continue

            if style.startswith("Heading"):
                # Flush previous section
                if current_content or current_heading:
                    sections.append({
                        "heading": current_heading,
                        "content": "\n".join(current_content),
                        "level": self._heading_level(style),
                    })
                current_heading = text
                current_content = []
            else:
                current_content.append(text)

        # Flush last section
        if current_content or current_heading:
            sections.append({
                "heading": current_heading,
                "content": "\n".join(current_content),
                "level": 0,
            })

        # If no headings were found, return everything as one section
        if not sections:
            all_text = "\n".join(
                self._clean(p.text) for p in doc.paragraphs if p.text.strip()
            )
            sections = [{"heading": "", "content": all_text, "level": 0}]

        return sections

    def _extract_tables(self, doc) -> str:
        if not doc.tables:
            return ""

        parts: list[str] = []
        for table_idx, table in enumerate(doc.tables, start=1):
            rows: list[str] = []
            for row in table.rows:
                cells = [self._clean(cell.text) for cell in row.cells]
                # Deduplicate merged cells that repeat the same value side-by-side
                deduped = [cells[0]] + [
                    c for i, c in enumerate(cells[1:], 1) if c != cells[i - 1]
                ]
                rows.append(" | ".join(deduped))
            parts.append(f"[Table {table_idx}]\n" + "\n".join(rows))

        return "\n\n".join(parts)

    @staticmethod
    def _heading_level(style_name: str) -> int:
        """Return 1/2/3 for Heading 1/2/3, 0 for anything else."""
        for level in (1, 2, 3):
            if style_name == f"Heading {level}":
                return level
        return 0

    @staticmethod
    def _clean(text: str) -> str:
        text = re.sub(r"[ \t]+", " ", text)
        return text.strip()
