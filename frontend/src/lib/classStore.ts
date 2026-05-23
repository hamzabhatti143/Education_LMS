import { create } from "zustand"
import { persist } from "zustand/middleware"

interface ActiveClass {
  id:   string
  name: string
}

interface ClassStore {
  activeClass: ActiveClass | null
  setActiveClass: (cls: ActiveClass | null) => void
}

export const useClassStore = create<ClassStore>()(
  persist(
    (set) => ({
      activeClass:    null,
      setActiveClass: (cls) => set({ activeClass: cls }),
    }),
    { name: "edu-active-class" }
  )
)
