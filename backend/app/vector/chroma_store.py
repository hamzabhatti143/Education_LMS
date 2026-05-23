import logging
from typing import Any

import chromadb

from app.utils.gemini import gemini_embed_batch

logger = logging.getLogger(__name__)

CHUNK_SIZE    = 500   # words per chunk
CHUNK_OVERLAP = 50    # words shared between consecutive chunks


class ChromaStore:

    def __init__(self):
        from app.config import get_settings
        settings = get_settings()
        self._client = chromadb.HttpClient(
            host=settings.CHROMA_HOST,
            ssl=True,
            headers={"x-chroma-token": settings.CHROMA_API_KEY},
            tenant=settings.CHROMA_TENANT,
            database=settings.CHROMA_DATABASE,
        )

    # ── Public API ────────────────────────────────────────────────────────────

    def get_or_create_collection(
        self,
        school_id: str,
        class_id: str,
        subject_id: str,
    ) -> chromadb.Collection:
        name = self._collection_name(school_id, class_id, subject_id)
        return self._client.get_or_create_collection(
            name=name,
            metadata={"hnsw:space": "cosine"},
        )

    def add_content(
        self,
        school_id: str,
        class_id: str,
        subject_id: str,
        content_id: str,
        text: str,
        metadata_dict: dict[str, Any] | None = None,
        chunk_id_prefix: str | None = None,
    ) -> dict:
        """Chunk text, embed all chunks in batches, upsert into the cloud collection."""
        try:
            chunks = self._split_chunks(text)
            if not chunks:
                return {"chunks_added": 0, "error": "Text produced no chunks"}

            col       = self.get_or_create_collection(school_id, class_id, subject_id)
            base_meta = {**(metadata_dict or {}), "content_id": str(content_id)}
            prefix    = chunk_id_prefix or str(content_id)
            ids       = [f"{prefix}_chunk_{i}" for i in range(len(chunks))]
            metadatas = [{**base_meta, "chunk_index": i} for i in range(len(chunks))]
            embeddings = self._embed_batch(chunks)

            batch = 500
            for start in range(0, len(chunks), batch):
                col.upsert(
                    ids=ids[start : start + batch],
                    documents=chunks[start : start + batch],
                    embeddings=embeddings[start : start + batch],
                    metadatas=metadatas[start : start + batch],
                )

            logger.info("add_content: %d chunks upserted for content_id=%s", len(chunks), content_id)
            return {"chunks_added": len(chunks), "error": None}

        except Exception as exc:
            logger.error("add_content error: %s", exc)
            return {"chunks_added": 0, "error": str(exc)}

    def search(
        self,
        school_id: str,
        class_id: str,
        subject_id: str,
        query: str,
        n_results: int = 5,
    ) -> list[str]:
        """Embed query and return the n_results most relevant text chunks."""
        try:
            col   = self.get_or_create_collection(school_id, class_id, subject_id)
            count = col.count()
            if count == 0:
                logger.warning("search: collection empty for %s/%s/%s", school_id, class_id, subject_id)
                return []

            n_results       = min(n_results, count)
            query_embedding = self._embed_batch([query])[0]

            results = col.query(
                query_embeddings=[query_embedding],
                n_results=n_results,
                include=["documents", "distances"],
            )

            docs = results.get("documents", [[]])[0]
            return [d for d in docs if d]

        except Exception as exc:
            logger.error("search error: %s", exc)
            return []

    def delete_content(
        self,
        school_id: str,
        class_id: str,
        subject_id: str,
        content_id: str,
    ) -> dict:
        """Remove all chunks for content_id (including per-topic chunk prefixes)."""
        try:
            col = self.get_or_create_collection(school_id, class_id, subject_id)
            cid = str(content_id)
            existing = col.get(where={"content_id": cid}, include=[])
            ids_to_delete = set(existing.get("ids", []))

            # Also remove legacy/topic chunks whose ids start with content_id_
            all_ids = col.get(include=[])  # may be large; fallback if empty
            for chunk_id in all_ids.get("ids", []):
                if chunk_id.startswith(f"{cid}_"):
                    ids_to_delete.add(chunk_id)

            ids_list = list(ids_to_delete)
            if ids_list:
                col.delete(ids=ids_list)
                logger.info("delete_content: removed %d chunks for content_id=%s", len(ids_list), content_id)

            return {"chunks_deleted": len(ids_list), "error": None}

        except Exception as exc:
            logger.error("delete_content error: %s", exc)
            return {"chunks_deleted": 0, "error": str(exc)}

    # ── Private helpers ───────────────────────────────────────────────────────

    @staticmethod
    def _collection_name(school_id: str, class_id: str, subject_id: str) -> str:
        def slug(uid: str) -> str:
            return str(uid).replace("-", "_")[:12]
        return f"s{slug(school_id)}_c{slug(class_id)}_sub{slug(subject_id)}"

    @staticmethod
    def _split_chunks(text: str) -> list[str]:
        words = text.split()
        if not words:
            return []
        chunks = []
        step   = CHUNK_SIZE - CHUNK_OVERLAP
        start  = 0
        while start < len(words):
            end   = start + CHUNK_SIZE
            chunks.append(" ".join(words[start:end]))
            if end >= len(words):
                break
            start += step
        return chunks

    def _embed_batch(self, texts: list[str]) -> list[list[float]]:
        return gemini_embed_batch(texts)
