"""Check content status in the database."""
import os, sys
sys.stdout.reconfigure(encoding="utf-8")
from dotenv import load_dotenv
load_dotenv()

import psycopg2
conn = psycopg2.connect(os.environ["DATABASE_URL"])
cur = conn.cursor()

print("=== CONTENTS ===")
cur.execute("""
    SELECT c.id, c.chapter_name, c.file_type, c.is_published, c.is_processed,
           s.name as subject_name, cl.name as class_name
    FROM contents c
    LEFT JOIN subjects s ON s.id = c.subject_id
    LEFT JOIN classes cl ON cl.id = c.class_id
    ORDER BY c.created_at DESC
""")
rows = cur.fetchall()
if not rows:
    print("  No content found in database.")
for r in rows:
    print(f"  ID:        {r[0]}")
    print(f"  Chapter:   {r[1]}")
    print(f"  Type:      {r[2]}")
    print(f"  Published: {r[3]}")
    print(f"  Processed: {r[4]}")
    print(f"  Subject:   {r[5]}")
    print(f"  Class:     {r[6]}")
    print()

print("=== STUDENT SUBJECTS (assignments) ===")
cur.execute("""
    SELECT u.full_name, u.email, s.name as subject_name
    FROM student_subjects ss
    JOIN users u ON u.id = ss.student_id
    JOIN subjects s ON s.id = ss.subject_id
""")
rows = cur.fetchall()
if not rows:
    print("  No student-subject assignments found.")
for r in rows:
    print(f"  Student: {r[0]} ({r[1]}) -> Subject: {r[2]}")

cur.close()
conn.close()
