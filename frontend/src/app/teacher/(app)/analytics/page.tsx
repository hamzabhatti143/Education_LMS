"use client"

import { useCallback, useEffect, useState } from "react"
import {
  TrendingDown, Users, BarChart2, BookOpen, ChevronDown,
  ArrowLeft, MessageCircle, Flame, Brain, Calendar,
  CheckCircle2, AlertCircle, BookMarked,
} from "lucide-react"
import { analyticsAPI, classAPI, contentAPI } from "@/lib/api"
import { useClassStore } from "@/lib/classStore"

// ── Types ─────────────────────────────────────────────────────────────────────

interface StudentStat {
  student_id:    string
  user_id:       string
  full_name:     string
  roll_number:   string
  quiz_count:    number
  average_score: number | null
}

interface ClassData {
  total_students:           number
  average_score_by_subject: Record<string, number>
  students:                 StudentStat[]
  top_weak_topics:          { topic: string; frequency: number }[]
}

interface QuizEntry {
  quiz_id:      string
  subject_name: string
  chapter_name: string | null
  book_title:   string | null
  difficulty:   string
  score:        number
  total:        number
  percentage:   number
  weak_topics:  string[]
  date:         string
}

interface SessionEntry {
  id:             string
  subject_name:   string
  date:           string
  last_active:    string
  message_count:  number
  topics_covered: string[]
}

interface StudentDetail {
  student_id:          string
  full_name:           string
  email:               string
  roll_number:         string
  streak_count:        number
  quiz_count:          number
  avg_score:           number | null
  quiz_history:        QuizEntry[]
  weak_spots:          { topic: string; count: number }[]
  topics_covered:      string[]
  total_chat_messages: number
  total_sessions:      number
  sessions:            SessionEntry[]
}

interface ChapterStat {
  content_id:    string
  chapter_name:  string
  book_title:    string | null
  attempt_count: number
  avg_score_pct: number
  weak_topics:   string[]
}

interface SubjectOpt { id: string; name: string }

// ── Helpers ───────────────────────────────────────────────────────────────────

const DIFF_STYLE: Record<string, string> = {
  easy:   "bg-emerald-50 text-emerald-700 border-emerald-200",
  medium: "bg-amber-50 text-amber-700 border-amber-200",
  hard:   "bg-red-50 text-red-700 border-red-200",
}

function scoreColor(pct: number) {
  if (pct >= 70) return "text-emerald-600"
  if (pct >= 50) return "text-amber-600"
  return "text-red-500"
}

function scoreBar(pct: number) {
  if (pct >= 70) return "bg-emerald-500"
  if (pct >= 50) return "bg-amber-500"
  return "bg-red-400"
}

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })
}

// ── Student detail panel ──────────────────────────────────────────────────────

