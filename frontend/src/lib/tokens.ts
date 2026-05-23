import Cookies from "js-cookie"

export const TOKEN_KEY = "edu_token"
export const ROLE_KEY  = "edu_role"

export function saveToken(token: string, role: string): void {
  if (typeof window !== "undefined") {
    localStorage.setItem(TOKEN_KEY, token)
  }
  // Cookie is required so Next.js middleware can read it server-side
  Cookies.set(TOKEN_KEY, token, { expires: 7, sameSite: "strict" })
  Cookies.set(ROLE_KEY,  role,  { expires: 7, sameSite: "strict" })
}

export function getToken(): string | undefined {
  if (typeof window !== "undefined") {
    const ls = localStorage.getItem(TOKEN_KEY)
    if (ls) return ls
  }
  return Cookies.get(TOKEN_KEY)
}

export function clearTokens(): void {
  if (typeof window !== "undefined") {
    localStorage.removeItem(TOKEN_KEY)
  }
  Cookies.remove(TOKEN_KEY)
  Cookies.remove(ROLE_KEY)
}

export function redirectByRole(role: string): string {
  if (role === "student")     return "/student/dashboard"
  if (role === "super_admin") return "/admin/dashboard"
  return "/teacher/dashboard"
}
