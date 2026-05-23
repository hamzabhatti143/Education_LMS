"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { useDropzone } from "react-dropzone"
import { Upload, UserPlus, Download, X, Check, ChevronRight } from "lucide-react"
import toast from "react-hot-toast"
import { studentAPI, classAPI } from "@/lib/api"
import { useClassStore } from "@/lib/classStore"

interface StudentRow {
  student_id:  string
  user_id:     string
  full_name:   string
  email:       string
  roll_number: string
  status:      "pending" | "assigned"
  subjects:    { id: string; name: string }[]
}

interface SubjectOpt { id: string; name: string }

// ── Subject panel ─────────────────────────────────────────────────────────────

function SubjectPanel({
  student, subjects, onClose, onSaved,
}: {
  student: StudentRow
  subjects: SubjectOpt[]
  onClose: () => void
  onSaved: () => void
}) {
  const [selected, setSelected] = useState<Set<string>>(
    new Set(student.subjects.map((s) => s.id))
  )
  const [saving, setSaving] = useState(false)

  const toggle = (id: string) =>
    setSelected((prev) => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n })

  const save = async () => {
    setSaving(true)
    try {
      await studentAPI.assignSubjects(student.user_id, Array.from(selected))
      toast.success("Subjects updated")
      onSaved()
      onClose()
    } catch { toast.error("Failed to update subjects") }
    finally { setSaving(false) }
  }

  return (
    <div className="fixed inset-0 z-50 flex">
      <div className="flex-1 bg-black/30" onClick={onClose} />
      <div className="w-80 bg-white h-full shadow-xl flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b">
          <div>
            <p className="font-semibold text-gray-900 text-sm">{student.full_name}</p>
            <p className="text-xs text-gray-400">{student.roll_number}</p>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-gray-100 text-gray-400">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">
          <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-3">Assign Subjects</p>
          {subjects.length === 0 && (
            <p className="text-sm text-gray-400">No subjects in this class yet.</p>
          )}
          <div className="space-y-2">
            {subjects.map((s) => (
              <label key={s.id} className="flex items-center gap-3 cursor-pointer group">
                <div className={`w-5 h-5 rounded border-2 flex items-center justify-center transition-colors ${
                  selected.has(s.id) ? "bg-indigo-600 border-indigo-600" : "border-gray-300 group-hover:border-indigo-400"
                }`} onClick={() => toggle(s.id)}>
                  {selected.has(s.id) && <Check className="w-3 h-3 text-white" />}
                </div>
                <span className="text-sm text-gray-700">{s.name}</span>
              </label>
            ))}
          </div>
        </div>
        <div className="px-5 pb-5 border-t pt-4">
          <button
            onClick={save}
            disabled={saving}
            className="w-full py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 disabled:opacity-60 transition-colors"
          >
            {saving ? "Saving…" : "Save Changes"}
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Excel dropzone ─────────────────────────────────────────────────────────────

function BulkUpload({ classId, onDone }: { classId: string; onDone: () => void }) {
  const [file,      setFile]      = useState<File | null>(null)
  const [uploading, setUploading] = useState(false)
  const [result,    setResult]    = useState<{ created: number; failed: number } | null>(null)

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    accept: { "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"],
              "application/vnd.ms-excel": [".xls"],
              "text/csv": [".csv"] },
    maxFiles: 1,
    onDrop: (files) => { setFile(files[0]); setResult(null) },
  })

  const upload = async () => {
    if (!file) return
    setUploading(true)
    try {
      const res  = await studentAPI.bulkUpload(file, classId)
      const data = res.data as { created: number; failed: number }
      setResult(data)
      toast.success(`${data.created} students added`)
      onDone()
    } catch { toast.error("Upload failed") }
    finally { setUploading(false) }
  }

  return (
    <div className="space-y-4">
      <div
        {...getRootProps()}
        className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-colors ${
          isDragActive ? "border-indigo-400 bg-indigo-50" : "border-gray-200 hover:border-indigo-300 hover:bg-gray-50"
        }`}
      >
        <input {...getInputProps()} />
        <Upload className="w-8 h-8 text-gray-300 mx-auto mb-2" />
        {file ? (
          <p className="text-sm font-medium text-gray-700">{file.name}</p>
        ) : (
          <>
            <p className="text-sm text-gray-500">Drop an Excel or CSV file here</p>
            <p className="text-xs text-gray-400 mt-1">Columns: full_name, roll_no (class_id optional)</p>
          </>
        )}
      </div>
      {file && (
        <button
          onClick={upload}
          disabled={uploading}
          className="w-full py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 disabled:opacity-60 transition-colors"
        >
          {uploading ? "Uploading…" : "Upload & Create Accounts"}
        </button>
      )}
      {result && (
        <div className="text-sm text-gray-600 bg-gray-50 rounded-lg px-4 py-3">
          ✓ {result.created} created · {result.failed} failed
        </div>
      )}
    </div>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function TeacherStudentsPage() {
  const { activeClass } = useClassStore()
  const [students,  setStudents]  = useState<StudentRow[]>([])
  const [subjects,  setSubjects]  = useState<SubjectOpt[]>([])
  const [loading,   setLoading]   = useState(false)
  const [addTab,    setAddTab]    = useState<"manual" | "bulk">("manual")
  const [panel,     setPanel]     = useState<StudentRow | null>(null)
  const [form,      setForm]      = useState({ full_name: "", roll_no: "" })
  const [submitting,setSubmitting]= useState(false)

  const load = useCallback(() => {
    if (!activeClass) return
    setLoading(true)
    Promise.all([
      studentAPI.getByClass(activeClass.id),
      classAPI.get(activeClass.id),
    ]).then(([stuRes, clsRes]) => {
      setStudents(stuRes.data as StudentRow[])
      const cls = clsRes.data as { subjects: SubjectOpt[] }
      setSubjects(cls.subjects ?? [])
    }).finally(() => setLoading(false))
  }, [activeClass])

  useEffect(() => { load() }, [load])

  const handleAddManual = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeClass) return
    setSubmitting(true)
    try {
      await studentAPI.addSingle({ ...form, class_id: activeClass.id })
      toast.success("Student added")
      setForm({ full_name: "", roll_no: "" })
      load()
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string; detail?: string } } })
        ?.response?.data?.detail ?? "Failed to add student"
      toast.error(msg)
    } finally { setSubmitting(false) }
  }

  const handleApplyAll = async () => {
    if (!activeClass || subjects.length === 0) return
    if (!confirm("Apply all subjects to every student in this class?")) return
    try {
      await studentAPI.applyAll(activeClass.id, subjects.map((s) => s.id))
      toast.success("Subjects applied to all students")
      load()
    } catch { toast.error("Failed to apply subjects") }
  }

  const downloadCredentials = async () => {
    if (!activeClass) return
    try {
      const res  = await studentAPI.getCredentials(activeClass.id)
      const data = res.data as { credentials: { full_name: string; email: string; initial_password: string }[] }
      const csv  = ["Name,Email,Password",
        ...data.credentials.map((c) => `"${c.full_name}","${c.email}","${c.initial_password}"`)
      ].join("\n")
      const blob = new Blob([csv], { type: "text/csv" })
      const url  = URL.createObjectURL(blob)
      const a    = document.createElement("a"); a.href = url
      a.download = `${activeClass.name}-credentials.csv`; a.click()
      URL.revokeObjectURL(url)
    } catch { toast.error("Failed to download credentials") }
  }

  if (!activeClass) {
    return (
      <div className="flex flex-col items-center justify-center h-64 text-gray-400">
        <p className="font-medium">No class selected</p>
        <p className="text-sm mt-1">Use the class selector in the top bar</p>
      </div>
    )
  }

  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Students</h1>
          <p className="text-sm text-gray-500 mt-0.5">{activeClass.name}</p>
        </div>
        <button
          onClick={downloadCredentials}
          className="flex items-center gap-2 px-3 py-2 border border-gray-200 text-sm text-gray-600 rounded-lg hover:bg-gray-50 transition-colors"
        >
          <Download className="w-4 h-4" /> Credentials
        </button>
      </div>

      {/* Add Students */}
      <div className="bg-white rounded-xl border border-gray-200">
        <div className="flex border-b border-gray-100">
          {(["manual", "bulk"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setAddTab(t)}
              className={`flex items-center gap-2 px-5 py-3 text-sm font-medium border-b-2 transition-colors ${
                addTab === t ? "border-indigo-600 text-indigo-600" : "border-transparent text-gray-500 hover:text-gray-700"
              }`}
            >
              {t === "manual" ? <><UserPlus className="w-4 h-4" /> Add Manually</> : <><Upload className="w-4 h-4" /> Bulk Upload</>}
            </button>
          ))}
        </div>

        <div className="p-5">
          {addTab === "manual" ? (
            <form onSubmit={handleAddManual} className="flex flex-wrap gap-3">
              <input
                required
                placeholder="Full Name"
                value={form.full_name}
                onChange={(e) => setForm((f) => ({ ...f, full_name: e.target.value }))}
                className="flex-1 min-w-40 px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <input
                required
                placeholder="Roll No"
                value={form.roll_no}
                onChange={(e) => setForm((f) => ({ ...f, roll_no: e.target.value }))}
                className="w-40 px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 disabled:opacity-60 transition-colors"
              >
                {submitting ? "Adding…" : "Add Student"}
              </button>
            </form>
          ) : (
            <BulkUpload classId={activeClass.id} onDone={load} />
          )}
        </div>
      </div>

      {/* Students table */}
      <div className="bg-white rounded-xl border border-gray-200">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <h2 className="font-semibold text-gray-800">
            Students ({students.length})
          </h2>
          {subjects.length > 0 && (
            <button
              onClick={handleApplyAll}
              className="text-xs px-3 py-1.5 border border-indigo-200 text-indigo-600 rounded-lg hover:bg-indigo-50 transition-colors"
            >
              Apply All Subjects
            </button>
          )}
        </div>

        {loading ? (
          <div className="p-5 space-y-3">
            {[...Array(4)].map((_, i) => <div key={i} className="h-10 bg-gray-100 rounded-lg animate-pulse" />)}
          </div>
        ) : students.length === 0 ? (
          <p className="p-5 text-sm text-gray-400">No students yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100">
                  <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wide">Name</th>
                  <th className="px-3 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wide">Roll No</th>
                  <th className="px-3 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wide">Status</th>
                  <th className="px-3 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wide">Subjects</th>
                  <th className="px-3 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {students.map((stu) => (
                  <tr key={stu.student_id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-5 py-3">
                      <p className="font-medium text-gray-900">{stu.full_name}</p>
                      <p className="text-xs text-gray-400">{stu.email}</p>
                    </td>
                    <td className="px-3 py-3 text-gray-600 font-mono text-xs">{stu.roll_number}</td>
                    <td className="px-3 py-3">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                        stu.status === "assigned"
                          ? "bg-green-100 text-green-700"
                          : "bg-amber-100 text-amber-700"
                      }`}>
                        {stu.status}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap gap-1">
                        {stu.subjects.map((s) => (
                          <span key={s.id} className="px-1.5 py-0.5 bg-indigo-100 text-indigo-700 rounded text-xs">
                            {s.name}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <button
                        onClick={() => setPanel(stu)}
                        className="flex items-center gap-1 text-xs text-indigo-600 hover:underline"
                      >
                        Edit <ChevronRight className="w-3 h-3" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {panel && (
        <SubjectPanel
          student={panel}
          subjects={subjects}
          onClose={() => setPanel(null)}
          onSaved={load}
        />
      )}
    </div>
  )
}
