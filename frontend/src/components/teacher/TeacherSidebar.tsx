import Link from "next/link"

const NAV_ITEMS = [
  { href: "/teacher/dashboard",  label: "Dashboard" },
  { href: "/teacher/classes",    label: "Classes"   },
  { href: "/teacher/students",   label: "Students"  },
  { href: "/teacher/content",    label: "Content"   },
  { href: "/teacher/analytics",  label: "Analytics" },
]

export function TeacherSidebar() {
  return (
    <aside className="w-56 bg-white border-r min-h-screen p-4 flex flex-col gap-1">
      <p className="text-lg font-bold mb-6 text-primary-600">EduPlatform</p>
      {NAV_ITEMS.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          className="px-3 py-2 rounded-lg text-sm text-gray-700 hover:bg-gray-100 transition-colors"
        >
          {item.label}
        </Link>
      ))}
    </aside>
  )
}
