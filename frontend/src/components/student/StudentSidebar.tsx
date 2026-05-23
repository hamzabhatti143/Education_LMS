import Link from "next/link"

const NAV_ITEMS = [
  { href: "/student/dashboard", label: "Dashboard" },
  { href: "/student/chat",      label: "AI Tutor"  },
  { href: "/student/notes",     label: "Notes"     },
  { href: "/student/quiz",      label: "Quiz"      },
  { href: "/student/progress",  label: "Progress"  },
]

export function StudentSidebar() {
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
