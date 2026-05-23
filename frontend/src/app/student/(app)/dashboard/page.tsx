"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { MessageCircle, Clock, BookOpen, Flame } from "lucide-react"
import { chatAPI } from "@/lib/api"
import { useAuthStore } from "@/lib/auth"

interface Subject    { subject_id: string; subject_name: string }
interface Session    { session_id: string; subject_id: string | null; message_count: number; updated_at: string | null; current_topic: string | null }
interface StreakData  { streak_count: number; last_active_date: string | null }

export default function StudentDashboardPage() {
  const router        = useRouter()
  const { user }      = useAuthStore()
  const [subjects,  setSubjects]  = useState<Subject[]>([])
  const [sessions,  setSessions]  = useState<Session[]>([])
  const [streak,    setStreak]    = useState<StreakData | null>(null)
  const [loading,   setLoading]   = useState(true)

  useEffect(() => {
    Promise.all([chatAPI.getSubjects(), chatAPI.getSessions(), chatAPI.getStreak()])
      .then(([sRes, sesRes, stRes]) => {
        setSubjects(sRes.data as Subject[])
        setSessions(sesRes.data as Session[])
        setStreak(stRes.data as StreakData)
      })
      .finally(() => setLoading(false))
  }, [])

  const openSubject = (subjectId: string) =>
    router.push(`/student/chat?subject=${subjectId}`)

  const openSession = (session: Session) => {
    const q = new URLSearchParams({ session: session.session_id })
    if (session.subject_id) q.set("subject", session.subject_id)
    router.push(`/student/chat?${q}`)
  }

  const COLORS = [
    "bg-indigo-500", "bg-emerald-500", "bg-violet-500",
    "bg-amber-500", "bg-rose-500", "bg-cyan-500",
  ]

  const streakCount = streak?.streak_count ?? 0

  return (
    <div className="max-w-4xl space-y-8">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-900">
            Welcome back, {user?.full_name?.split(" ")[0]} 👋
          </h1>
          <p className="text-sm text-gray-500 mt-0.5">What would you like to study today?</p>
        </div>

        {/* Streak badge */}
        {!loading && (
          <div className={`flex items-center gap-2 px-4 py-2 rounded-xl border text-sm font-semibold ${
            streakCount >= 7
              ? "bg-orange-50 border-orange-200 text-orange-700"
              : streakCount >= 3
              ? "bg-amber-50 border-amber-200 text-amber-700"
              : "bg-gray-50 border-gray-200 text-gray-500"
          }`}>
            <Flame className={`w-4 h-4 ${streakCount > 0 ? "text-orange-500" : "text-gray-300"}`} />
            <span>{streakCount} day{streakCount !== 1 ? "s" : ""} streak</span>
          </div>
        )}
      </div>

      {/* Subjects */}
      <section>
        <h2 className="text-sm font-semibold text-gray-700 uppercase tracking-wide mb-3">My Subjects</h2>
        {loading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {[...Array(3)].map((_, i) => <div key={i} className="h-24 bg-gray-100 rounded-xl animate-pulse" />)}
          </div>
        ) : subjects.length === 0 ? (
          <div className="py-10 text-center text-gray-400 border-2 border-dashed border-gray-200 rounded-xl">
            <BookOpen className="w-8 h-8 mx-auto mb-2 opacity-40" />
            <p className="font-medium text-sm">Your teacher has not uploaded any content yet</p>
            <p className="text-xs mt-1">Check back later</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {subjects.map((s, i) => (
              <button
                key={s.subject_id}
                onClick={() => openSubject(s.subject_id)}
                className="group relative bg-white border border-gray-200 rounded-xl p-5 text-left hover:border-indigo-300 hover:shadow-sm transition-all"
              >
                <div className={`w-8 h-8 rounded-lg ${COLORS[i % COLORS.length]} flex items-center justify-center mb-3`}>
                  <BookOpen className="w-4 h-4 text-white" />
                </div>
                <p className="font-semibold text-gray-900 text-sm group-hover:text-indigo-700 transition-colors">
                  {s.subject_name}
                </p>
                <p className="text-xs text-indigo-500 mt-1 flex items-center gap-1">
                  <MessageCircle className="w-3 h-3" /> Start chatting →
                </p>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Recent sessions */}
      {sessions.length > 0 && (
        <section>
          <h2 className="text-sm font-semibold text-gray-700 uppercase tracking-wide mb-3">Recent Sessions</h2>
          <div className="space-y-2">
            {sessions.slice(0, 5).map((s) => {
              const subjectName = subjects.find((sub) => sub.subject_id === s.subject_id)?.subject_name
              return (
                <button
                  key={s.session_id}
                  onClick={() => openSession(s)}
                  className="w-full flex items-center gap-3 px-4 py-3 bg-white border border-gray-200 rounded-xl hover:border-indigo-200 hover:bg-indigo-50/30 transition-all text-left group"
                >
                  <div className="w-8 h-8 rounded-full bg-indigo-100 flex items-center justify-center shrink-0">
                    <MessageCircle className="w-4 h-4 text-indigo-600" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-800 truncate">
                      {s.current_topic ?? subjectName ?? "General session"}
                    </p>
                    <p className="text-xs text-gray-400 mt-0.5 flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {s.updated_at ? new Date(s.updated_at).toLocaleDateString() : "—"}
                      {s.message_count > 0 && <span className="ml-2">· {s.message_count} messages</span>}
                    </p>
                  </div>
                  <span className="text-xs text-indigo-500 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                    Continue →
                  </span>
                </button>
              )
            })}
          </div>
        </section>
      )}
    </div>
  )
}
