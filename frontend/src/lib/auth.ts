import { create } from "zustand"
import { authAPI } from "./api"
import { saveToken, clearTokens, getToken, redirectByRole } from "./tokens"
import type { User } from "./types"

// Re-export token helpers so existing imports from "@/lib/auth" keep working
export { saveToken, clearTokens, getToken, redirectByRole }

// ── Zustand store ─────────────────────────────────────────────────────────────

interface AuthState {
  user:      User | null
  token:     string | null
  isLoading: boolean
  login:      (email: string, password: string) => Promise<void>
  logout:     () => void
  initialize: () => Promise<void>
}

export const useAuthStore = create<AuthState>((set) => ({
  user:      null,
  token:     null,
  isLoading: false,

  login: async (email, password) => {
    set({ isLoading: true })
    try {
      const res  = await authAPI.login(email, password)
      const data = res.data as { access_token: string; role: string }
      saveToken(data.access_token, data.role)
      set({ token: data.access_token })
      const meRes = await authAPI.me()
      set({ user: meRes.data as User })
    } finally {
      set({ isLoading: false })
    }
  },

  logout: () => {
    clearTokens()
    set({ user: null, token: null })
  },

  initialize: async () => {
    const token = getToken()
    if (!token) return
    set({ isLoading: true, token })
    try {
      const res = await authAPI.me()
      set({ user: res.data as User })
    } catch {
      clearTokens()
      set({ user: null, token: null })
    } finally {
      set({ isLoading: false })
    }
  },
}))
