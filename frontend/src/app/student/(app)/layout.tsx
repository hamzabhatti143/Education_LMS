"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { MessageCircle, BookOpen, Brain, TrendingUp, LogOut, Menu, X } from "lucide-react"
import { useAuthStore } from "@/lib/auth"
import { chatAPI } from "@/lib/api"

const NAV = [
  { href: "/student/chat",     label: "AI Tutor",  icon: MessageCircle },
  { href: "/student/notes",    label: "Notes",     icon: BookOpen      },
  { href: "/student/quiz",     label: "Quiz",      icon: Brain         },
  { href: "/student/progress", label: "Progress",  icon: TrendingUp    },
]

interface Subject { subject_id: string; subject_name: string }

export default function StudentLayout({ children }: { children: React.ReactNode }) {
  const pathname          = usePathname()
  const router            = useRouter()
  const { user, logout }  = useAuthStore()
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [sidebarOpen, setSidebarOpen] = useState(false)

  useEffect(() => {
    chatAPI.getSubjects().then((r) => setSubjects(r.data as Subject[])).catch(() => {})
  }, [])

  const handleLogout = () => { logout(); router.push("/student/login") }

  const currentSubject = typeof window !== "undefined"
    ? new URLSearchParams(window.location.search).get("subject")
    : null

  const SidebarContent = () => (
    <div className="flex flex-col h-full">
      <div className="px-4 py-5 border-b border-gray-100">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 bg-indigo-600 rounded-lg flex items-center justify-center">
            <Brain className="w-4 h-4 text-white" />
          </div>
          <span className="text-base font-bold text-gray-900">EduBot</span>
        </div>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-0.5">
        {NAV.map(({ href, label, icon: Icon }) => {
          const active = pathname.startsWith(href)
          return (
            <Link
              key={href}
              href={href}
              onClick={() => setSidebarOpen(false)}
              className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                active ? "bg-indigo-50 text-indigo-700" : "text-gray-600 hover:bg-gray-100"
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              {label}
            </Link>
          )
        })}

        {subjects.length > 0 && (
          <div className="pt-4">
            <p className="px-3 text-xs font-medium text-gray-400 uppercase tracking-wide mb-2">My Subjects</p>
            {subjects.map((s) => (
              <Link
                key={s.subject_id}
                href={`/student/chat?subject=${s.subject_id}`}
                onClick={() => setSidebarOpen(false)}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm transition-colors ${
                  currentSubject === s.subject_id
                    ? "text-indigo-700 font-medium"
                    : "text-gray-500 hover:bg-gray-100"
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 shrink-0" />
                {s.subject_name}
              </Link>
            ))}
          </div>
        )}
      </nav>

      <div className="px-3 pb-4 border-t border-gray-100 pt-3">
        <div className="px-3 py-1 text-xs text-gray-400 mb-1 truncate">{user?.full_name}</div>
        <button
          onClick={handleLogout}
          className="flex items-center gap-2 px-3 py-2 w-full rounded-lg text-sm text-red-500 hover:bg-red-50 transition-colors"
        >
          <LogOut className="w-4 h-4" /> Logout
        </button>
      </div>
    </div>
  )

  return (
    <div className="flex min-h-screen bg-gray-50">
      <aside className="hidden md:flex flex-col w-56 bg-white border-r border-gray-200 fixed inset-y-0 z-30">
        <SidebarContent />
      </aside>

      {sidebarOpen && (
        <div className="fixed inset-0 bg-black/30 z-40 md:hidden" onClick={() => setSidebarOpen(false)} />
      )}

      <aside className={`fixed inset-y-0 left-0 w-64 bg-white z-50 transform transition-transform md:hidden ${
        sidebarOpen ? "translate-x-0" : "-translate-x-full"
      }`}>
        <button className="absolute top-3 right-3 p-1 text-gray-400" onClick={() => setSidebarOpen(false)}>
          <X className="w-5 h-5" />
        </button>
        <SidebarContent />
      </aside>

      <div className="flex-1 md:ml-56 flex flex-col min-h-screen pb-16 md:pb-0">
        <header className="sticky top-0 z-20 bg-white border-b border-gray-200 px-4 h-14 flex items-center gap-3">
          <button className="md:hidden p-1.5 rounded-lg hover:bg-gray-100" onClick={() => setSidebarOpen(true)}>
            <Menu className="w-5 h-5 text-gray-600" />
          </button>
          <div className="flex-1" />
          <span className="text-sm text-gray-500 truncate max-w-[160px]">{user?.full_name}</span>
          <button
            onClick={handleLogout}
            className="p-1.5 rounded-lg hover:bg-red-50 text-gray-400 hover:text-red-500 transition-colors"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </header>

        <main className="flex-1 p-4 md:p-6">{children}</main>
      </div>

      <nav className="fixed bottom-0 inset-x-0 bg-white border-t border-gray-200 md:hidden z-30">
        <div className="flex">
          {NAV.map(({ href, label, icon: Icon }) => {
            const active = pathname.startsWith(href)
            return (
              <Link
                key={href}
                href={href}
                className={`flex-1 flex flex-col items-center gap-0.5 py-2 text-xs transition-colors ${
                  active ? "text-indigo-600" : "text-gray-400 hover:text-gray-600"
                }`}
              >
                <Icon className="w-5 h-5" />
                {label}
              </Link>
            )
          })}
        </div>
      </nav>
    </div>
  )
}
