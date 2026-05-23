import axios from "axios"
import { getToken, clearTokens } from "./tokens"

const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL ?? "https://hamzabhatti-edu-lms.hf.space/api",
  headers: { "Content-Type": "application/json" },
})

// ── Interceptors ───────────────────────────────────────────────────────────────

api.interceptors.request.use((config) => {
  const token = getToken()
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401 && typeof window !== "undefined") {
      clearTokens()
      window.location.href = "/login"
    }
    return Promise.reject(err)
  }
)

export default api

// ── Generic typed wrappers ────────────────────────────────────────────────────

export const get   = <T = unknown>(url: string, params?: object) => api.get<T>(url, { params })
export const post  = <T = unknown>(url: string, data?: unknown)  => api.post<T>(url, data)
export const put   = <T = unknown>(url: string, data?: unknown)  => api.put<T>(url, data)
export const patch = <T = unknown>(url: string, data?: unknown)  => api.patch<T>(url, data)
export const del   = <T = unknown>(url: string)                   => api.delete<T>(url)

// ── authAPI ───────────────────────────────────────────────────────────────────

export const authAPI = {
  login: (email: string, password: string) =>
    api.post("/auth/login", new URLSearchParams({ username: email, password }), {
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
    }),

  register: (data: {
    full_name:   string
    email:       string
    school_code: string
    password:    string
  }) => api.post("/auth/register", data),

  registerSchool: (data: {
    school_name:      string
    institution_type: string
    admin_email:      string
    password:         string
  }) => api.post("/schools/register", data),

  me: () => api.get("/auth/me"),
}

// ── teacherAPI ────────────────────────────────────────────────────────────────

export const teacherAPI = {
  getAll:     ()                                => api.get("/teachers/"),
  getPending: ()                                => api.get("/teachers/pending"),
  approve:    (id: string)                      => api.post(`/teachers/${id}/approve`),
  reject:     (id: string, reason: string)      => api.post(`/teachers/${id}/reject`, { reason }),
  add:        (data: { full_name: string; email: string; password: string }) =>
                api.post("/teachers/", data),
  remove:     (id: string)                      => api.delete(`/teachers/${id}`),
}

// ── adminAPI ──────────────────────────────────────────────────────────────────

export const adminAPI = {
  getOverview: () => api.get("/analytics/admin/overview"),
}

// ── classAPI ──────────────────────────────────────────────────────────────────

export const classAPI = {
  getAll:          ()                                   => api.get("/classes/"),
  get:             (id: string)                         => api.get(`/classes/${id}`),
  create:          (name: string)                       => api.post("/classes/", { name }),
  update:          (id: string, name: string)           => api.put(`/classes/${id}`, { name }),
  delete:          (id: string)                         => api.delete(`/classes/${id}`),
  addSubject:      (classId: string, name: string)      => api.post(`/classes/${classId}/subjects`, { name }),
  removeSubject:   (classId: string, subjectId: string) => api.delete(`/classes/${classId}/subjects/${subjectId}`),
  assignTeacher:   (classId: string, teacherId: string) => api.post(`/classes/${classId}/teachers/${teacherId}`),
  unassignTeacher: (classId: string, teacherId: string) => api.delete(`/classes/${classId}/teachers/${teacherId}`),
}

// ── studentAPI ────────────────────────────────────────────────────────────────

export const studentAPI = {
  addSingle: (data: { full_name: string; roll_no: string; class_id: string }) =>
    api.post("/students/add-single", data),

  bulkUpload: (file: File, classId: string) => {
    const form = new FormData()
    form.append("file", file)
    form.append("class_id", classId)
    return api.post("/students/bulk-upload", form, {
      headers: { "Content-Type": "multipart/form-data" },
    })
  },

  getByClass:     (classId: string)  => api.get(`/students/${classId}/students`),
  getCredentials: (classId: string)  => api.get(`/students/credentials/${classId}`),

  assignSubjects: (studentId: string, subjectIds: string[]) =>
    api.post(`/students/${studentId}/assign-subjects`, { subject_ids: subjectIds }),

  applyAll: (classId: string, subjectIds: string[]) =>
    api.post(`/students/${classId}/apply-subjects-all`, { subject_ids: subjectIds }),
}

// ── contentAPI ────────────────────────────────────────────────────────────────

export const contentAPI = {
  upload: (
    file: File,
    meta: { class_id: string; subject_id: string; title: string; chapter_name?: string }
  ) => {
    const form = new FormData()
    form.append("file", file)
    Object.entries(meta).forEach(([k, v]) => { if (v) form.append(k, v) })
    return api.post("/content/upload", form, {
      headers: { "Content-Type": "multipart/form-data" },
    })
  },

  addVideoLink: (data: {
    class_id:        string
    subject_id:      string
    chapter_name:    string
    youtube_url:     string
    transcript_text?: string
  }) => api.post("/content/video-link", data),

  getBySubject:  (classId: string, subjectId: string) => api.get(`/content/${classId}/${subjectId}`),
  togglePublish: (contentId: string) => api.patch(`/content/${contentId}/publish`),
  delete:        (contentId: string) => api.delete(`/content/${contentId}`),

  // Student endpoints
  getStudentContent: (subjectId: string) =>
    api.get(`/content/student/${subjectId}`),
  getSummary: (contentId: string, format: "qa_pairs" | "key_definitions" | "short_notes") =>
    api.get(`/content/student/summary/${contentId}`, { params: { format } }),
  getQuiz: (contentId: string, difficulty?: string) =>
    api.get(`/content/student/quiz/${contentId}`, { params: difficulty ? { difficulty } : undefined }),
  submitQuizResult: (data: { content_id: string; score: number; total: number; weak_topics: string[]; difficulty?: string }) =>
    api.post("/content/student/quiz-result", data),

  getQuizHistory: () => api.get("/content/student/quiz-history"),

  getStatus: (contentId: string) => api.get(`/content/status/${contentId}`),

  publishBook: (data: { title: string; subject_id: string; publish: boolean }) =>
    api.patch("/content/publish-book", data),

  getChapterAnalytics: (classId: string, subjectId: string) =>
    api.get(`/content/${classId}/${subjectId}/analytics`),
}

// ── chatAPI ───────────────────────────────────────────────────────────────────

export const chatAPI = {
  getSubjects: () => api.get("/chat/subjects"),
  getSessions: () => api.get("/chat/sessions"),
  getSession:  (id: string)       => api.get(`/chat/session/${id}`),
  newSession:  (subjectId?: string) =>
    api.post("/chat/session/new", null, { params: { subject_id: subjectId } }),
  sendMessage: (data: { message: string; subject_id?: string; session_id?: string }) =>
    api.post("/chat/message", data),
  getStreak: () => api.get("/chat/streak"),
}

// ── analyticsAPI ──────────────────────────────────────────────────────────────

export const analyticsAPI = {
  getDashboard: ()                    => api.get("/analytics/teacher/dashboard"),
  getClass:     (classId: string)     => api.get(`/analytics/class/${classId}`),
  getStudent:   (studentId: string)   => api.get(`/analytics/student/${studentId}`),
  getAdminOverview: ()                => api.get("/analytics/admin/overview"),
}
