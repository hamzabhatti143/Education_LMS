"use client"

import { useEffect, useState } from "react"
import {
  Users, GraduationCap, FileUp, BookOpen, Clock,
  ChevronDown, ChevronRight, UserCircle,
} from "lucide-react"
import { analyticsAPI } from "@/lib/api"
import { useAuthStore } from "@/lib/auth"

// ── Types ─────────────────────────────────────────────────────────────────────

interface StudentRow  { id: string; user_id: string; full_name: string; roll_number: string }
interface ClassDetail { id: string; name: string; student_count: number; students: StudentRow[] }
interface ContentItem { id: string; title: string; class_name: string; file_type: string; is_published: boolean; date: string }
interface TeacherRow  {
  id: string; full_name: string; email: string; created_at: string
  classes_count: number; classes: { id: string; name: string }[]
  content_count: number; content_uploaded: ContentItem[]
}
interface ActivityItem { title: string; teacher: string; class_name: string; file_type: string; date: string }
interface Overview {
  total_teachers: number; total_students: number; total_classes: number; total_content: number
  classes: ClassDetail[]
  teachers: TeacherRow[]; recent_activity: ActivityItem[]
}

// ── Metric card ───────────────────────────────────────────────────────────────

function MetricCard({ icon: Icon, label, value, color }: {
  icon: React.ElementType; label: string; value: number; color: string
}) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 p-5 flex items-center gap-4">
      <div className={`w-11 h-11 rounded-xl flex items-center justify-center ${color}`}>
        <Icon className="w-5 h-5 text-white" />
      </div>
      <div>
        <p className="text-2xl font-bold text-gray-900">{value}</p>
        <p className="text-sm text-gray-500">{label}</p>
      </div>
    </div>
  )
}

// ── Class card ────────────────────────────────────────────────────────────────

