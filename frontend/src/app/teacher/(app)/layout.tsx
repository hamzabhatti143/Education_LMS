"use client"

import { useState, useEffect } from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import {
  LayoutDashboard, GraduationCap, Users, FileUp,
  BarChart2, LogOut, Menu, X, ChevronDown,
} from "lucide-react"
import { useAuthStore } from "@/lib/auth"
import { useClassStore } from "@/lib/classStore"
import { classAPI } from "@/lib/api"

const NAV = [
  { href: "/teacher/dashboard", label: "Dashboard",      icon: LayoutDashboard },
  { href: "/teacher/classes",   label: "Classes",        icon: GraduationCap   },
  { href: "/teacher/students",  label: "Students",       icon: Users           },
  { href: "/teacher/content",   label: "Content Upload", icon: FileUp          },
  { href: "/teacher/analytics", label: "Analytics",      icon: BarChart2       },
]

interface ClassOption { id: string; name: string }

export default function TeacherLayout({ children }: { children: React.ReactNode }) {
  const pathname            = usePathname()
  const router              = useRouter()
  const { user, logout }    = useAuthStore()
  const { activeClass, setActiveClass } = useClassStore()
  const [sidebarOpen,  setSidebarOpen]  = useState(false)
  const [classes,      setClasses]      = useState<ClassOption[]>([])
  const [classOpen,    setClassOpen]    = useState(false)

  useEffect(() => {
    classAPI.getAll().then((r) => {
      const data = r.data as { id: string; name: string }[]
      setClasses(data)
      if (!activeClass && data.length > 0) setActiveClass(data[0])
    }).catch(() => {})
  }, [activeClass, setActiveClass])

  const handleLogout = () => { logout(); router.push("/teacher/login") }

  const SidebarContent = () => (
    <div className="flex flex-col h-full">
      <div className="px-4 py-5 border-b border-gray-100">
        <span className="text-lg font-bold text-indigo-600">EduPlatform</span>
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
                active
                  ? "bg-indigo-50 text-indigo-700"
                  : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              {label}
            </Link>
          )
        })}
      </nav>

      <div className="px-3 pb-4 border-t border-gray-100 pt-3">
        <div className="px-3 py-1 text-xs text-gray-400 mb-1 truncate">
          {user?.full_name ?? "—"}
        </div>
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
        <div
          className="fixed inset-0 bg-black/30 z-40 md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 w-64 bg-white z-50 transform transition-transform md:hidden ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <button
          className="absolute top-3 right-3 p-1 text-gray-400 hover:text-gray-600"
          onClick={() => setSidebarOpen(false)}
        >
          <X className="w-5 h-5" />
        </button>
        <SidebarContent />
      </aside>

      <div className="flex-1 md:ml-56 flex flex-col min-h-screen">
        <header className="sticky top-0 z-20 bg-white border-b border-gray-200 px-4 h-14 flex items-center gap-3">
          <button
            className="md:hidden p-1.5 rounded-lg hover:bg-gray-100"
            onClick={() => setSidebarOpen(true)}
          >
            <Menu className="w-5 h-5 text-gray-600" />
          </button>

          <div className="relative">
            <button
              onClick={() => setClassOpen((o) => !o)}
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-gray-200 text-sm hover:bg-gray-50 transition-colors"
            >
              <GraduationCap className="w-4 h-4 text-indigo-500" />
              <span className="max-w-[140px] truncate font-medium text-gray-700">
                {activeClass?.name ?? "Select class"}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-gray-400" />
            </button>

            {classOpen && (
              <div className="absolute top-full left-0 mt-1 w-52 bg-white rounded-lg border border-gray-200 shadow-lg py-1 z-50">
                {classes.length === 0 && (
                  <p className="px-3 py-2 text-xs text-gray-400">No classes yet</p>
                )}
                {classes.map((cls) => (
                  <button
                    key={cls.id}
                    onClick={() => { setActiveClass(cls); setClassOpen(false) }}
                    className={`w-full text-left px-3 py-2 text-sm hover:bg-gray-50 transition-colors ${
                      activeClass?.id === cls.id ? "text-indigo-600 font-medium" : "text-gray-700"
                    }`}
                  >
                    {cls.name}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex-1" />

          <span className="hidden sm:block text-sm text-gray-500 truncate max-w-[160px]">
            {user?.full_name}
          </span>
          <button
            onClick={handleLogout}
            className="p-1.5 rounded-lg hover:bg-red-50 text-gray-400 hover:text-red-500 transition-colors"
            title="Logout"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </header>

        {!activeClass && (
          <div className="mx-4 mt-4 px-4 py-3 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-700 flex items-center gap-2">
            <GraduationCap className="w-4 h-4 shrink-0" />
            Please select a class to continue. Go to{" "}
            <Link href="/teacher/classes" className="underline font-medium">Classes</Link>{" "}
            to create one.
          </div>
        )}

        <main className="flex-1 p-4 md:p-6">{children}</main>
      </div>
    </div>
  )
}
