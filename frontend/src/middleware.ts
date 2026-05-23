import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"

const PUBLIC_PATHS = [
  "/school/login",
  "/school/register",
  "/teacher/login",
  "/student/login",
]

const ADMIN_PATHS   = ["/admin"]
const TEACHER_PATHS = ["/teacher"]
const STUDENT_PATHS = ["/student"]

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl
  const token = request.cookies.get("edu_token")?.value
  const role  = request.cookies.get("edu_role")?.value

  // Public routes — redirect to dashboard if already logged in
  if (PUBLIC_PATHS.some((p) => pathname.startsWith(p))) {
    if (token && role) {
      let dest = "/school/login"
      if (role === "super_admin") dest = "/admin/dashboard"
      else if (role === "teacher") dest = "/teacher/dashboard"
      else if (role === "student") dest = "/student/dashboard"
      return NextResponse.redirect(new URL(dest, request.url))
    }
    return NextResponse.next()
  }

  // Not authenticated — send to role-appropriate login
  if (!token) {
    if (TEACHER_PATHS.some((p) => pathname.startsWith(p))) {
      return NextResponse.redirect(new URL("/teacher/login", request.url))
    }
    if (STUDENT_PATHS.some((p) => pathname.startsWith(p))) {
      return NextResponse.redirect(new URL("/student/login", request.url))
    }
    return NextResponse.redirect(new URL("/school/login", request.url))
  }

  // /admin/* — super_admin only
  if (ADMIN_PATHS.some((p) => pathname.startsWith(p))) {
    if (role !== "super_admin") {
      const dest = role === "student" ? "/student/dashboard" : "/teacher/dashboard"
      return NextResponse.redirect(new URL(dest, request.url))
    }
    return NextResponse.next()
  }

  // /teacher/* — teacher only
  if (TEACHER_PATHS.some((p) => pathname.startsWith(p))) {
    if (role === "super_admin") return NextResponse.redirect(new URL("/admin/dashboard", request.url))
    if (role === "student")     return NextResponse.redirect(new URL("/student/dashboard", request.url))
    return NextResponse.next()
  }

  // /student/* — student only
  if (STUDENT_PATHS.some((p) => pathname.startsWith(p))) {
    if (role !== "student") {
      const dest = role === "super_admin" ? "/admin/dashboard" : "/teacher/dashboard"
      return NextResponse.redirect(new URL(dest, request.url))
    }
    return NextResponse.next()
  }

  return NextResponse.next()
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api).*)"],
}
