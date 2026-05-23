"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { LayoutDashboard, Users, FileUp, GraduationCap, Clock } from "lucide-react"
import { analyticsAPI, teacherAPI } from "@/lib/api"
import { useAuthStore } from "@/lib/auth"
import { useClassStore } from "@/lib/classStore"

interface DashData {
  total_classes:          number
  total_students:         number
  total_content_uploaded: number
  classes:                { id: string; name: string }[]
  recent_activity:        { type: string; title: string; class_id: string; file_type: string; date: string }[]
}

function MetricCard({ icon: Icon, label, value, color }: {
  icon: React.ElementType; label: string; value: number | string; color: string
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

export default function TeacherDashboardPage() {
  const router               = useRouter()
  const { user }             = useAuthStore()
  const { setActiveClass }   = useClassStore()
  const [data,    setData]   = useState<DashData | null>(null)
  const [pending, setPending]= useState(0)
  const [loading, setLoading]= useState(true)

  useEffect(() => {
    Promise.all([
      analyticsAPI.getDashboard(),
      user?.role === "super_admin" ? teacherAPI.getPending() : Promise.resolve(null),
    ]).then(([dashRes, pendRes]) => {
      setData(dashRes.data as DashData)
      if (pendRes) setPending((pendRes.data as unknown[]).length)
    }).finally(() => setLoading(false))
  }, [user])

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
          Welcome back, {user?.full_name?.split(" ")[0]} 👋
        </h1>
        <p className="text-sm text-gray-500 mt-0.5">Here&apos;s your overview</p>
      </div>

      {/* Metric cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard icon={GraduationCap} label="Classes"   value={data?.total_classes ?? 0}           color="bg-indigo-500" />
        <MetricCard icon={Users}         label="Students"  value={data?.total_students ?? 0}          color="bg-emerald-500" />
        <MetricCard icon={FileUp}        label="Content"   value={data?.total_content_uploaded ?? 0}  color="bg-violet-500" />
        {user?.role === "super_admin" && (
          <MetricCard icon={LayoutDashboard} label="Pending Approvals" value={pending} color="bg-amber-500" />
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Classes */}
        <div className="bg-white rounded-xl border border-gray-200 p-5">
          <h2 className="font-semibold text-gray-800 mb-4">Your Classes</h2>
          {data?.classes.length === 0 && (
            <p className="text-sm text-gray-400">No classes yet. Create one in the Classes tab.</p>
          )}
          <div className="space-y-2">
            {data?.classes.map((cls) => (
              <button
                key={cls.id}
                onClick={() => {
                  setActiveClass({ id: cls.id, name: cls.name })
                  router.push("/teacher/students")
                }}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-gray-50 transition-colors text-left group"
              >
                <div className="w-8 h-8 rounded-lg bg-indigo-100 flex items-center justify-center shrink-0">
                  <GraduationCap className="w-4 h-4 text-indigo-600" />
                </div>
                <span className="text-sm font-medium text-gray-700 group-hover:text-indigo-600 transition-colors">
                  {cls.name}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Recent activity */}
        <div className="bg-white rounded-xl border border-gray-200 p-5">
          <h2 className="font-semibold text-gray-800 mb-4">Recent Activity</h2>
          {data?.recent_activity.length === 0 && (
            <p className="text-sm text-gray-400">No recent uploads.</p>
          )}
          <div className="space-y-3">
            {data?.recent_activity.map((act, i) => (
              <div key={i} className="flex items-start gap-3">
                <div className="w-7 h-7 rounded-full bg-violet-100 flex items-center justify-center shrink-0 mt-0.5">
                  <FileUp className="w-3.5 h-3.5 text-violet-600" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm text-gray-700 font-medium truncate">{act.title}</p>
                  <p className="text-xs text-gray-400 flex items-center gap-1 mt-0.5">
                    <Clock className="w-3 h-3" />
                    {new Date(act.date).toLocaleDateString()}
                    <span className="uppercase text-gray-300 ml-1">{act.file_type}</span>
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
