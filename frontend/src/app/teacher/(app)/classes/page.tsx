"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Plus, Pencil, Trash2, GraduationCap, Users, BookOpen, X, Check } from "lucide-react"
import toast from "react-hot-toast"
import { classAPI } from "@/lib/api"
import { useClassStore } from "@/lib/classStore"

interface SubjectOpt { id: string; name: string }
interface ClassData {
  id:            string
  name:          string
  student_count: number
  subjects:      SubjectOpt[]
  created_at:    string
}

function Modal({ title, onClose, children }: {
  title: string; onClose: () => void; children: React.ReactNode
}) {
  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 shrink-0">
          <h3 className="font-semibold text-gray-900">{title}</h3>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-gray-100 text-gray-400 hover:text-gray-600 transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto">{children}</div>
      </div>
    </div>
  )
}

export default function TeacherClassesPage() {
  const router = useRouter()
  const { setActiveClass } = useClassStore()
  const [classes,       setClasses]       = useState<ClassData[]>([])
  const [loading,       setLoading]       = useState(true)
  const [modal,         setModal]         = useState<"create" | "edit" | null>(null)
  const [editing,       setEditing]       = useState<ClassData | null>(null)
  const [name,          setName]          = useState("")
  const [saving,        setSaving]        = useState(false)
  const [newSubject,    setNewSubject]    = useState("")
  const [addingSubject, setAddingSubject] = useState(false)

  const load = () => {
    setLoading(true)
    classAPI.getAll()
      .then((r) => setClasses(r.data as ClassData[]))
      .finally(() => setLoading(false))
  }
  useEffect(load, [])

  const openCreate = () => { setName(""); setNewSubject(""); setModal("create") }
  const openEdit   = (cls: ClassData) => { setEditing(cls); setName(cls.name); setNewSubject(""); setModal("edit") }
  const closeModal = () => { setModal(null); setEditing(null); setName(""); setNewSubject("") }

  const handleSave = async () => {
    if (!name.trim()) return
    setSaving(true)
    try {
      if (modal === "create") {
        await classAPI.create(name.trim())
        toast.success("Class created")
        closeModal()
        load()
      } else if (editing) {
        await classAPI.update(editing.id, name.trim())
        toast.success("Class updated")
        closeModal()
        load()
      }
    } catch {
      toast.error("Failed to save class")
    } finally {
      setSaving(false)
    }
  }

  const handleAddSubject = async () => {
    if (!newSubject.trim() || !editing) return
    setAddingSubject(true)
    try {
      const r = await classAPI.addSubject(editing.id, newSubject.trim())
      const updated = r.data as ClassData
      setEditing(updated)
      setClasses((prev) => prev.map((c) => c.id === updated.id ? updated : c))
      setNewSubject("")
      toast.success(`Subject "${newSubject.trim()}" added`)
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message
      toast.error(msg ?? "Failed to add subject")
    } finally {
      setAddingSubject(false)
    }
  }

  const handleRemoveSubject = async (subjectId: string, subjectName: string) => {
    if (!editing) return
    try {
      await classAPI.removeSubject(editing.id, subjectId)
      const updated = { ...editing, subjects: editing.subjects.filter((s) => s.id !== subjectId) }
      setEditing(updated)
      setClasses((prev) => prev.map((c) => c.id === updated.id ? updated : c))
      toast.success(`"${subjectName}" removed`)
    } catch {
      toast.error("Failed to remove subject")
    }
  }

  const handleDelete = async (cls: ClassData) => {
    if (!confirm(`Delete class "${cls.name}"? This cannot be undone.`)) return
    try {
      await classAPI.delete(cls.id)
      toast.success("Class deleted")
      load()
    } catch {
      toast.error("Failed to delete class")
    }
  }

  const handleCardClick = (cls: ClassData) => {
    setActiveClass({ id: cls.id, name: cls.name })
    router.push("/teacher/students")
  }

  return (
    <div className="max-w-5xl">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Classes</h1>
          <p className="text-sm text-gray-500 mt-0.5">{classes.length} class{classes.length !== 1 ? "es" : ""}</p>
        </div>
        <button
          onClick={openCreate}
          className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 transition-colors"
        >
          <Plus className="w-4 h-4" /> New Class
        </button>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="h-36 bg-gray-100 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : classes.length === 0 ? (
        <div className="text-center py-16 text-gray-400">
          <GraduationCap className="w-10 h-10 mx-auto mb-3 opacity-40" />
          <p className="font-medium">No classes yet</p>
          <p className="text-sm mt-1">Click &ldquo;New Class&rdquo; to get started</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {classes.map((cls) => (
            <div
              key={cls.id}
              className="bg-white rounded-xl border border-gray-200 p-5 hover:border-indigo-300 hover:shadow-sm transition-all cursor-pointer group"
              onClick={() => handleCardClick(cls)}
            >
              <div className="flex items-start justify-between mb-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-100 flex items-center justify-center">
                  <GraduationCap className="w-5 h-5 text-indigo-600" />
                </div>
                <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button
                    onClick={(e) => { e.stopPropagation(); openEdit(cls) }}
                    className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400 hover:text-gray-700 transition-colors"
                    title="Edit class & manage subjects"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={(e) => { e.stopPropagation(); handleDelete(cls) }}
                    className="p-1.5 rounded-lg hover:bg-red-50 text-gray-400 hover:text-red-500 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <h3 className="font-semibold text-gray-900 group-hover:text-indigo-700 transition-colors mb-2">
                {cls.name}
              </h3>

              <div className="flex items-center gap-4 text-xs text-gray-500 mb-2">
                <span className="flex items-center gap-1">
                  <Users className="w-3.5 h-3.5" /> {cls.student_count} students
                </span>
                <span className="flex items-center gap-1">
                  <BookOpen className="w-3.5 h-3.5" /> {cls.subjects.length} subjects
                </span>
              </div>

              {cls.subjects.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {cls.subjects.slice(0, 3).map((s) => (
                    <span key={s.id} className="px-1.5 py-0.5 bg-indigo-50 text-indigo-600 text-xs rounded">
                      {s.name}
                    </span>
                  ))}
                  {cls.subjects.length > 3 && (
                    <span className="px-1.5 py-0.5 bg-gray-100 text-gray-500 text-xs rounded">
                      +{cls.subjects.length - 3}
                    </span>
                  )}
                </div>
              )}

              <p className="text-xs text-gray-400 mt-2">
                {new Date(cls.created_at).toLocaleDateString()}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Create modal */}
      {modal === "create" && (
        <Modal title="New Class" onClose={closeModal}>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Class Name</label>
              <input
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleSave()}
                placeholder="e.g. Grade 10-A"
                className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <p className="text-xs text-gray-400">You can add subjects after creating the class.</p>
            <div className="flex gap-2 justify-end">
              <button onClick={closeModal} className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-lg transition-colors">
                Cancel
              </button>
              <button
                onClick={handleSave}
                disabled={saving || !name.trim()}
                className="px-4 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 disabled:opacity-60 transition-colors"
              >
                {saving ? "Creating…" : "Create"}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Edit modal — also manages subjects */}
      {modal === "edit" && editing && (
        <Modal title={`Edit: ${editing.name}`} onClose={closeModal}>
          <div className="space-y-5">
            {/* Class name */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Class Name</label>
              <div className="flex gap-2">
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Grade 10-A"
                  className="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  onClick={handleSave}
                  disabled={saving || !name.trim() || name.trim() === editing.name}
                  className="px-3 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 disabled:opacity-50 transition-colors"
                >
                  <Check className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Subject management */}
            <div>
              <p className="text-sm font-medium text-gray-700 mb-2">Subjects</p>

              {/* Existing subjects */}
              {editing.subjects.length === 0 ? (
                <p className="text-xs text-gray-400 mb-3">No subjects yet.</p>
              ) : (
                <div className="flex flex-wrap gap-2 mb-3">
                  {editing.subjects.map((s) => (
                    <div key={s.id} className="flex items-center gap-1 px-2.5 py-1 bg-indigo-50 border border-indigo-200 rounded-full">
                      <span className="text-xs text-indigo-700 font-medium">{s.name}</span>
                      <button
                        onClick={() => handleRemoveSubject(s.id, s.name)}
                        className="text-indigo-400 hover:text-red-500 ml-0.5 transition-colors"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Add subject */}
              <div className="flex gap-2">
                <input
                  value={newSubject}
                  onChange={(e) => setNewSubject(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleAddSubject()}
                  placeholder="e.g. Mathematics"
                  className="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  onClick={handleAddSubject}
                  disabled={addingSubject || !newSubject.trim()}
                  className="flex items-center gap-1 px-3 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 disabled:opacity-50 transition-colors"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="pt-1 border-t border-gray-100 flex justify-end">
              <button onClick={closeModal} className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-lg transition-colors">
                Done
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
