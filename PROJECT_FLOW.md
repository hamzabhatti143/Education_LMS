# EduPlatform — Complete Project Flow

## Table of Contents

1. [System Overview](#1-system-overview)
2. [Technology Stack](#2-technology-stack)
3. [Directory Structure](#3-directory-structure)
4. [Database Schema](#4-database-schema)
5. [Authentication Flow](#5-authentication-flow)
6. [Role System](#6-role-system)
7. [School & Teacher Onboarding Flow](#7-school--teacher-onboarding-flow)
8. [Class & Subject Management Flow](#8-class--subject-management-flow)
9. [Student Onboarding Flow](#9-student-onboarding-flow)
10. [Content Upload & Processing Pipeline](#10-content-upload--processing-pipeline)
11. [AI Tutor (EduBot) Chat Flow](#11-ai-tutor-edubot-chat-flow)
12. [Study Notes Flow](#12-study-notes-flow)
13. [Quiz Flow](#13-quiz-flow)
14. [Analytics Flow](#14-analytics-flow)
15. [API Reference](#15-api-reference)
16. [External Services](#16-external-services)
17. [Frontend Routes & Pages](#17-frontend-routes--pages)
18. [Environment Variables](#18-environment-variables)
19. [How to Run](#19-how-to-run)

---

## 1. System Overview

EduPlatform is a multi-tenant AI-powered Learning Management System (LMS) built for schools and educational institutions. It allows:

- **Schools** to register and manage teachers, classes, and students.
- **Teachers** to upload curriculum content (PDFs, Word docs, images) and track student performance.
- **Students** to chat with an AI tutor (EduBot), study auto-generated notes, take practice quizzes, and track their own progress.

The AI layer is strictly **syllabus-bound** — EduBot only answers questions based on content uploaded by teachers, never from general internet knowledge.

```
┌─────────────────────────────────────────────────────────────┐
│                        BROWSER                              │
│   Next.js 14  ·  Tailwind CSS  ·  Zustand  ·  Axios        │
└───────────────────────┬─────────────────────────────────────┘
                        │  HTTP/REST (JSON)
┌───────────────────────▼─────────────────────────────────────┐
│                    FastAPI Backend                          │
│   Auth · Schools · Classes · Students · Content             │
│   Chat · Analytics · Teachers                               │
└────┬──────────────┬──────────────┬──────────────────────────┘
     │              │              │
     ▼              ▼              ▼
 Neon DB        ChromaDB        OpenAI API
 (PostgreSQL)   Cloud           (GPT-4o-mini
 (all records)  (vector store)   + embeddings)
```

---

## 2. Technology Stack

| Layer | Technology |
|---|---|
| Frontend framework | Next.js 14 (App Router) |
| Frontend styling | Tailwind CSS |
| Frontend state | Zustand (auth + class selection) |
| Frontend HTTP | Axios |
| Backend framework | FastAPI (Python) |
| ORM | SQLAlchemy 2.0 |
| Database | Neon (PostgreSQL serverless) |
| Vector store | ChromaDB Cloud |
| AI agent | OpenAI Agents SDK (`gpt-4o-mini`) |
| Embeddings | OpenAI `text-embedding-3-small` |
| Auth tokens | JWT (python-jose) |
| Password hashing | passlib + bcrypt 4.0.1 |
| PDF extraction | PyMuPDF |
| DOCX extraction | python-docx |
| Image OCR | pytesseract + Tesseract |
| Excel parsing | openpyxl + pandas |

---

## 3. Directory Structure

```
edu-lms-ssystem/
├── backend/
│   ├── app/
│   │   ├── agents/
│   │   │   ├── tutor_agent.py       # EduBot agent class + system prompt
│   │   │   └── agent_tools.py       # 7 @function_tool tools for the agent
│   │   ├── models/
│   │   │   ├── school.py            # School table
│   │   │   ├── user.py              # User table (all roles)
│   │   │   ├── class_.py            # Class table
│   │   │   ├── subject.py           # Subject table + student_subjects join
│   │   │   ├── student.py           # Student profile table
│   │   │   ├── content.py           # Uploaded content table
│   │   │   ├── session.py           # ChatSession + QuizResult tables
│   │   │   └── cache.py             # QuizCache + SummaryCache tables
│   │   ├── routers/
│   │   │   ├── auth.py              # /login, /register, /me
│   │   │   ├── schools.py           # /register, /my
│   │   │   ├── classes.py           # CRUD + subject management
│   │   │   ├── students.py          # add-single, bulk-upload, assign-subjects
│   │   │   ├── teachers.py          # list, pending, approve, reject
│   │   │   ├── content.py           # upload, student endpoints, publish/delete
│   │   │   ├── chat.py              # subjects, sessions, message
│   │   │   └── analytics.py        # dashboard, class, student analytics
│   │   ├── tools/
│   │   │   ├── pdf_extractor.py     # PyMuPDF text extraction
│   │   │   ├── docx_extractor.py    # python-docx extraction
│   │   │   ├── image_ocr.py         # Tesseract OCR (+ Urdu support)
│   │   │   ├── quiz_generator.py    # LLM → MCQ questions, cached
│   │   │   └── summary_generator.py # LLM → Q&A / definitions / notes, cached
│   │   ├── vector/
│   │   │   └── chroma_store.py      # ChromaDB Cloud client + chunking + embed
│   │   ├── utils/
│   │   │   ├── auth.py              # JWT, password hashing, require_role()
│   │   │   ├── helpers.py           # generate_school_code(), etc.
│   │   │   └── types.py             # GUID SQLAlchemy type (UUID → varchar)
│   │   ├── config.py                # pydantic-settings (reads .env)
│   │   ├── database.py              # SQLAlchemy engine, SessionLocal, init_db()
│   │   └── main.py                  # FastAPI app, CORS, routers, lifespan
│   ├── uploads/
│   │   ├── pdfs/                    # Uploaded PDF files
│   │   ├── docs/                    # Uploaded DOCX files
│   │   └── images/                  # Uploaded image files
│   ├── requirements.txt
│   └── .env
│
└── frontend/
    └── src/
        ├── app/
        │   ├── layout.tsx            # Root layout (AuthProvider + Toaster)
        │   ├── page.tsx              # Redirect → /login
        │   ├── (auth)/
        │   │   ├── login/page.tsx    # Login form
        │   │   └── register/page.tsx # School register + teacher join tabs
        │   ├── teacher/
        │   │   ├── layout.tsx        # Sidebar, class selector, logout
        │   │   ├── dashboard/        # Metrics, recent activity
        │   │   ├── classes/          # Class CRUD + subject management
        │   │   ├── students/         # Add/bulk-import, assign subjects
        │   │   ├── content/          # Upload files, publish, delete
        │   │   └── analytics/        # Class stats, per-student drill-down
        │   └── student/
        │       ├── layout.tsx        # Sidebar + mobile bottom nav
        │       ├── dashboard/        # Subject cards, recent sessions
        │       ├── chat/             # AI tutor chat (EduBot)
        │       ├── notes/            # Study notes (Q&A / definitions / bullets)
        │       ├── quiz/             # Practice quiz runner
        │       └── progress/         # Stats, quiz history, weak spots
        ├── lib/
        │   ├── api.ts                # Axios instance + all API objects
        │   ├── auth.ts               # Zustand auth store (login/logout/init)
        │   ├── tokens.ts             # localStorage + cookie token helpers
        │   ├── classStore.ts         # Zustand persisted active-class store
        │   └── types.ts              # Shared TypeScript types
        ├── providers/
        │   └── AuthProvider.tsx      # Calls auth.initialize() on mount
        └── middleware.ts             # Next.js edge middleware (route guards)
```

---

## 4. Database Schema

### Tables and Relationships

```
schools
  id, name, code (unique), institution_type, domain,
  is_active, teacher_auto_approve, created_at

users
  id, email (unique), hashed_password, full_name,
  role (super_admin | teacher | student),
  is_active, is_verified, school_id → schools, created_at

classes
  id, name, school_id → schools,
  teacher_id → users, is_active, created_at

subjects
  id, name, class_id → classes,
  school_id → schools, is_active, created_at

student_subjects  [join table]
  student_id → users, subject_id → subjects, assigned_at

students
  id, user_id → users (unique), class_id → classes,
  roll_number, created_at

contents
  id, title, chapter_name, subject_id → subjects,
  class_id → classes, school_id → schools,
  file_type (pdf|docx|doc|jpg|jpeg|png|video_link),
  file_path, extracted_text,
  is_published, is_processed,
  uploaded_by → users, created_at

chat_sessions
  id, student_id → users, subject_id → subjects,
  class_id → classes, school_id → schools,
  messages (JSON array), current_topic,
  topics_covered (JSON array),
  is_active, created_at, updated_at

quiz_results
  id, student_id → users, subject_id → subjects,
  class_id → classes, school_id → schools,
  score, total, weak_topics (JSON array), created_at

quiz_cache
  id, content_id → contents (unique),
  subject_name, chapter_name, num_questions,
  questions (JSON), created_at

summary_cache
  id, content_id → contents (unique),
  subject_name, chapter_name,
  qa_pairs (JSON), key_definitions (JSON),
  short_notes (JSON), created_at
```

---

## 5. Authentication Flow

```
User submits email + password
        │
        ▼
POST /api/auth/login  (OAuth2PasswordRequestForm)
        │
        ├── authenticate_user() → verify bcrypt hash
        ├── check is_active == True
        ├── check is_verified == True  (teachers need admin approval)
        │
        ▼
create_access_token({sub: user_id, role: role})  →  JWT (7 days)
        │
        ▼
Frontend: saveToken(token, role)
  ├── localStorage["edu_token"]   ← fast client reads
  └── Cookie "edu_token" + "edu_role"  ← Next.js middleware reads server-side
        │
        ▼
GET /api/auth/me  →  full user object stored in Zustand (useAuthStore)
        │
        ▼
redirectByRole(role):
  "super_admin" | "teacher"  →  /teacher/dashboard
  "student"                  →  /student/dashboard
```

### Token Refresh / Logout

```
Any 401 response  →  Axios interceptor clears tokens → redirect /login

Logout button  →  clearTokens() removes localStorage + cookies
               →  Zustand state cleared → redirect /login
```

### Route Protection (middleware.ts)

```
Next.js Edge Middleware runs on every request:
  /login, /register  →  public (redirect to dashboard if already logged in)
  /teacher/*         →  requires cookie "edu_role" != "student"
  /student/*         →  requires cookie "edu_role" == "student"
  everything else    →  requires cookie "edu_token" to exist
```

---

## 6. Role System

| Role | Created By | Access |
|---|---|---|
| `super_admin` | School self-registration | All teacher views + school settings + teacher approval |
| `teacher` | Self-register with school code | Classes, students, content, analytics for own classes |
| `student` | Added by teacher/admin | Chat, notes, quiz, progress for enrolled subjects only |

---

## 7. School & Teacher Onboarding Flow

```
─── SCHOOL REGISTRATION ────────────────────────────────────────

POST /api/schools/register
  Body: { school_name, institution_type, admin_email, password }
  ├── Creates School record with unique code (e.g. "SCH-TES-9375")
  └── Creates User (role=super_admin, is_verified=true)
  Returns: { school_code }  ← admin shares this with teachers


─── TEACHER SELF-REGISTRATION ──────────────────────────────────

POST /api/auth/register
  Body: { full_name, email, school_code, password }
  ├── Looks up School by code
  ├── Creates User (role=teacher, is_verified=school.teacher_auto_approve)
  └── If auto_approve=false → teacher sees "pending approval" on login

POST /api/teachers/{id}/approve  (super_admin only)
  └── Sets user.is_verified = true → teacher can now log in
```

---

## 8. Class & Subject Management Flow

```
─── CREATE CLASS ────────────────────────────────────────────────

POST /api/classes/
  Body: { name }
  └── Creates Class_ linked to teacher + school

─── MANAGE SUBJECTS ─────────────────────────────────────────────

POST /api/classes/{class_id}/subjects
  Body: { name }
  └── Creates Subject linked to class + school

DELETE /api/classes/{class_id}/subjects/{subject_id}
  └── Soft-deletes subject (is_active = false)

GET /api/classes/{class_id}
  └── Returns class with subjects[] and student_count
```

---

## 9. Student Onboarding Flow

```
─── ADD SINGLE STUDENT ─────────────────────────────────────────

POST /api/students/add-single
  Body: { full_name, roll_no, class_id }
  ├── Creates User (role=student, is_verified=true)
  │     email = "{roll_no}@sch{code}.edu"   (auto-generated)
  │     password = "{FirstName}@{year}"     (auto-generated)
  ├── Creates Student profile (roll_number, class_id)
  └── Returns: { email, initial_password }  ← teacher distributes to student


─── BULK UPLOAD (Excel) ────────────────────────────────────────

POST /api/students/bulk-upload
  Body: multipart/form-data { file: .xlsx, class_id }
  ├── Parses Excel columns: full_name, roll_no
  ├── Creates User + Student for each row
  └── Returns: { created, skipped, errors[] }


─── ASSIGN SUBJECTS ────────────────────────────────────────────

POST /api/students/{student_id}/assign-subjects
  Body: { subject_ids: [id, id, ...] }
  └── Replaces student_subjects join rows for this student

POST /api/students/{class_id}/apply-subjects-all
  Body: { subject_ids: [id, id, ...] }
  └── Assigns same subjects to ALL students in the class


─── DOWNLOAD CREDENTIALS ───────────────────────────────────────

GET /api/students/credentials/{class_id}
  └── Returns CSV-ready list of { full_name, email, password }
      so teacher can print/distribute login cards
```

---

## 10. Content Upload & Processing Pipeline

This is the core pipeline that turns a raw file into searchable AI knowledge.

```
STEP 1 — UPLOAD
─────────────────
Teacher uploads file via drag-and-drop on /teacher/content

POST /api/content/upload
  Form fields: file, class_id, subject_id, chapter_name
  ├── Validate file extension (pdf | docx | doc | jpg | jpeg | png)
  ├── Save file to disk:
  │     uploads/pdfs/    ← .pdf files
  │     uploads/docs/    ← .docx / .doc files
  │     uploads/images/  ← .jpg / .jpeg / .png files
  ├── Create Content record (is_published=false, is_processed=false)
  └── Schedule background task: _process_content(content_id)
  Returns immediately with content record


STEP 2 — TEXT EXTRACTION  (background thread)
──────────────────────────────────────────────
_process_content(content_id):

  .pdf   → PyMuPDF (fitz)  →  full_text
  .docx  → python-docx     →  full_text
  .jpg / .png  → pytesseract (Tesseract OCR, eng+urd)  →  extracted_text
  video_link   → transcript_text already stored at upload time


STEP 3 — VECTOR INDEXING  (background, same thread)
────────────────────────────────────────────────────
ChromaStore.add_content():
  ├── Split text into 500-word chunks (50-word overlap)
  ├── Embed all chunks via OpenAI text-embedding-3-small (batch of 100)
  ├── Upsert to ChromaDB Cloud collection:
  │     collection name = "s{school_slug}_c{class_slug}_sub{subject_slug}"
  └── Each chunk stored with metadata: { content_id, chapter_name, chunk_index }


STEP 4 — CACHE WARMING  (background, same thread)
───────────────────────────────────────────────────
QuizGenerator.generate_quiz():
  ├── Check quiz_cache table (content_id unique index)
  ├── Cache miss → call GPT-4o-mini to generate 10 MCQ questions
  └── Store in quiz_cache as JSON

SummaryGenerator.generate_qa_summary():
  ├── Check summary_cache table
  ├── Cache miss → call GPT-4o-mini to generate:
  │     qa_pairs:        [{question, answer}]
  │     key_definitions: [{term, definition}]
  │     short_notes:     [string]
  └── Store in summary_cache as JSON


STEP 5 — MARK COMPLETE
────────────────────────
content.is_processed = True
content.extracted_text = <full extracted text>
DB commit


STEP 6 — TEACHER PUBLISHES
────────────────────────────
PATCH /api/content/{content_id}/publish
  └── Toggles is_published (only published+processed content is visible to students)
```

---

## 11. AI Tutor (EduBot) Chat Flow

```
─── SESSION START ───────────────────────────────────────────────

Student opens /student/chat
  ├── Frontend reads ?session=id&subject=id from URL
  ├── If session_id present → GET /api/chat/session/{id}  (restore history)
  └── If no session → POST /api/chat/session/new?subject_id=xxx
        ├── Deactivates prior active session for same subject
        └── Creates new ChatSession record


─── MESSAGE FLOW ────────────────────────────────────────────────

Student types message → POST /api/chat/message
  Body: { message, subject_id, session_id }
        │
        ▼
  TutorAgent.chat() is called:
        │
        ├── 1. Load ChatSession from DB (gets history, current_topic)
        │
        ├── 2. _fetch_subjects() — query DB for student's enrolled subjects
        │        with published+processed content
        │
        ├── 3. Build context block prepended to message:
        │        ╔══════════ SESSION CONTEXT ══════════╗
        │        │ Student Name, Session ID            │
        │        │ school_id, class_id, subject_id     │
        │        │ Current Topic, Topics Covered       │
        │        │ Available Subjects                  │
        │        ╚════════════════════════════════════╝
        │
        ├── 4. Build SDK input: prior history turns + new user message
        │
        ├── 5. Runner.run(agent, input=sdk_input)
        │        │
        │        │  Agent has 7 tools it can call:
        │        │  ┌─────────────────────────────────────────────────────┐
        │        │  │ search_syllabus_tool(query, school_id, class_id,    │
        │        │  │   subject_id)                                       │
        │        │  │   → ChromaDB vector search → top-5 text chunks     │
        │        │  │                                                     │
        │        │  │ check_topic_in_syllabus_tool(topic, ...)            │
        │        │  │   → True/False (vector search, ≥1 result = found)  │
        │        │  │                                                     │
        │        │  │ get_available_subjects_tool(student_id)             │
        │        │  │   → DB query: enrolled subjects with content        │
        │        │  │                                                     │
        │        │  │ get_session_memory_tool(session_id)                 │
        │        │  │   → DB read: messages, current_topic, topics_covered│
        │        │  │                                                     │
        │        │  │ save_session_memory_tool(session_id, topic)         │
        │        │  │   → DB write: update current_topic + topics_covered │
        │        │  │                                                     │
        │        │  │ get_quiz_tool(content_id, subject_name, chapter)    │
        │        │  │   → quiz_cache lookup → LLM fallback                │
        │        │  │                                                     │
        │        │  │ get_summary_tool(content_id, format)                │
        │        │  │   → summary_cache lookup → LLM fallback             │
        │        │  └─────────────────────────────────────────────────────┘
        │        │
        │        └── Returns final_output (reply text)
        │
        ├── 6. Append { role:user, content, timestamp } to history
        │       Append { role:assistant, content, timestamp } to history
        │       DB commit: session.messages, session.updated_at
        │
        └── Return reply to frontend

Frontend renders reply using lightweight Markdown renderer:
  **bold**, `code`, ## headings, - bullet lists
```

---

## 12. Study Notes Flow

```
Student opens /student/notes
  ├── GET /api/chat/subjects → list enrolled subjects with content
  └── Subject tabs rendered

Student clicks subject tab
  └── GET /api/content/student/{subject_id}
        ├── Checks student_subjects enrollment
        └── Returns published + processed content items

Student clicks format button on a chapter:

  [Q&A]         GET /api/content/student/summary/{content_id}?format=qa_pairs
                  └── summary_cache.qa_pairs → [{question, answer}]
                       Rendered as accordion (click to expand answer)

  [Short Notes] GET /api/content/student/summary/{content_id}?format=short_notes
                  └── summary_cache.short_notes → [string]
                       Rendered as bullet list

  [Definitions] GET /api/content/student/summary/{content_id}?format=key_definitions
                  └── summary_cache.key_definitions → [{term, definition}]
                       Rendered as two-column table

  [Practice Quiz] GET /api/content/student/quiz/{content_id}
                  └── quiz_cache.questions → [{question, options[], correct_answer, explanation}]
                       Rendered as inline quiz (one question at a time)
                       On finish → POST /api/content/student/quiz-result
```

---

## 13. Quiz Flow

```
Student opens /student/quiz  (standalone quiz page)
  └── Same flow as Practice Quiz in Notes, but with subject/chapter selector UI

─── QUIZ RUNNER ─────────────────────────────────────────────────
Present question 1 of 10
  Student picks option
    ├── Correct → green highlight + explanation shown
    └── Wrong   → red highlight on chosen, green on correct + explanation
  Student clicks "Next Question →"
Repeat until question 10
  Student clicks "Finish Quiz"
    │
    ▼
  Calculate: score, total, weak_topics (question text of wrong answers)
  POST /api/content/student/quiz-result
    Body: { content_id, score, total, weak_topics }
    ├── Looks up content → gets subject_id, class_id, school_id
    └── Creates QuizResult record
  Show score screen (retry / choose another chapter)
```

---

## 14. Analytics Flow

```
─── TEACHER DASHBOARD ───────────────────────────────────────────

GET /api/analytics/teacher/dashboard
  └── Returns:
        total_classes, total_students, total_content_uploaded
        classes[] (id, name)
        recent_activity[] (last 5 uploaded content items)


─── CLASS ANALYTICS ─────────────────────────────────────────────

GET /api/analytics/class/{class_id}
  └── Returns:
        total_students
        average_score_by_subject: { "Mathematics": 72.4, ... }
        students[]: { full_name, roll_number, quiz_count, average_score }
        top_weak_topics[]: { topic, frequency }


─── STUDENT ANALYTICS ───────────────────────────────────────────

GET /api/analytics/student/{student_id}
  ├── Accessible by: teacher (any student in school) or student (own data only)
  └── Returns:
        quiz_count, quiz_history[], weak_spots[], topics_covered[],
        total_chat_messages, total_sessions

  quiz_history item: { quiz_id, subject_id, score, total, percentage,
                       weak_topics[], date }

─── FRONTEND ────────────────────────────────────────────────────
Teacher:  /teacher/analytics → class dropdown → bar chart by subject
                             → student table → click → modal with quiz history

Student:  /student/progress  → 4 stat cards + quiz history bars
                             → Focus Areas (weak topics) + Topics Covered tags
```

---

## 15. API Reference

### Auth  `/api/auth`
| Method | Path | Role | Description |
|---|---|---|---|
| POST | `/login` | Public | Login, returns JWT |
| POST | `/register` | Public | Teacher self-register with school code |
| GET | `/me` | Any | Get own user profile |

### Schools  `/api/schools`
| Method | Path | Role | Description |
|---|---|---|---|
| POST | `/register` | Public | Register new school + super_admin |
| GET | `/my` | Teacher/Admin | Get own school details |
| PUT | `/my` | Admin | Update school settings |

### Classes  `/api/classes`
| Method | Path | Role | Description |
|---|---|---|---|
| GET | `/` | Teacher/Admin | List classes |
| POST | `/` | Teacher/Admin | Create class |
| GET | `/{id}` | Teacher/Admin | Get class with subjects |
| PUT | `/{id}` | Teacher/Admin | Rename class |
| DELETE | `/{id}` | Teacher/Admin | Soft-delete class |
| POST | `/{id}/subjects` | Teacher/Admin | Add subject to class |
| DELETE | `/{id}/subjects/{sid}` | Teacher/Admin | Remove subject |

### Students  `/api/students`
| Method | Path | Role | Description |
|---|---|---|---|
| POST | `/add-single` | Teacher/Admin | Create one student |
| POST | `/bulk-upload` | Teacher/Admin | Import from Excel |
| GET | `/{class_id}/students` | Teacher/Admin | List students in class |
| GET | `/credentials/{class_id}` | Teacher/Admin | Download login credentials |
| POST | `/{student_id}/assign-subjects` | Teacher/Admin | Assign subjects to student |
| POST | `/{class_id}/apply-subjects-all` | Teacher/Admin | Assign subjects to all |

### Teachers  `/api/teachers`
| Method | Path | Role | Description |
|---|---|---|---|
| GET | `/` | Admin | List all teachers |
| GET | `/pending` | Admin | List unapproved teachers |
| POST | `/{id}/approve` | Admin | Approve teacher |
| POST | `/{id}/reject` | Admin | Reject teacher |

### Content  `/api/content`
| Method | Path | Role | Description |
|---|---|---|---|
| POST | `/upload` | Teacher/Admin | Upload file, start processing |
| POST | `/video-link` | Teacher/Admin | Add YouTube link |
| GET | `/{class_id}/{subject_id}` | Teacher/Admin | List content |
| PATCH | `/{id}/publish` | Teacher/Admin | Toggle publish |
| DELETE | `/{id}` | Teacher/Admin | Delete content + vectors |
| GET | `/student/{subject_id}` | Student | List available content |
| GET | `/student/summary/{id}?format=` | Student | Get study notes |
| GET | `/student/quiz/{id}` | Student | Get quiz questions |
| POST | `/student/quiz-result` | Student | Submit quiz score |

### Chat  `/api/chat`
| Method | Path | Role | Description |
|---|---|---|---|
| GET | `/subjects` | Student | Available subjects |
| POST | `/session/new` | Student | Create new chat session |
| POST | `/message` | Student | Send message to EduBot |
| GET | `/session/{id}` | Student | Get session with history |
| GET | `/sessions` | Student | List recent sessions |

### Analytics  `/api/analytics`
| Method | Path | Role | Description |
|---|---|---|---|
| GET | `/teacher/dashboard` | Teacher/Admin | Overview stats |
| GET | `/class/{id}` | Teacher/Admin | Class-level analytics |
| GET | `/student/{id}` | Teacher/Admin/Student | Student progress |

---

## 16. External Services

### Neon (PostgreSQL)
- All relational data: users, schools, classes, subjects, students, content metadata, sessions, quiz results, caches.
- Connection: `DATABASE_URL` in `.env` with `?sslmode=require&channel_binding=require`

### ChromaDB Cloud
- Stores text embedding vectors for all uploaded content.
- One **collection per subject** per class per school.
- Collection naming: `s{school_slug}_c{class_slug}_sub{subject_slug}` (12-char slugs, UUIDs with `_` instead of `-`)
- Used at query time by `search_syllabus_tool` inside EduBot.
- Credentials: `CHROMA_HOST`, `CHROMA_API_KEY`, `CHROMA_TENANT`, `CHROMA_DATABASE`

### OpenAI API
- **`gpt-4o-mini`** — EduBot agent (all chat responses, quiz generation, summary generation)
- **`text-embedding-3-small`** — vectorizing content chunks and search queries
- Credential: `OPENAI_API_KEY`

### Tesseract OCR (local)
- Installed at `C:\Program Files\Tesseract-OCR\tesseract.exe`
- Supports English (`eng`) and Urdu (`urd`) language packs
- Used for image file processing only

---

## 17. Frontend Routes & Pages

```
/                     → redirects to /login (middleware)

/login                → email + password form
                        on success → /teacher/dashboard or /student/dashboard

/register             → tab 1: School Registration (school_name, admin_email, password)
                        tab 2: Teacher Join (full_name, email, school_code, password)

/teacher/dashboard    → metric cards, class list, recent uploads
/teacher/classes      → class grid, create/edit modal, subject management
/teacher/students     → student table, single add form, Excel bulk import,
                        subject assignment side panel, credential download
/teacher/content      → subject tabs (left), file dropzone + chapter name (left),
                        content list with publish toggle + delete (right)
/teacher/analytics    → class selector, score-by-subject bars,
                        student table, per-student detail modal

/student/dashboard    → subject cards, recent chat sessions
/student/chat         → EduBot full-page chat
                        ?session=id&subject=id in URL
/student/notes        → subject tabs → chapter list → Q&A / Notes / Definitions / Quiz
/student/quiz         → subject tabs → chapter list → full quiz runner
/student/progress     → 4 stat cards, quiz history bars, focus areas, topics covered
```

---

## 18. Environment Variables

### Backend  `backend/.env`

```env
# Database
DATABASE_URL=postgresql://user:pass@host/db?sslmode=require&channel_binding=require

# OpenAI
OPENAI_API_KEY=sk-...

# JWT
JWT_SECRET_KEY=<random 64-char hex string>
JWT_ALGORITHM=HS256
JWT_EXPIRE_MINUTES=10080        # 7 days

# Email (optional, for future notifications)
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your@gmail.com
SMTP_PASSWORD=your-app-password
SMTP_FROM_EMAIL=your@gmail.com

# ChromaDB Cloud
CHROMA_HOST=api.trychroma.com
CHROMA_API_KEY=ck-...
CHROMA_TENANT=<uuid>
CHROMA_DATABASE=first

# Limits
MAX_FILE_SIZE_MB=50
FRONTEND_URL=http://localhost:3000
```

### Frontend  `frontend/.env.local`

```env
NEXT_PUBLIC_API_URL=http://localhost:8000/api
```

---

## 19. How to Run

### Backend

```bash
cd edu-lms-ssystem/backend

# Install dependencies
pip install -r requirements.txt

# Start server (development)
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000

# API docs available at:
# http://localhost:8000/docs
```

On first startup, `init_db()` runs automatically and creates all database tables on Neon.

### Frontend

```bash
cd edu-lms-ssystem/frontend

# Install dependencies
npm install

# Start dev server
npm run dev
# → http://localhost:3000

# Production build
npm run build
npm start
```

### First-Time Setup Sequence

```
1. Start backend → tables auto-created on Neon

2. Open http://localhost:3000/register
   Tab "Register School" → fill form → note the school_code

3. Log in as super_admin (admin email you registered with)

4. Go to Classes → Create a class (e.g. "Grade 10")
   Click pencil icon → add subjects (e.g. "Mathematics", "Physics")

5. Go to Students → add students (single or bulk Excel upload)
   Click "Subjects" on a student → assign subjects
   Download credentials → distribute to students

6. Go to Content → select subject → upload PDF/DOCX/image
   Wait ~30–60s for processing (background task extracts + vectorises)
   Click eye icon to Publish the content

7. Student logs in with their auto-generated email + password
   → /student/chat → ask EduBot about the uploaded material
   → /student/notes → view Q&A, definitions, notes
   → /student/quiz → take practice quiz
   → /student/progress → view scores
```
