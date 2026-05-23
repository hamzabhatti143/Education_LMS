"use client"

import { useEffect, useState } from "react"
import { Plus, Trash2, Users, X, Eye, EyeOff, BookOpen, Check } from "lucide-react"
import toast from "react-hot-toast"
import { teacherAPI, classAPI } from "@/lib/api"

interface Teacher {
  id: string
  full_name: string
  email: string
  created_at: string
}

interface ClassItem {
  id: string
  name: string
  assigned_teachers: { id: string; full_name: string; email: string }[]
}

function Modal({
  title,
  onClose,
  wide,
  children,
}: {
  title: string
  onClose: () => void
  wide?: boolean
  children: React.ReactNode
}) {
  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
      <div className={`bg-white rounded-2xl shadow-xl w-full ${wide ? "max-w-lg" : "max-w-md"}`}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <h3 className="font-semibold text-gray-900">{title}</h3>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-gray-100 text-gray-400 hover:text-gray-600">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  )
}

export default function AdminTeachersPage() {
  const [teachers,  setTeachers]  = useState<Teacher[]>([])
  const [loading,   setLoading]   = useState(true)

  // Add teacher modal
  const [showAdd,   setShowAdd]   = useState(false)
  const [fullName,  setFullName]  = useState("")
  const [email,     setEmail]     = useState("")
  const [password,  setPassword]  = useState("")
  const [showPass,  setShowPass]  = useState(false)
  const [saving,    setSaving]    = useState(false)

  // Manage classes modal
  const [classTarget,  setClassTarget]  = useState<Teacher | null>(null)
  const [allClasses,   setAllClasses]   = useState<ClassItem[]>([])
  const [classLoading, setClassLoading] = useState(false)
  const [toggling,     setToggling]     = useState<string | null>(null)

  const load = () => {
    setLoading(true)
    teacherAPI.getAll()
      .then((r) => setTeachers(r.data as Teacher[]))
      .finally(() => setLoading(false))
  }
  useEffect(load, [])

  const closeAdd = () => {
    setShowAdd(false); setFullName(""); setEmail(""); setPassword("")
  }

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    try {
      await teacherAPI.add({ full_name: fullName, email, password })
      toast.success(`Teacher "${fullName}" added`)
      closeAdd()
      load()
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail
      toast.error(detail ?? "Failed to add teacher")
    } finally {
      setSaving(false)
    }
  }

  const handleRemove = async (teacher: Teacher) => {
    if (!confirm(`Remove "${teacher.full_name}"? They will no longer be able to log in.`)) return
    try {
      await teacherAPI.remove(teacher.id)
      toast.success(`"${teacher.full_name}" removed`)
      setTeachers((prev) => prev.filter((t) => t.id !== teacher.id))
    } catch {
      toast.error("Failed to remove teacher")
    }
  }

  // ── Manage classes ────────────────────────────────────────────────────────────

  const openClassModal = async (teacher: Teacher) => {
    setClassTarget(teacher)
    setClassLoading(true)
    try {
      const res = await classAPI.getAll()
      setAllClasses(res.data as ClassItem[])
    } catch {
      toast.error("Could not load classes")
    } finally {
      setClassLoading(false)
    }
  }

  const closeClassModal = () => { setClassTarget(null); setAllClasses([]) }

  const isAssigned = (cls: ClassItem) =>
    cls.assigned_teachers?.some((t) => t.id === classTarget?.id) ?? false

  const toggleClass = async (cls: ClassItem) => {
    if (!classTarget) return
    setToggling(cls.id)
    try {
      if (isAssigned(cls)) {
        await classAPI.unassignTeacher(cls.id, classTarget.id)
        toast.success(`Removed from "${cls.name}"`)
      } else {
        await classAPI.assignTeacher(cls.id, classTarget.id)
        toast.success(`Assigned to "${cls.name}"`)
      }
      // Refresh class list to reflect new state
      const res = await classAPI.getAll()
      setAllClasses(res.data as ClassItem[])
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail
      toast.error(detail ?? "Failed to update class assignment")
    } finally {
      setToggling(null)
    }
  }

  return (
    <div className="max-w-4xl">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Teachers</h1>
          <p className="text-sm text-gray-500 mt-0.5">{teachers.length} teacher{teachers.length !== 1 ? "s" : ""}</p>
        </div>
        <button
          onClick={() => setShowAdd(true)}
          className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 transition-colors"
        >
          <Plus className="w-4 h-4" /> Add Teacher
        </button>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[...Array(3)].map((_, i) => <div key={i} className="h-16 bg-gray-100 rounded-xl animate-pulse" />)}
        </div>
      ) : teachers.length === 0 ? (
        <div className="text-center py-16 text-gray-400">
          <Users className="w-10 h-10 mx-auto mb-3 opacity-40" />
          <p className="font-medium">No teachers yet</p>
          <p className="text-sm mt-1">Click &ldquo;Add Teacher&rdquo; to get started</p>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-gray-200 divide-y divide-gray-50">
          {teachers.map((t) => (
            <div key={t.id} className="flex items-center gap-4 px-5 py-4 hover:bg-gray-50 transition-colors">
              <div className="w-10 h-10 rounded-full bg-indigo-100 flex items-center justify-center shrink-0">
                <span className="text-sm font-bold text-indigo-600">{t.full_name.charAt(0).toUpperCase()}</span>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-gray-900">{t.full_name}</p>
                <p className="text-xs text-gray-500">{t.email}</p>
              </div>
              <p className="hidden sm:block text-xs text-gray-400">
                Joined {new Date(t.created_at).toLocaleDateString()}
              </p>
              <button
                onClick={() => openClassModal(t)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-indigo-600 border border-indigo-200 hover:bg-indigo-50 transition-colors"
                title="Manage class access"
              >
                <BookOpen className="w-3.5 h-3.5" /> Classes
              </button>
              <button
                onClick={() => handleRemove(t)}
                className="p-1.5 rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-50 transition-colors"
                title="Remove teacher"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* ── Add teacher modal ─────────────────────────────────────────── */}
      {showAdd && (
        <Modal title="Add Teacher" onClose={closeAdd}>
          <form onSubmit={handleAdd} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Full Name</label>
              <input
                autoFocus
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Ali Hassan"
                className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="teacher@school.edu"
                className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Password</label>
              <div className="relative">
                <input
                  type={showPass ? "text" : "password"}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((s) => !s)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <p className="text-xs text-gray-400 mt-1">Share this password with the teacher so they can log in.</p>
            </div>
            <div className="flex gap-2 justify-end pt-1">
              <button type="button" onClick={closeAdd} className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-lg">
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || !fullName.trim() || !email.trim() || !password.trim()}
                className="px-4 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 disabled:opacity-60 transition-colors"
              >
                {saving ? "Adding…" : "Add Teacher"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* ── Manage classes modal ──────────────────────────────────────── */}
      {classTarget && (
        <Modal title={`Classes — ${classTarget.full_name}`} onClose={closeClassModal} wide>
          <p className="text-sm text-gray-500 mb-4">
            Toggle classes to grant or revoke access. Multiple teachers can share the same class,
            subjects, and content without duplication.
          </p>

          {classLoading ? (
            <div className="space-y-2">
              {[...Array(3)].map((_, i) => <div key={i} className="h-12 bg-gray-100 rounded-lg animate-pulse" />)}
            </div>
          ) : allClasses.length === 0 ? (
            <p className="text-center text-sm text-gray-400 py-8">No classes in this school yet.</p>
          ) : (
            <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
              {allClasses.map((cls) => {
                const assigned = isAssigned(cls)
                const busy     = toggling === cls.id
                return (
                  <button
                    key={cls.id}
                    onClick={() => toggleClass(cls)}
                    disabled={busy}
                    className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg border text-left transition-colors ${
                      assigned
                        ? "border-indigo-300 bg-indigo-50"
                        : "border-gray-200 hover:border-gray-300 hover:bg-gray-50"
                    } disabled:opacity-60`}
                  >
                    <div className={`w-5 h-5 rounded flex items-center justify-center shrink-0 border ${
                      assigned ? "bg-indigo-600 border-indigo-600" : "border-gray-300"
                    }`}>
                      {assigned && <Check className="w-3 h-3 text-white" />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-900">{cls.name}</p>
                      <p className="text-xs text-gray-400">
                        {cls.assigned_teachers?.length ?? 0} teacher{(cls.assigned_teachers?.length ?? 0) !== 1 ? "s" : ""} assigned
                      </p>
                    </div>
                    {busy && (
                      <svg className="animate-spin h-4 w-4 text-indigo-500" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                      </svg>
                    )}
                  </button>
                )
              })}
            </div>
          )}

          <div className="flex justify-end mt-4">
            <button onClick={closeClassModal} className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-lg">
              Done
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}