function StudentDetail({ userId, onBack }: { userId: string; onBack: () => void }) {
  const [data,    setData]    = useState<StudentDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [section, setSection] = useState<"quizzes" | "sessions" | "topics">("quizzes")

  useEffect(() => {
    setLoading(true)
    analyticsAPI.getStudent(userId)
      .then((r) => setData(r.data as StudentDetail))
      .finally(() => setLoading(false))
  }, [userId])

  if (loading) return (
    <div className="flex items-center justify-center h-64">
      <div className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
    </div>
  )

  if (!data) return (
    <div className="text-center py-16 text-gray-400">
      <p>Could not load student data.</p>
      <button onClick={onBack} className="mt-3 text-indigo-600 text-sm hover:underline">← Back</button>
    </div>
  )

  const overallAvg = data.avg_score

  return (
    <div className="space-y-5">
      {/* Back + header */}
      <div className="flex items-start gap-4">
        <button
          onClick={onBack}
          className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800 transition-colors mt-0.5 shrink-0"
        >
          <ArrowLeft className="w-4 h-4" /> Back
        </button>
        <div>
          <h2 className="text-lg font-bold text-gray-900">{data.full_name}</h2>
          <p className="text-xs text-gray-400">{data.email} · Roll {data.roll_number}</p>
        </div>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-gray-200 rounded-xl p-4">
          <div className="flex items-center gap-2 mb-1">
            <Brain className="w-4 h-4 text-indigo-500" />
            <span className="text-xs text-gray-500 font-medium">Quizzes Taken</span>
          </div>
          <p className="text-2xl font-bold text-gray-900">{data.quiz_count}</p>
        </div>

        <div className="bg-white border border-gray-200 rounded-xl p-4">
          <div className="flex items-center gap-2 mb-1">
            <BarChart2 className="w-4 h-4 text-emerald-500" />
            <span className="text-xs text-gray-500 font-medium">Avg Quiz Score</span>
          </div>
          <p className={`text-2xl font-bold ${overallAvg !== null ? scoreColor(overallAvg) : "text-gray-400"}`}>
            {overallAvg !== null ? `${overallAvg}%` : "—"}
          </p>
        </div>

        <div className="bg-white border border-gray-200 rounded-xl p-4">
          <div className="flex items-center gap-2 mb-1">
            <MessageCircle className="w-4 h-4 text-violet-500" />
            <span className="text-xs text-gray-500 font-medium">AI Tutor Messages</span>
          </div>
          <p className="text-2xl font-bold text-gray-900">{data.total_chat_messages}</p>
        </div>

        <div className="bg-white border border-gray-200 rounded-xl p-4">
          <div className="flex items-center gap-2 mb-1">
            <Flame className="w-4 h-4 text-orange-500" />
            <span className="text-xs text-gray-500 font-medium">Study Streak</span>
          </div>
          <p className="text-2xl font-bold text-gray-900">{data.streak_count}d</p>
        </div>
      </div>

      {/* Sub-section tabs */}
      <div className="flex gap-1 p-1 bg-gray-100 rounded-xl w-fit">
        {([
          ["quizzes",  "Quiz Results",   Brain],
          ["sessions", "Study Sessions", MessageCircle],
          ["topics",   "Topics Covered", BookMarked],
        ] as [typeof section, string, React.ElementType][]).map(([key, label, Icon]) => (
          <button
            key={key}
            onClick={() => setSection(key)}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
              section === key ? "bg-white text-gray-900 shadow-sm" : "text-gray-500 hover:text-gray-700"
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            {label}
          </button>
        ))}
      </div>

      {/* ── Quiz Results ── */}
      {section === "quizzes" && (
        <div className="space-y-4">
          {data.quiz_history.length === 0 ? (
            <div className="bg-white border border-gray-200 rounded-xl p-8 text-center text-gray-400">
              <Brain className="w-8 h-8 mx-auto mb-2 opacity-40" />
              <p className="text-sm">No quizzes taken yet</p>
            </div>
          ) : (
            <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3 border-b border-gray-100 flex items-center justify-between">
                <span className="text-sm font-semibold text-gray-800">All Quiz Attempts</span>
                <span className="text-xs text-gray-400">{data.quiz_history.length} total</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-gray-100 bg-gray-50/60">
                      <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wide">Date</th>
                      <th className="px-3 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wide">Subject</th>
                      <th className="px-3 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wide">Chapter</th>
                      <th className="px-3 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wide">Difficulty</th>
                      <th className="px-3 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wide">Score</th>
                      <th className="px-3 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wide min-w-[100px]">Result</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {data.quiz_history.map((q) => (
                      <tr key={q.quiz_id} className="hover:bg-gray-50/50 transition-colors">
                        <td className="px-5 py-3 text-xs text-gray-500 whitespace-nowrap">{fmtDate(q.date)}</td>
                        <td className="px-3 py-3">
                          <span className="text-xs font-medium text-gray-700">{q.subject_name}</span>
                        </td>
                        <td className="px-3 py-3 max-w-[160px]">
                          {q.chapter_name ? (
                            <div>
                              <p className="text-xs font-medium text-gray-800 truncate">{q.chapter_name}</p>
                              {q.book_title && q.book_title !== q.chapter_name && (
                                <p className="text-xs text-gray-400 truncate">{q.book_title}</p>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-gray-400">—</span>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          <span className={`px-2 py-0.5 text-xs font-medium border rounded-full capitalize ${DIFF_STYLE[q.difficulty] ?? DIFF_STYLE.medium}`}>
                            {q.difficulty}
                          </span>
                        </td>
                        <td className="px-3 py-3">
                          <span className={`text-sm font-bold ${scoreColor(q.percentage)}`}>
                            {q.score}/{q.total}
                          </span>
                          <span className="text-xs text-gray-400 ml-1">({q.percentage}%)</span>
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-2">
                            <div className="w-20 bg-gray-100 rounded-full h-1.5">
                              <div
                                className={`h-1.5 rounded-full ${scoreBar(q.percentage)}`}
                                style={{ width: `${q.percentage}%` }}
                              />
                            </div>
                            {q.percentage >= 70
                              ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                              : <AlertCircle  className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Weak spots */}
          {data.weak_spots.length > 0 && (
            <div className="bg-white border border-gray-200 rounded-xl p-5">
              <p className="text-sm font-semibold text-gray-800 mb-3">Weak Topics</p>
              <div className="flex flex-wrap gap-2">
                {data.weak_spots.map((w) => (
                  <span key={w.topic} className="px-2.5 py-1 bg-red-50 text-red-700 border border-red-100 text-xs rounded-full">
                    {w.topic}
                    <span className="ml-1 text-red-400 font-semibold">×{w.count}</span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── Study Sessions ── */}
      {section === "sessions" && (
        <div className="space-y-3">
          {data.sessions.length === 0 ? (
            <div className="bg-white border border-gray-200 rounded-xl p-8 text-center text-gray-400">
              <MessageCircle className="w-8 h-8 mx-auto mb-2 opacity-40" />
              <p className="text-sm">No AI tutor sessions yet</p>
            </div>
          ) : (
            data.sessions.map((s) => (
              <div key={s.id} className="bg-white border border-gray-200 rounded-xl p-4">
                <div className="flex items-start justify-between gap-4 mb-2">
                  <div>
                    <p className="text-sm font-semibold text-gray-800">{s.subject_name}</p>
                    <p className="text-xs text-gray-400 flex items-center gap-1 mt-0.5">
                      <Calendar className="w-3 h-3" />
                      {fmtDate(s.date)} · Last active {fmtDate(s.last_active)}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-bold text-gray-900">{s.message_count}</p>
                    <p className="text-xs text-gray-400">messages</p>
                  </div>
                </div>
                {s.topics_covered.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2 pt-2 border-t border-gray-50">
                    {s.topics_covered.map((t) => (
                      <span key={t} className="px-2 py-0.5 bg-indigo-50 text-indigo-700 text-xs rounded-full border border-indigo-100">
                        {t}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* ── Topics Covered ── */}
      {section === "topics" && (
        <div className="bg-white border border-gray-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <p className="text-sm font-semibold text-gray-800">All Topics Studied</p>
            <span className="text-xs text-gray-400">{data.topics_covered.length} topics</span>
          </div>
          {data.topics_covered.length === 0 ? (
            <div className="text-center py-6 text-gray-400">
              <BookMarked className="w-8 h-8 mx-auto mb-2 opacity-40" />
              <p className="text-sm">No topics covered yet via AI tutor</p>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {data.topics_covered.map((t) => (
                <span key={t} className="px-3 py-1.5 bg-indigo-50 text-indigo-700 border border-indigo-100 text-xs rounded-full font-medium">
                  {t}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// ── Students tab ──────────────────────────────────────────────────────────────

function StudentsTab({ classId }: { classId: string }) {
  const [data,         setData]         = useState<ClassData | null>(null)
  const [loading,      setLoading]      = useState(false)
  const [selectedUser, setSelectedUser] = useState<string | null>(null)

  useEffect(() => {
    setSelectedUser(null)
    setLoading(true)
    analyticsAPI.getClass(classId)
      .then((r) => setData(r.data as ClassData))
      .finally(() => setLoading(false))
  }, [classId])

  if (loading) return (
    <div className="flex items-center justify-center h-40">
      <div className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
    </div>
  )

  // Drill-down: show student detail
  if (selectedUser) {
    return <StudentDetail userId={selectedUser} onBack={() => setSelectedUser(null)} />
  }

  const subjects    = Object.entries(data?.average_score_by_subject ?? {})
  const topStruggle = data?.top_weak_topics[0]?.topic

  return (
    <>
      {/* Overview cards */}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-gray-200 p-5">
          <div className="flex items-center gap-2 mb-1">
            <Users className="w-4 h-4 text-indigo-500" />
            <span className="text-xs text-gray-500 font-medium">Total Students</span>
          </div>
          <p className="text-2xl font-bold text-gray-900">{data?.total_students ?? 0}</p>
        </div>
        <div className="bg-white rounded-xl border border-gray-200 p-5">
          <div className="flex items-center gap-2 mb-1">
            <BarChart2 className="w-4 h-4 text-emerald-500" />
            <span className="text-xs text-gray-500 font-medium">Avg Score</span>
          </div>
          <p className="text-2xl font-bold text-gray-900">
            {subjects.length
              ? Math.round(subjects.reduce((s, [, v]) => s + v, 0) / subjects.length) + "%"
              : "—"}
          </p>
        </div>
        <div className="bg-white rounded-xl border border-gray-200 p-5">
          <div className="flex items-center gap-2 mb-1">
            <TrendingDown className="w-4 h-4 text-red-500" />
            <span className="text-xs text-gray-500 font-medium">Top Struggle</span>
          </div>
          <p className="text-base font-semibold text-gray-900 truncate">{topStruggle ?? "—"}</p>
        </div>
      </div>

      {/* Subject avg bars */}
      {subjects.length > 0 && (
        <div className="bg-white rounded-xl border border-gray-200 p-5">
          <h2 className="font-semibold text-gray-800 mb-4 text-sm">Average Score by Subject</h2>
          <div className="space-y-3">
            {subjects.map(([name, avg]) => (
              <div key={name} className="flex items-center gap-3">
                <span className="text-sm text-gray-600 w-32 truncate shrink-0">{name}</span>
                <div className="flex-1 bg-gray-100 rounded-full h-2">
                  <div
                    className={`h-2 rounded-full ${avg >= 70 ? "bg-emerald-500" : avg >= 50 ? "bg-amber-500" : "bg-red-400"}`}
                    style={{ width: `${avg}%` }}
                  />
                </div>
                <span className="text-sm font-medium text-gray-700 w-10 text-right">{avg}%</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Student table — click row to drill down */}
      <div className="bg-white rounded-xl border border-gray-200">
        <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
          <h2 className="font-semibold text-gray-800 text-sm">Students</h2>
          <span className="text-xs text-gray-400">Click a student for full details</span>
        </div>
        {(data?.students.length ?? 0) === 0 ? (
          <p className="p-5 text-sm text-gray-400">No data yet</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50/50">
                  <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wide">Student</th>
                  <th className="px-3 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wide">Quizzes</th>
                  <th className="px-3 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wide">Avg Score</th>
                  <th className="px-3 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wide">Performance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {data?.students.map((stu) => (
                  <tr
                    key={stu.student_id}
                    className="hover:bg-indigo-50/40 cursor-pointer transition-colors group"
                    onClick={() => setSelectedUser(stu.user_id)}
                  >
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-full bg-indigo-100 flex items-center justify-center shrink-0">
                          <span className="text-xs font-bold text-indigo-600">
                            {stu.full_name.charAt(0).toUpperCase()}
                          </span>
                        </div>
                        <div>
                          <p className="font-medium text-gray-900 group-hover:text-indigo-700 transition-colors">
                            {stu.full_name}
                          </p>
                          <p className="text-xs text-gray-400">{stu.roll_number}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-gray-600">{stu.quiz_count}</td>
                    <td className="px-3 py-3">
                      {stu.average_score !== null ? (
                        <span className={`font-semibold ${stu.average_score >= 70 ? "text-emerald-600" : stu.average_score >= 50 ? "text-amber-600" : "text-red-500"}`}>
                          {stu.average_score}%
                        </span>
                      ) : (
                        <span className="text-gray-400">—</span>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      {stu.average_score !== null ? (
                        <div className="w-24 bg-gray-100 rounded-full h-1.5">
                          <div
                            className={`h-1.5 rounded-full ${stu.average_score >= 70 ? "bg-emerald-500" : stu.average_score >= 50 ? "bg-amber-500" : "bg-red-400"}`}
                            style={{ width: `${stu.average_score}%` }}
                          />
                        </div>
                      ) : (
                        <span className="text-gray-300 text-xs">No quizzes</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Class-wide weak topics */}
      {(data?.top_weak_topics.length ?? 0) > 0 && (
        <div className="bg-white rounded-xl border border-gray-200 p-5">
          <h2 className="font-semibold text-gray-800 text-sm mb-4">Class-Wide Weak Topics</h2>
          <div className="flex flex-wrap gap-2">
            {data?.top_weak_topics.map((w) => (
              <span key={w.topic} className="px-3 py-1.5 bg-red-50 text-red-700 text-xs rounded-full font-medium border border-red-100">
                {w.topic} <span className="text-red-400">({w.frequency})</span>
              </span>
            ))}
          </div>
        </div>
      )}
    </>
  )
}

// ── Chapters tab ──────────────────────────────────────────────────────────────

function ChaptersTab({ classId }: { classId: string }) {
  const [subjects,        setSubjects]        = useState<SubjectOpt[]>([])
  const [activeSubjectId, setActiveSubjectId] = useState<string>("")
  const [chapters,        setChapters]        = useState<ChapterStat[]>([])
  const [loading,         setLoading]         = useState(false)
  const [loadingSubs,     setLoadingSubs]      = useState(true)

  useEffect(() => {
    setLoadingSubs(true)
    classAPI.get(classId)
      .then((r) => {
        const subs = (r.data as { subjects: SubjectOpt[] }).subjects ?? []
        setSubjects(subs)
        if (subs.length) setActiveSubjectId(subs[0].id)
      })
      .finally(() => setLoadingSubs(false))
  }, [classId])

  const loadChapters = useCallback(() => {
    if (!activeSubjectId) return
    setLoading(true)
    contentAPI.getChapterAnalytics(classId, activeSubjectId)
      .then((r) => setChapters(r.data as ChapterStat[]))
      .catch(() => setChapters([]))
      .finally(() => setLoading(false))
  }, [classId, activeSubjectId])

  useEffect(() => { loadChapters() }, [loadChapters])

  if (loadingSubs) return (
    <div className="flex items-center justify-center h-40">
      <div className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
    </div>
  )

  if (!subjects.length) return (
    <p className="text-sm text-gray-400 py-8 text-center">No subjects in this class yet.</p>
  )

  return (
    <>
      <div className="flex items-center gap-3">
        <BookOpen className="w-4 h-4 text-indigo-500 shrink-0" />
        <div className="relative">
          <select
            value={activeSubjectId}
            onChange={(e) => setActiveSubjectId(e.target.value)}
            className="appearance-none pl-3 pr-8 py-1.5 border border-gray-200 rounded-lg text-sm text-gray-700 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-300 cursor-pointer"
          >
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
          <ChevronDown className="w-3.5 h-3.5 text-gray-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center h-40">
          <div className="w-7 h-7 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
        </div>
      ) : chapters.length === 0 ? (
        <div className="bg-white rounded-xl border border-gray-200 p-8 text-center text-gray-400">
          <BookOpen className="w-8 h-8 mx-auto mb-2 opacity-40" />
          <p className="text-sm">No quiz data for this subject yet</p>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-gray-200">
          <div className="px-5 py-4 border-b border-gray-100">
            <h2 className="font-semibold text-gray-800 text-sm">Chapter Performance</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50/50">
                  <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wide">Chapter</th>
                  <th className="px-3 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wide">Attempts</th>
                  <th className="px-3 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wide">Avg Score</th>
                  <th className="px-3 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wide">Top Weak Topics</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {chapters.map((ch) => (
                  <tr key={ch.content_id} className="hover:bg-gray-50/50 transition-colors">
                    <td className="px-5 py-3">
                      <p className="font-medium text-gray-900">{ch.chapter_name}</p>
                      {ch.book_title && <p className="text-xs text-gray-400">{ch.book_title}</p>}
                    </td>
                    <td className="px-3 py-3 text-gray-600">{ch.attempt_count}</td>
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-2">
                        <div className="w-16 bg-gray-100 rounded-full h-1.5">
                          <div
                            className={`h-1.5 rounded-full ${ch.avg_score_pct >= 70 ? "bg-emerald-500" : ch.avg_score_pct >= 50 ? "bg-amber-500" : "bg-red-400"}`}
                            style={{ width: `${ch.avg_score_pct}%` }}
                          />
                        </div>
                        <span className={`font-medium ${ch.avg_score_pct >= 70 ? "text-emerald-600" : ch.avg_score_pct >= 50 ? "text-amber-600" : "text-red-500"}`}>
                          {ch.avg_score_pct}%
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap gap-1">
                        {ch.weak_topics.slice(0, 3).map((t) => (
                          <span key={t} className="px-2 py-0.5 bg-red-50 text-red-600 text-xs rounded-full truncate max-w-[120px]">
                            {t}
                          </span>
                        ))}
                        {ch.weak_topics.length === 0 && <span className="text-gray-400 text-xs">—</span>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────────

type Tab = "students" | "chapters"

export default function TeacherAnalyticsPage() {
  const { activeClass } = useClassStore()
  const [tab, setTab]   = useState<Tab>("students")

  if (!activeClass) {
    return (
      <div className="flex flex-col items-center justify-center h-64 text-gray-400">
        <p className="font-medium">No class selected</p>
        <p className="text-sm mt-1">Use the class selector in the top bar</p>
      </div>
    )
  }

  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <h1 className="text-xl font-bold text-gray-900">Analytics</h1>
        <p className="text-sm text-gray-500 mt-0.5">{activeClass.name}</p>
      </div>

      <div className="flex gap-1 p-1 bg-gray-100 rounded-xl w-fit">
        {([["students", "Students", Users], ["chapters", "Chapters", BookOpen]] as [Tab, string, React.ElementType][]).map(([key, label, Icon]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
              tab === key ? "bg-white text-gray-900 shadow-sm" : "text-gray-500 hover:text-gray-700"
            }`}
          >
            <Icon className="w-4 h-4" />
            {label}
          </button>
        ))}
      </div>

      {tab === "students" && <StudentsTab key={activeClass.id} classId={activeClass.id} />}
      {tab === "chapters" && <ChaptersTab key={activeClass.id} classId={activeClass.id} />}
    </div>
  )
}
