// ── Auth ──────────────────────────────────────────────────────────────────────

export type Role = "super_admin" | "teacher" | "student"

export interface AuthTokens {
  access_token: string
  token_type: string
  role: Role
}

export interface User {
  id: string
  email: string
  full_name: string
  role: Role
  is_active: boolean
  is_verified: boolean
  school_id: string | null
}

// ── School ────────────────────────────────────────────────────────────────────

export interface School {
  id: string
  name: string
  code: string
  institution_type: string
  domain: string | null
  is_active: boolean
  teacher_auto_approve: boolean
  created_at: string
}

// ── Class ─────────────────────────────────────────────────────────────────────

export interface Class {
  id: string
  name: string
  school_id: string
  teacher_id: string | null
  is_active: boolean
  created_at: string
}

// ── Subject ───────────────────────────────────────────────────────────────────

export interface Subject {
  id: string
  name: string
  class_id: string
  school_id: string
  is_active: boolean
}

// ── Content ───────────────────────────────────────────────────────────────────

export type FileType = "pdf" | "docx" | "image" | "video_link"

export interface Content {
  id: string
  title: string
  chapter_name: string
  subject_id: string
  class_id: string
  file_type: FileType
  file_path: string
  is_published: boolean
  is_processed: boolean
  uploaded_by: string
  created_at: string
}

// ── Student ───────────────────────────────────────────────────────────────────

export interface Student {
  id: string
  user_id: string
  class_id: string
  roll_number: string
  full_name: string
  email: string
}

// ── Chat ──────────────────────────────────────────────────────────────────────

export interface ChatMessage {
  role: "user" | "assistant"
  content: string
  timestamp: string
}

export interface ChatSession {
  id: string
  subject_id: string | null
  messages: ChatMessage[]
  current_topic: string | null
  topics_covered: string[]
}

// ── Quiz ──────────────────────────────────────────────────────────────────────

export interface QuizOption {
  label: string
  text: string
}

export interface QuizQuestion {
  question: string
  options: QuizOption[]
  answer: string
}

export interface QuizResult {
  id: string
  score: number
  total: number
  weak_topics: string[]
  created_at: string
}

// ── API helpers ───────────────────────────────────────────────────────────────

export interface PaginatedResponse<T> {
  items: T[]
  total: number
  page: number
  size: number
  pages: number
}

export interface ApiError {
  detail: string
}
