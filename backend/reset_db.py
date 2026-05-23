"""Reset script — clears ALL data from Neon PostgreSQL and ChromaDB Cloud."""
import os
import sys

sys.stdout.reconfigure(encoding="utf-8")

from dotenv import load_dotenv
load_dotenv(os.path.join(os.path.dirname(__file__), ".env"))

DATABASE_URL    = os.environ["DATABASE_URL"]
CHROMA_HOST     = os.environ.get("CHROMA_HOST",     "api.trychroma.com")
CHROMA_API_KEY  = os.environ.get("CHROMA_API_KEY",  "")
CHROMA_TENANT   = os.environ.get("CHROMA_TENANT",   "")
CHROMA_DATABASE = os.environ.get("CHROMA_DATABASE", "first")

# 1. Clear PostgreSQL
print("Connecting to Neon PostgreSQL...")
import psycopg2
conn = psycopg2.connect(DATABASE_URL)
conn.autocommit = True
cur = conn.cursor()

TABLES = [
    "quiz_results",
    "chat_sessions",
    "quiz_cache",
    "summary_cache",
    "student_subjects",
    "contents",
    "students",
    "subjects",
    "classes",
    "users",
    "schools",
]

for table in TABLES:
    try:
        cur.execute(f'TRUNCATE TABLE "{table}" CASCADE')
        print(f"  [OK] Cleared {table}")
    except Exception as e:
        print(f"  [SKIP] {table}: {e}")

cur.close()
conn.close()
print("PostgreSQL: all tables cleared.\n")

# 2. Clear ChromaDB Cloud
print("Connecting to ChromaDB Cloud...")
try:
    import chromadb
    client = chromadb.HttpClient(
        host=CHROMA_HOST,
        ssl=True,
        headers={"x-chroma-token": CHROMA_API_KEY},
        tenant=CHROMA_TENANT,
        database=CHROMA_DATABASE,
    )
    collections = client.list_collections()
    if not collections:
        print("  (no collections found)")
    for col in collections:
        name = col if isinstance(col, str) else col.name
        client.delete_collection(name)
        print(f"  [OK] Deleted collection: {name}")
    print("ChromaDB: all collections cleared.\n")
except Exception as e:
    print(f"ChromaDB error: {e}\n")

print("Done. Both databases are now empty. Ready to start fresh!")
