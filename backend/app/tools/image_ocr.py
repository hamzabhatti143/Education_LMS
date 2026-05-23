import re
from pathlib import Path

import pytesseract
pytesseract.pytesseract.tesseract_cmd = r"C:\Program Files\Tesseract-OCR\tesseract.exe"


class ImageOCR:

    def extract_text(self, file_path: str, lang: str = "eng+urd") -> dict:
        try:
            import pytesseract
            from PIL import Image
        except ImportError:
            return {"error": "Dependencies missing. Run: pip install pytesseract Pillow"}

        try:
            path = Path(file_path)
            if not path.exists():
                return {"error": f"File not found: {file_path}"}

            img = Image.open(str(path))
            img = self.preprocess_image(img)

            # Primary extraction
            raw_text = pytesseract.image_to_string(img, lang=lang)
            cleaned = self._clean(raw_text)

            # Confidence from image_to_data
            confidence = self._average_confidence(pytesseract, img, lang)

            language_detected = self._detect_language(cleaned)

            return {
                "extracted_text": cleaned,
                "confidence": confidence,
                "language_detected": language_detected,
            }

        except Exception as exc:
            return {"error": str(exc)}

    def preprocess_image(self, img):
        """Convert to grayscale, boost contrast and sharpness for better OCR."""
        from PIL import ImageEnhance

        img = img.convert("L")  # grayscale

        img = ImageEnhance.Contrast(img).enhance(2.0)
        img = ImageEnhance.Sharpness(img).enhance(2.0)

        return img

    # ------------------------------------------------------------------

    @staticmethod
    def _average_confidence(pytesseract, img, lang: str) -> float:
        """Return mean confidence (0-100) over all words tesseract recognised."""
        try:
            data = pytesseract.image_to_data(
                img, lang=lang, output_type=pytesseract.Output.DICT
            )
            scores = [
                int(c)
                for c in data.get("conf", [])
                if str(c).lstrip("-").isdigit() and int(c) >= 0
            ]
            return round(sum(scores) / len(scores), 2) if scores else 0.0
        except Exception:
            return 0.0

    @staticmethod
    def _detect_language(text: str) -> str:
        """Heuristic: flag as urdu if Urdu Unicode range chars dominate."""
        if not text:
            return "unknown"
        urdu_chars = sum(1 for ch in text if "؀" <= ch <= "ۿ")
        latin_chars = sum(1 for ch in text if ch.isascii() and ch.isalpha())
        if urdu_chars == 0 and latin_chars == 0:
            return "unknown"
        if urdu_chars > latin_chars:
            return "urdu"
        if latin_chars > urdu_chars:
            return "english"
        return "mixed"

    @staticmethod
    def _clean(text: str) -> str:
        text = re.sub(r"\n{3,}", "\n\n", text)
        text = re.sub(r"[ \t]+", " ", text)
        return text.strip()