function ClassCard({ cls }: { cls: ClassDetail }) {
  const [open, setOpen] = useState(false)

  return (
    <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
      {/* Header */}
      <button
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center gap-3 px-4 py-3.5 hover:bg-gray-50 transition-colors text-left"
      >
        <div className="w-9 h-9 rounded-lg bg-violet-100 flex items-center justify-center shrink-0">
          <GraduationCap className="w-4 h-4 text-violet-600" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-gray-900">{cls.name}</p>
          <p className="text-xs text-gray-400">{cls.student_count} student{cls.student_count !== 1 ? "s" : ""}</p>
        </div>
        <span className="shrink-0 text-xs font-semibold text-violet-700 bg-violet-50 border border-violet-100 px-2 py-0.5 rounded-full">
          {cls.student_count}
        </span>
        {open
          ? <ChevronDown className="w-4 h-4 text-gray-400 shrink-0" />
          : <ChevronRight className="w-4 h-4 text-gray-400 shrink-0" />}
      </button>

      {/* Student list */}
      {open && (
        <div className="border-t border-gray-100">
          {cls.students.length === 0 ? (
            <p className="px-4 py-3 text-xs text-gray-400">No students enrolled yet.</p>
          ) : (
            <div className="divide-y divide-gray-50">
              {cls.students.map((stu, idx) => (
                <div key={stu.id} className="flex items-center gap-3 px-4 py-2.5 bg-gray-50/60 hover:bg-gray-50 transition-colors">
                  <span className="w-5 text-xs text-gray-400 text-right shrink-0 font-mono">{idx + 1}.</span>
                  <div className="w-7 h-7 rounded-full bg-indigo-100 flex items-center justify-center shrink-0">
                    <span className="text-xs font-bold text-indigo-600">
                      {stu.full_name.charAt(0).toUpperCase()}
                    </span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-medium text-gray-800 truncate">{stu.full_name}</p>
                  </div>
                  {stu.roll_number && (
                    <span className="text-xs text-gray-400 font-mono shrink-0">{stu.roll_number}</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// ── Teacher accordion row ─────────────────────────────────────────────────────

function TeacherAccordion({ teacher }: { teacher: TeacherRow }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="border border-gray-100 rounded-xl overflow-hidden">
      <button
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center gap-4 px-4 py-3 bg-white hover:bg-gray-50 transition-colors text-left"
      >
        <div className="w-9 h-9 rounded-full bg-indigo-100 flex items-center justify-center shrink-0">
          <span className="text-sm font-bold text-indigo-600">
            {teacher.full_name.charAt(0).toUpperCase()}
          </span>
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-gray-900">{teacher.full_name}</p>
          <p className="text-xs text-gray-400">{teacher.email}</p>
        </div>
        <div className="hidden sm:flex items-center gap-4 text-xs text-gray-500 shrink-0">
          <span className="flex items-center gap-1">
            <GraduationCap className="w-3.5 h-3.5" /> {teacher.classes_count} classes
          </span>
          <span className="flex items-center gap-1">
            <FileUp className="w-3.5 h-3.5" /> {teacher.content_count} uploads
          </span>
        </div>
        {open
          ? <ChevronDown className="w-4 h-4 text-gray-400 shrink-0" />
          : <ChevronRight className="w-4 h-4 text-gray-400 shrink-0" />}
      </button>

      {open && (
        <div className="border-t border-gray-100 bg-gray-50 px-4 py-3 space-y-3">
          {teacher.classes.length > 0 && (
            <div>
              <p className="text-xs font-medium text-gray-500 mb-1.5">Classes</p>
              <div className="flex flex-wrap gap-1.5">
                {teacher.classes.map((c) => (
                  <span key={c.id} className="px-2 py-0.5 bg-indigo-50 text-indigo-700 text-xs rounded-full border border-indigo-100">
                    {c.name}
                  </span>
                ))}
              </div>
            </div>
          )}
          {teacher.content_uploaded.length > 0 ? (
            <div>
              <p className="text-xs font-medium text-gray-500 mb-1.5">Uploaded Content</p>
              <div className="space-y-1.5">
                {teacher.content_uploaded.map((c) => (
                  <div key={c.id} className="flex items-center gap-2 text-xs text-gray-600">
                    <span className="px-1.5 py-0.5 rounded bg-gray-200 font-medium uppercase text-gray-500">
                      {c.file_type}
                    </span>
                    <span className="font-medium truncate max-w-[200px]">{c.title}</span>
                    <span className="text-gray-400">— {c.class_name}</span>
                    {c.is_published && (
                      <span className="ml-auto px-1.5 py-0.5 bg-green-50 text-green-600 rounded text-xs">Published</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <p className="text-xs text-gray-400">No content uploaded yet.</p>
          )}
        </div>
      )}
    </div>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function AdminDashboardPage() {
  const { user }              = useAuthStore()
  const [data,    setData]    = useState<Overview | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    analyticsAPI.getAdminOverview()
      .then((r) => setData(r.data as Overview))
      .finally(() => setLoading(false))
  }, [])

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <h1 className="text-xl font-bold text-gray-900">
          Welcome, {user?.full_name?.split(" ")[0]}
        </h1>
        <p className="text-sm text-gray-500 mt-0.5">School overview</p>
      </div>

      {/* Metric cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard icon={Users}         label="Teachers" value={data?.total_teachers ?? 0} color="bg-indigo-500" />
        <MetricCard icon={UserCircle}    label="Students" value={data?.total_students  ?? 0} color="bg-emerald-500" />
        <MetricCard icon={GraduationCap} label="Classes"  value={data?.total_classes  ?? 0} color="bg-violet-500"  />
        <MetricCard icon={FileUp}        label="Content"  value={data?.total_content  ?? 0} color="bg-amber-500"   />
      </div>

      {/* Classes section */}
      <div>
        <div className="flex items-center gap-2 mb-3">
          <h2 className="font-semibold text-gray-800">Classes</h2>
          <span className="px-2 py-0.5 text-xs font-semibold text-violet-700 bg-violet-50 border border-violet-100 rounded-full">
            {data?.total_classes ?? 0}
          </span>
        </div>

        {(data?.classes.length ?? 0) === 0 ? (
          <p className="text-sm text-gray-400 py-4">No classes created yet.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {data?.classes.map((cls) => <ClassCard key={cls.id} cls={cls} />)}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Teachers list */}
        <div className="lg:col-span-2 space-y-3">
          <h2 className="font-semibold text-gray-800">Teachers & Their Content</h2>
          {data?.teachers.length === 0 ? (
            <p className="text-sm text-gray-400 py-4">No teachers added yet. Go to Teachers to add one.</p>
          ) : (
            <div className="space-y-2">
              {data?.teachers.map((t) => <TeacherAccordion key={t.id} teacher={t} />)}
            </div>
          )}
        </div>

        {/* Recent Uploads */}
        <div className="bg-white rounded-xl border border-gray-200 p-5 h-fit">
          <h2 className="font-semibold text-gray-800 mb-4">Recent Uploads</h2>
          {data?.recent_activity.length === 0 ? (
            <p className="text-sm text-gray-400">No uploads yet.</p>
          ) : (
            <div className="space-y-3">
              {data?.recent_activity.map((act, i) => (
                <div key={i} className="flex items-start gap-2.5">
                  <div className="w-7 h-7 rounded-full bg-violet-100 flex items-center justify-center shrink-0 mt-0.5">
                    <FileUp className="w-3.5 h-3.5 text-violet-600" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-gray-800 truncate">{act.title}</p>
                    <p className="text-xs text-gray-500 truncate">{act.teacher} · {act.class_name}</p>
                    <p className="text-xs text-gray-400 flex items-center gap-1 mt-0.5">
                      <Clock className="w-3 h-3" />
                      {new Date(act.date).toLocaleDateString()}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
