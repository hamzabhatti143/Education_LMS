"use client"

import { useEffect, useState } from "react"
import { Brain, MessageCircle, TrendingUp, Target, BookOpen, Flame } from "lucide-react"
import { analyticsAPI, chatAPI, contentAPI } from "@/lib/api"
import { useAuthStore } from "@/lib/auth"

interface QuizHistoryItem {
  quiz_result_id: string
  content_id:     string | null
  chapter_name:   string | null
  book_title:     string | null
  subject_id:     string
  score:          number
  total:          number
  percentage:     number
  difficulty:     string
  weak_topics:    string[]
  created_at:     string
}

interface AnalyticsData {
  quiz_count:          number
  weak_spots:          { topic: string; count: number }[]
  topics_covered:      string[]
  total_chat_messages: number
  total_sessions:      number
}

interface StreakData { streak_count: number; last_active_date: string | null }

function StatCard({ icon: Icon, label, value, color }: {
  icon: React.ElementType; label: string; value: number | string; color: string
}) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 p-5 flex items-center gap-4">
      <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${color}`}>
        <Icon className="w-5 h-5 text-white" />
      </div>
      <div>
        <p className="text-xl font-bold text-gray-900">{value}</p>
        <p className="text-xs text-gray-500">{label}</p>
      </div>
    </div>
  )
}

const DIFFICULTY_COLORS: Record<string, string> = {
  easy:   "bg-emerald-50 text-emerald-700 border-emerald-200",
  medium: "bg-amber-50 text-amber-700 border-amber-200",
  hard:   "bg-red-50 text-red-700 border-red-200",
}

export default function StudentProgressPage() {
  const { user }     = useAuthStore()
  const [data,     setData]     = useState<AnalyticsData | null>(null)
  const [history,  setHistory]  = useState<QuizHistoryItem[]>([])
  const [streak,   setStreak]   = useState<StreakData | null>(null)
  const [loading,  setLoading]  = useState(true)

  useEffect(() => {
    if (!user) return
    Promise.all([
      analyticsAPI.getStudent(user.id),
      contentAPI.getQuizHistory(),
      chatAPI.getStreak(),
    ])
      .then(([aRes, hRes, sRes]) => {
        setData(aRes.data as AnalyticsData)
        setHistory(hRes.data as QuizHistoryItem[])
        setStreak(sRes.data as StreakData)
      })
      .finally(() => setLoading(false))
  }, [user])

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  const avgScore = history.length
    ? Math.round(history.reduce((s, q) => s + q.percentage, 0) / history.length)
    : null

  const streakCount = streak?.streak_count ?? 0

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-xl font-bold text-gray-900">My Progress</h1>
        <p className="text-sm text-gray-500 mt-0.5">Your learning journey at a glance</p>
      </div>

      {/* Overall stats */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <StatCard icon={Brain}         label="Quizzes Taken"    value={data?.quiz_count ?? 0}          color="bg-indigo-500" />
        <StatCard icon={TrendingUp}    label="Average Score"    value={avgScore != null ? `${avgScore}%` : "—"} color="bg-emerald-500" />
        <StatCard icon={Flame}         label="Day Streak"       value={streakCount}                    color="bg-orange-500" />
        <StatCard icon={MessageCircle} label="Chat Messages"    value={data?.total_chat_messages ?? 0} color="bg-violet-500" />
        <StatCard icon={Target}        label="Topics Covered"   value={data?.topics_covered.length ?? 0} color="bg-amber-500" />
        <StatCard icon={BookOpen}      label="Sessions"         value={data?.total_sessions ?? 0}      color="bg-cyan-500" />
      </div>

      {/* Quiz history */}
      {history.length > 0 && (
        <div className="bg-white rounded-xl border border-gray-200 p-5">
          <h2 className="font-semibold text-gray-800 text-sm mb-4">Quiz History</h2>
          <div className="space-y-4">
            {history.map((q) => (
              <div key={q.quiz_result_id} className="border border-gray-100 rounded-lg p-3">
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div className="min-w-0">
                    {q.book_title && (
                      <p className="text-xs text-gray-400 truncate">{q.book_title}</p>
                    )}
                    <p className="text-sm font-medium text-gray-800 truncate">
                      {q.chapter_name ?? "Quiz"}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`text-xs px-2 py-0.5 rounded border ${DIFFICULTY_COLORS[q.difficulty] ?? DIFFICULTY_COLORS.medium}`}>
                      {q.difficulty}
                    </span>
                    <span className={`text-xs font-semibold ${
                      q.percentage >= 70 ? "text-emerald-600" : q.percentage >= 50 ? "text-amber-600" : "text-red-500"
                    }`}>
                      {q.score}/{q.total} ({q.percentage}%)
                    </span>
                  </div>
                </div>
                <div className="h-2 bg-gray-100 rounded-full mb-1.5">
                  <div
                    className={`h-2 rounded-full transition-all ${
                      q.percentage >= 70 ? "bg-emerald-500" : q.percentage >= 50 ? "bg-amber-400" : "bg-red-400"
                    }`}
                    style={{ width: `${q.percentage}%` }}
                  />
                </div>
                <div className="flex items-center justify-between">
                  <div className="flex flex-wrap gap-1">
                    {q.weak_topics.slice(0, 3).map((t) => (
                      <span key={t} className="px-1.5 py-0.5 bg-red-50 text-red-600 text-xs rounded">
                        {t.length > 30 ? t.slice(0, 30) + "…" : t}
                      </span>
                    ))}
                  </div>
                  <p className="text-xs text-gray-400">{new Date(q.created_at).toLocaleDateString()}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Weak spots */}
      {(data?.weak_spots.length ?? 0) > 0 && (
        <div className="bg-white rounded-xl border border-gray-200 p-5">
          <h2 className="font-semibold text-gray-800 text-sm mb-3">Focus Areas</h2>
          <p className="text-xs text-gray-400 mb-3">Topics you got wrong most — ask EduBot about these</p>
          <div className="flex flex-wrap gap-2">
            {data?.weak_spots.slice(0, 10).map((w) => (
              <span key={w.topic} className="px-3 py-1.5 bg-red-50 text-red-700 text-xs rounded-full font-medium border border-red-100">
                {w.topic.length > 50 ? w.topic.slice(0, 50) + "…" : w.topic}
                <span className="text-red-400 ml-1">({w.count}×)</span>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Topics covered */}
      {(data?.topics_covered.length ?? 0) > 0 && (
        <div className="bg-white rounded-xl border border-gray-200 p-5">
          <h2 className="font-semibold text-gray-800 text-sm mb-3">Topics Covered</h2>
          <div className="flex flex-wrap gap-2">
            {data?.topics_covered.map((t) => (
              <span key={t} className="px-3 py-1.5 bg-indigo-50 text-indigo-700 text-xs rounded-full border border-indigo-100">
                {t}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Empty state */}
      {(data?.quiz_count === 0) && (data?.total_chat_messages ?? 0) === 0 && (
        <div className="text-center py-12 text-gray-400">
          <TrendingUp className="w-10 h-10 mx-auto mb-3 opacity-30" />
          <p className="font-medium">No activity yet</p>
          <p className="text-sm mt-1">Start chatting with EduBot and take practice quizzes to see your progress here</p>
        </div>
      )}
    </div>
  )
}
