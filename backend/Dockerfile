FROM python:3.12-slim

# System packages needed by pytesseract (OCR) and PDF/image libs
RUN apt-get update && apt-get install -y --no-install-recommends \
        tesseract-ocr \
        libglib2.0-0 \
        libgl1 \
    && rm -rf /var/lib/apt/lists/*

# Install uv
RUN pip install --no-cache-dir uv

WORKDIR /app

# Copy dependency files first for better layer caching
COPY pyproject.toml uv.lock* ./

# Install dependencies into a virtual environment
# Once you have committed uv.lock, change this to: uv sync --frozen --no-dev
RUN uv sync --no-dev

# Copy the rest of the source code
COPY . .

# Create runtime directories so uploads and ChromaDB work on first start
RUN mkdir -p uploads/pdfs uploads/docs uploads/images chroma_db

# Hugging Face Spaces requires port 7860
EXPOSE 7860

# Run uvicorn using the venv created by uv
CMD [".venv/bin/uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "7860"]
