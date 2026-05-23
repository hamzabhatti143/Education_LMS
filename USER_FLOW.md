# EduPlatform — User Flow Guide

This document describes the complete journey of every user type:
- **School Admin** (registers the school, manages teachers)
- **Teacher** (manages classes, students, content, and views analytics)
- **Student** (learns using AI tutor, notes, and quizzes)

---

## Table of Contents

1. [Landing — First Visit](#1-landing--first-visit)
2. [School Admin Journey](#2-school-admin-journey)
3. [Teacher Journey](#3-teacher-journey)
4. [Student Journey](#4-student-journey)
5. [User Flow Diagram (All Roles)](#5-user-flow-diagram-all-roles)

---

## 1. Landing — First Visit

```
User visits:  http://localhost:3000
                        │
                        ▼
              Middleware checks cookie
                        │
              ┌─────────┴──────────┐
          No token               Has token
              │                      │
              ▼                      ▼
         /login page        Redirect to dashboard
                              (by role)
```

The root `/` always redirects to `/login`. If the user is already logged in
(valid cookie present), they are sent directly to their dashboard.

---

## 2. School Admin Journey

### Step 1 — Register the School

The admin is a person who represents an educational institution (school, college, academy).
They visit `/register` and use the **"Register School"** tab.

```
/register  →  Tab: "Register School"
┌─────────────────────────────────────────────┐
│  School Name        [  e.g. City High School ]│
│  Institution Type   [  School ▼             ]│
│  Admin Email        [  admin@school.edu     ]│
│  Password           [  ••••••••             ]│
│                     [   Register School    ] │
└─────────────────────────────────────────────┘
```

**What happens:**
- A unique school code is generated (e.g. `SCH-CIT-4821`)
- The admin account is created as `super_admin`
- The admin is automatically logged in and redirected to `/teacher/dashboard`
- **The school code must be shared with teachers** so they can join

---

### Step 2 — Admin Dashboard (first look)

```
/teacher/dashboard
┌────────────────────────────────────────────────────┐
│  Classes: 0    Students: 0    Content Uploaded: 0  │
│                                                    │
│  Recent Activity:  (nothing yet)                   │
└────────────────────────────────────────────────────┘
```

Everything starts at zero. The admin's next task is to set up classes.

---

### Step 3 — Create Classes & Subjects

```
/teacher/classes
                ┌──────────────────┐
 Admin clicks   │  + New Class     │
                └────────┬─────────┘
                         │
                         ▼
               Modal: Enter class name
               e.g. "Grade 10-A"  →  [Create]
                         │
                         ▼
               Class card appears in the grid
                         │
                         ▼
               Admin clicks ✏️ (pencil icon) on the card
                         │
                         ▼
               Modal: Edit + Manage Subjects
               ┌────────────────────────────┐
               │  Class Name: [Grade 10-A]  │
               │  Subjects:   (none yet)    │
               │  Add: [Mathematics     ]+  │
               │  Add: [Physics         ]+  │
               │  Add: [English         ]+  │
               └────────────────────────────┘
```

Each `+` click adds a subject chip. Subjects can be removed with the `×` button.

---

### Step 4 — Add Students

```
/teacher/students
                              Class selector: [Grade 10-A ▼]
                                       │
               ┌───────────────────────┴──────────────────────┐
               │                                              │
          Single Add                                  Bulk Excel Upload
               │                                              │
               ▼                                              ▼
  [Full Name]  [Roll Number]  [Add Student]     [Upload .xlsx file]
                                                (columns: full_name, roll_no)
               │                                              │
               └───────────────────┬──────────────────────────┘
                                   │
                                   ▼
                     Student appears in the table
                        email + password auto-generated:
                        email:    {roll}@sch{code}.edu
                        password: {FirstName}@{year}
                                   │
                                   ▼
                     Admin assigns subjects to student:
                       Click "Subjects" button → side panel
                       Toggle subjects ON/OFF → [Save]
                                   │
                                   ▼
                     Admin downloads credentials:
                       [↓ Download Credentials]  →  CSV file
                       Distributes login cards to students
```

---

### Step 5 — Approve Teachers (if auto-approve is off)

When a teacher self-registers, they may need approval first.

```
/teacher/dashboard  →  Pending Approvals badge (if any)

Teacher appears in pending list:
  [Approve ✓]  [Reject ✗]

Approve  →  teacher's is_verified = true → they can now log in
```

---

### Admin — Ongoing Responsibilities

| Task | Where |
|---|---|
| Create / rename / delete classes | `/teacher/classes` |
| Add subjects to classes | `/teacher/classes` → edit modal |
| Add students (single or bulk) | `/teacher/students` |
| Assign subjects to students | `/teacher/students` → Subjects panel |
| Approve / reject joining teachers | `/teacher/dashboard` |
| Upload and publish content | `/teacher/content` |
| View class and student analytics | `/teacher/analytics` |

---

## 3. Teacher Journey

### Step 1 — Join the School

The teacher receives the **school code** from the admin and self-registers.

```
/register  →  Tab: "Join as Teacher"
┌─────────────────────────────────────────────┐
│  Full Name          [  Ali Hassan          ]│
│  Email              [  ali@school.edu      ]│
│  School Code        [  SCH-CIT-4821        ]│
│  Password           [  ••••••••            ]│
│                     [   Join School       ] │
└─────────────────────────────────────────────┘
```

**Two possible outcomes:**

```
auto_approve = true                auto_approve = false
       │                                  │
       ▼                                  ▼
 Logged in immediately           "Account pending approval"
 → /teacher/dashboard             screen shown on login
                                         │
                                         ▼
                                  Admin approves
                                         │
                                         ▼
                                  Teacher can log in
```

---

### Step 2 — Set Up a Class (if not done by admin)

Teachers can create and manage their own classes the same way admins do.

```
/teacher/classes  →  + New Class  →  Add subjects via edit modal
```

---

### Step 3 — Upload Content

This is the core teacher task. Content is what powers the AI tutor.

```
/teacher/content
                              Left panel              Right panel
┌─────────────────────────────────────────────────────────────────┐
│  Subject tabs:                │  Content for "Mathematics"      │
│  [Mathematics] [Physics] ...  │                                 │
│                               │  ┌──────────────────────────┐  │
│  Chapter Name:                │  │ Algebra Basics  [PDF]    │  │
│  [Chapter 1 – Algebra   ]    │  │ ● Processed  👁 Publish   │  │
│                               │  └──────────────────────────┘  │
│  ┌──────────────────────────┐ │  ┌──────────────────────────┐  │
│  │  Drag & drop file here   │ │  │ Geometry Notes [DOCX]    │  │
│  │  or click to browse      │ │  │ ⏳ Processing...          │  │
│  │  (PDF, DOCX, JPG, PNG)   │ │  └──────────────────────────┘  │
│  └──────────────────────────┘ │                                 │
│  [Upload]                     │                                 │
└─────────────────────────────────────────────────────────────────┘
```

**Upload process:**

```
Teacher selects file + chapter name → [Upload]
         │
         ▼
File saved to server
Content record created (status: Processing…)
         │
         ▼   (background — happens automatically, ~30–60 seconds)
Text extracted  →  Vectors stored in ChromaDB  →  Quiz generated  →  Notes generated
         │
         ▼
Status changes to: ● Processed
         │
         ▼
Teacher clicks 👁 (eye icon)  →  Content PUBLISHED
         │
         ▼
Content is now visible to enrolled students
```

**Important:** Students cannot see content until the teacher publishes it.

---

### Step 4 — View Analytics

```
/teacher/analytics

  Class selector:  [Grade 10-A ▼]
          │
          ▼
  ┌───────────────────────────────────────────────────────┐
  │  Average Score by Subject                             │
  │  Mathematics ████████████████░░░░░  72%               │
  │  Physics     ████████░░░░░░░░░░░░░  45%               │
  │  English     ██████████████████░░░  84%               │
  ├───────────────────────────────────────────────────────┤
  │  Students                                             │
  │  Name           Quizzes  Avg Score  [Details]         │
  │  Ahmed Khan       5        68%      [ View ▸ ]        │
  │  Sara Ali         3        91%      [ View ▸ ]        │
  └───────────────────────────────────────────────────────┘
          │
          ▼  Click [View ▸]
  Student detail modal:
    Quiz history list  •  Weak topics  •  Topics covered
```

---

### Teacher — Ongoing Responsibilities

| Task | Where |
|---|---|
| Upload content for subjects | `/teacher/content` |
| Publish / unpublish content | `/teacher/content` |
| Add students | `/teacher/students` |
| Assign subjects to students | `/teacher/students` |
| Monitor quiz performance | `/teacher/analytics` |
| Identify weak topics per student | `/teacher/analytics` |

---

## 4. Student Journey

### Step 1 — Receive Login Credentials

The student does NOT self-register. The teacher provides:
- **Email**: auto-generated (e.g. `roll001@schcit4821.edu`)
- **Password**: auto-generated (e.g. `Ahmed@2025`)

---

### Step 2 — First Login

```
/login
┌────────────────────────────────┐
│  Email     [roll001@sch...edu ]│
│  Password  [••••••••••        ]│
│            [     Log In      ]│
└────────────────────────────────┘
         │
         ▼
Redirect to /student/dashboard
```

---

### Step 3 — Student Dashboard (first look)

```
/student/dashboard
┌────────────────────────────────────────────────────────┐
│  My Subjects                                           │
│  ┌──────────────┐  ┌──────────────┐  ┌─────────────┐  │
│  │ Mathematics  │  │   Physics    │  │   English   │  │
│  │ 3 chapters   │  │  2 chapters  │  │ 4 chapters  │  │
│  │[Start Chat ▸]│  │[Start Chat ▸]│  │[Start Chat▸]│  │
│  └──────────────┘  └──────────────┘  └─────────────┘  │
│                                                        │
│  Recent Chat Sessions                                  │
│  Mathematics • 2 hours ago  [Continue ▸]               │
└────────────────────────────────────────────────────────┘
```

The dashboard shows only subjects the student is enrolled in AND that have published content.

---

### Step 4 — Chat with EduBot (AI Tutor)

```
/student/chat?subject=<subject_id>

┌────────────────────────────────────────────────────────┐
│ EduBot — Mathematics                              [New]│
├────────────────────────────────────────────────────────┤
│                                                        │
│  EduBot:  Hi Ahmed! I'm here to help you with          │
│           Mathematics. What would you like to          │
│           learn today?                                 │
│                                                        │
│  Ahmed:   Explain quadratic equations                  │
│                                                        │
│  EduBot:  A quadratic equation is a polynomial of     │
│           degree 2, in the form:                       │
│           **ax² + bx + c = 0**                        │
│           Based on your syllabus (Chapter 3)...        │
│                    ·                                   │
│                    ·  (answers strictly from           │
│                    ·   uploaded content only)          │
│                                                        │
├────────────────────────────────────────────────────────┤
│  [Type a message…                           ] [Send ▸] │
└────────────────────────────────────────────────────────┘
```

**EduBot rules:**
- Only answers from teacher-uploaded content
- If a topic is not in the syllabus, it says so
- Remembers the conversation history within the session
- Supports Markdown (bold, code, headings, bullet lists)

---

### Step 5 — Study Notes

```
/student/notes

  Subject tabs: [Mathematics] [Physics] [English]
                      │
                      ▼
  Chapter list for Mathematics:
  ┌─────────────────────────────────────────────────────────┐
  │  Chapter 1 – Algebra Basics                            │
  │  [Q&A]  [Short Notes]  [Definitions]  [Practice Quiz] │
  ├─────────────────────────────────────────────────────────┤
  │  Chapter 2 – Quadratic Equations                       │
  │  [Q&A]  [Short Notes]  [Definitions]  [Practice Quiz] │
  └─────────────────────────────────────────────────────────┘
```

**Format options per chapter:**

```
[Q&A] — accordion pairs
  Q: What is a variable?
  A: ▼ (click to expand)
     A variable is a symbol that represents an unknown value.

[Short Notes] — bullet list
  • A polynomial has terms with non-negative integer exponents
  • Degree = highest exponent of the variable
  • ...

[Definitions] — two-column table
  Term           │ Definition
  Polynomial     │ An expression of variables and coefficients
  Coefficient    │ A number placed before a variable
  ...

[Practice Quiz] — inline quiz (stays on the notes page)
  — Leads directly into the Quiz Runner (see below)
```

---

### Step 6 — Take a Quiz

```
/student/quiz

  Subject tabs: [Mathematics] [Physics] [English]
                      │
                      ▼
  Chapter list:
  ┌──────────────────────────────────────┐
  │  Chapter 1 – Algebra Basics  [Start]│
  │  Chapter 2 – Quadratic ...   [Start]│
  └──────────────────────────────────────┘
                      │
           Student clicks [Start]
                      │
                      ▼
  ┌─────────────────────────────────────────────────────────┐
  │  Question 3 of 10              ● ● ◌ ◌ ◌ ◌ ◌ ◌ ◌ ◌    │
  │                                                         │
  │  What is the degree of: 3x² + 2x + 1?                  │
  │                                                         │
  │  ○ A) 1                                                 │
  │  ○ B) 2   ◄── student clicks this                       │
  │  ○ C) 3                                                 │
  │  ○ D) 0                                                 │
  │                                                         │
  │  After selection:                                       │
  │  ✅ B) 2  ← highlighted green (correct)                 │
  │  💡 The degree is the highest exponent, which is 2.    │
  │                                                         │
  │                              [ Next Question → ]        │
  └─────────────────────────────────────────────────────────┘
                      │
          After question 10 → [Finish Quiz]
                      │
                      ▼
  ┌─────────────────────────────────────────────────────────┐
  │  Quiz Complete!                                         │
  │                                                         │
  │       🎯  7 / 10   (70%)                                │
  │                                                         │
  │  Weak Areas:                                            │
  │  • Polynomial operations                                │
  │  • Factorisation                                        │
  │                                                         │
  │  [Try Again]   [Back to Chapters]                       │
  └─────────────────────────────────────────────────────────┘
                      │
           Score saved to the database
           Weak topics tracked for analytics
```

---

### Step 7 — View Progress

```
/student/progress

  ┌──────────────────────────────────────────────────────┐
  │  5          72%         12           3               │
  │  Quizzes    Average     Chat msgs    Sessions        │
  │  Taken      Score       Sent         Total           │
  ├──────────────────────────────────────────────────────┤
  │  Quiz History                                        │
  │  Algebra Basics     ████████░░  7/10  (70%)  May 8  │
  │  Quadratic Eq.      ██████████  9/10  (90%)  May 7  │
  │  ...                                                 │
  ├──────────────────────────────────────────────────────┤
  │  Focus Areas (from wrong answers)                    │
  │  [Polynomial ops]  [Factorisation]  [Inequalities]  │
  ├──────────────────────────────────────────────────────┤
  │  Topics Covered (via chat)                           │
  │  [Quadratic Formula]  [FOIL Method]  [Variables]    │
  └──────────────────────────────────────────────────────┘
```

---

### Student — Typical Daily Flow

```
Student opens the app
         │
         ▼
/student/dashboard  →  see subject cards
         │
         ├──▶  Chat with EduBot about something unclear  →  /student/chat
         │
         ├──▶  Review notes before exam  →  /student/notes  →  pick format
         │
         ├──▶  Practice quiz to test knowledge  →  /student/quiz
         │
         └──▶  Check scores and weak areas  →  /student/progress
```

---

## 5. User Flow Diagram (All Roles)

```
════════════════════════════════════════════════════════════════════
                        http://localhost:3000
════════════════════════════════════════════════════════════════════
                                │
                       Not logged in
                                │
                                ▼
                           /login  ──────────────┐
                                │               │
                        New user?          Already registered?
                                │               │
                                ▼               │
                         /register              │
                                │               │
               ┌────────────────┴────────────┐  │
               │                             │  │
     "Register School"              "Join as Teacher"
      (new institution)              (existing school)
               │                             │
               ▼                             ▼
        Creates school +           Sends join request
        admin account              with school code
               │                             │
               │                    auto_approve?
               │                    yes │    no │
               │                        │       ▼
               │                        │  Pending screen
               │                        │  (admin approves)
               │                        │       │
               └────────────────────────┴───────┘
                                │
                          POST /api/auth/login
                                │
               ┌────────────────┴──────────────────┐
               │                                   │
           role=teacher                        role=student
           role=super_admin                        │
               │                                   │
               ▼                                   ▼
      /teacher/dashboard                  /student/dashboard
               │                                   │
    ┌──────────┼──────────────┐       ┌────────────┼──────────────┐
    │          │              │       │            │              │
    ▼          ▼              ▼       ▼            ▼              ▼
/classes  /students     /content  /chat        /notes         /quiz
    │          │              │       │            │              │
 Create    Add/bulk       Upload    EduBot      Q&A /         10-MCQ
 classes   import         files    (AI tutor)  Definitions   runner
    │      students         │                  Short Notes      │
    │          │        Publish                                  │
 Add       Assign         content                          Submit score
subjects  subjects                                              │
                                                               ▼
                                                         /progress
                                                     (stats + weak areas)
════════════════════════════════════════════════════════════════════
```

---

## Quick Reference: Who Does What

| Action | Admin | Teacher | Student |
|---|:---:|:---:|:---:|
| Register school | ✅ | — | — |
| Join with school code | — | ✅ | — |
| Approve teachers | ✅ | — | — |
| Create classes | ✅ | ✅ | — |
| Add subjects to class | ✅ | ✅ | — |
| Add students | ✅ | ✅ | — |
| Assign subjects to students | ✅ | ✅ | — |
| Download student credentials | ✅ | ✅ | — |
| Upload content | ✅ | ✅ | — |
| Publish content | ✅ | ✅ | — |
| Chat with EduBot | — | — | ✅ |
| View study notes | — | — | ✅ |
| Take a quiz | — | — | ✅ |
| View own progress | — | — | ✅ |
| View class analytics | ✅ | ✅ | — |
| View student detail | ✅ | ✅ | own only |
