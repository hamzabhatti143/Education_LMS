import re
from pathlib import Path


class PDFExtractor:

    def extract_text(self, file_path: str) -> dict:
        try:
            import fitz  # PyMuPDF
        except ImportError:
            return {"error": "PyMuPDF not installed. Run: pip install pymupdf"}

        try:
            path = Path(file_path)
            if not path.exists():
                return {"error": f"File not found: {file_path}"}

            doc = fitz.open(str(path))
            pages = []

            for page_num in range(len(doc)):
                page = doc[page_num]
                raw = page.get_text()
                cleaned = self._clean(raw)
                pages.append({"page_number": page_num + 1, "text": cleaned})

            doc.close()

            full_text = "\n\n".join(p["text"] for p in pages if p["text"])
            return {
                "full_text": full_text,
                "pages": pages,
                "total_pages": len(pages),
                "word_count": len(full_text.split()),
            }

        except Exception as exc:
            return {"error": str(exc)}

    def extract_by_topic(self, file_path: str) -> dict:
        """Split PDF by heading blocks (font size > 14). Each section is a topic."""
        return self._extract_by_heading(file_path)

    def extract_by_chapter(self, file_path: str) -> dict:
        """Backward-compatible alias — headings are topics, not chapters."""
        return self.extract_by_topic(file_path)

    def _extract_by_heading(self, file_path: str) -> dict:
        try:
            import fitz
        except ImportError:
            return {"error": "PyMuPDF not installed. Run: pip install pymupdf"}

        try:
            path = Path(file_path)
            if not path.exists():
                return {"error": f"File not found: {file_path}"}

            doc = fitz.open(str(path))
            chapters: list[dict] = []
            current_heading = "Introduction"
            current_blocks: list[str] = []

            for page_num in range(len(doc)):
                page = doc[page_num]
                # get_text("dict") returns blocks with font-size info
                block_data = page.get_text("dict")

                for block in block_data.get("blocks", []):
                    if block.get("type") != 0:  # 0 = text block
                        continue

                    block_text = ""
                    is_heading = False

                    for line in block.get("lines", []):
                        for span in line.get("spans", []):
                            size = span.get("size", 0)
                            text = span.get("text", "").strip()
                            if not text:
                                continue
                            if size > 14:
                                is_heading = True
                            block_text += text + " "

                    block_text = self._clean(block_text)
                    if not block_text:
                        continue

                    if is_heading:
                        # Save previous chapter before starting a new one
                        if current_blocks:
                            chapters.append({
                                "heading": current_heading,
                                "text": "\n".join(current_blocks),
                                "word_count": len(" ".join(current_blocks).split()),
                            })
                        current_heading = block_text
                        current_blocks = []
                    else:
                        current_blocks.append(block_text)

            # Flush last chapter
            if current_blocks:
                chapters.append({
                    "heading": current_heading,
                    "text": "\n".join(current_blocks),
                    "word_count": len(" ".join(current_blocks).split()),
                })

            doc.close()
            return {"chapters": chapters, "total_chapters": len(chapters)}

        except Exception as exc:
            return {"error": str(exc)}

    @staticmethod
    def _clean(text: str) -> str:
        text = re.sub(r"\n{3,}", "\n\n", text)
        text = re.sub(r"[ \t]+", " ", text)
        return text.strip()
