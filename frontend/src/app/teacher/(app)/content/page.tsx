"use client"

import { useCallback, useEffect, useState } from "react"
import { useDropzone } from "react-dropzone"
import { Upload, Trash2, Eye, EyeOff, FileText, Image, File, Loader2, ChevronDown, ChevronRight, CheckCircle2, BookOpen } from "lucide-react"
import toast from "react-hot-toast"
import { contentAPI, classAPI } from "@/lib/api"
import { useClassStore } from "@/lib/classStore"

interface SubjectOpt { id: string; name: string }

interface ContentItem {
  id:            string
  title:         string
  chapter_name:  string
  chapter_index: number | null
  topic_count?:  number
  file_type:     string
  is_published:  boolean
  is_processed:  boolean
  created_at:    string
}

interface BookGroup {
  title:     string
  chapters:  ContentItem[]
  allDone:   boolean
  somePublished: boolean
  allPublished: boolean
}

const FILE_ICON: Record<string, React.ElementType> = {
  pdf:        FileText,
  docx:       FileText,
  doc:        FileText,
  jpg:        Image,
  jpeg:       Image,
  png:        Image,
  video_link: File,
}

const TYPE_COLOR: Record<string, string> = {
  pdf:        "bg-red-100 text-red-700",
  docx:       "bg-blue-100 text-blue-700",
  doc:        "bg-blue-100 text-blue-700",
  jpg:        "bg-green-100 text-green-700",
  jpeg:       "bg-green-100 text-green-700",
  png:        "bg-green-100 text-green-700",
  video_link: "bg-purple-100 text-purple-700",
}

function groupByBook(items: ContentItem[]): BookGroup[] {
  const map = new Map<string, ContentItem[]>()
  for (const item of items) {
    const key = item.title || item.chapter_name
    if (!map.has(key)) map.set(key, [])
    map.get(key)!.push(item)
  }
  return Array.from(map.entries()).map(([title, chapters]) => ({
    title,
    chapters,
    allDone:      chapters.every((c) => c.is_processed),
    somePublished: chapters.some((c) => c.is_published),
    allPublished: chapters.every((c) => c.is_published),
  }))
}

export default function TeacherContentPage() {
  const { activeClass }  = useClassStore()
  const [subjects,      setSubjects]      = useState<SubjectOpt[]>([])
  const [activeSubject, setActiveSubject] = useState<SubjectOpt | null>(null)
  const [contents,      setContents]      = useState<ContentItem[]>([])
  const [loading,       setLoading]       = useState(false)
  const [file,          setFile]          = useState<File | null>(null)
  const [bookTitle,     setBookTitle]     = useState("")
  const [chapter,       setChapter]       = useState("")
  const [uploading,     setUploading]     = useState(false)
  const [expanded,      setExpanded]      = useState<Set<string>>(new Set())

  const loadSubjects = useCallback(() => {
    if (!activeClass) return
    classAPI.get(activeClass.id).then((r) => {
      const cls = r.data as { subjects: SubjectOpt[] }
      setSubjects(cls.subjects ?? [])
      if (!activeSubject && cls.subjects?.length) setActiveSubject(cls.subjects[0])
    })
  }, [activeClass, activeSubject])

  const loadContents = useCallback(() => {
    if (!activeClass || !activeSubject) return
    setLoading(true)
    contentAPI.getBySubject(activeClass.id, activeSubject.id)
      .then((r) => {
        const items = r.data as ContentItem[]
        setContents(items)
        // auto-expand all books
        setExpanded(new Set(items.map((i) => i.title || i.chapter_name)))
      })
      .finally(() => setLoading(false))
  }, [activeClass, activeSubject])

  // Poll for processing completion every 8 seconds if any item is unprocessed
  useEffect(() => {
    const hasPending = contents.some((c) => !c.is_processed)
    if (!hasPending) return
    const timer = setInterval(loadContents, 8000)
    return () => clearInterval(timer)
  }, [contents, loadContents])

  useEffect(() => { loadSubjects() }, [loadSubjects])
  useEffect(() => { loadContents() }, [loadContents])

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    accept: {
      "application/pdf": [".pdf"],
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
      "image/jpeg": [".jpg", ".jpeg"],
      "image/png":  [".png"],
    },
    maxFiles: 1,
    onDrop:   (files) => setFile(files[0]),
  })

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!file || !activeClass || !activeSubject) return
    if (!bookTitle.trim()) {
      toast.error("Enter a book title (same name for all PDFs in one book)")
      return
    }
    setUploading(true)
    try {
      await contentAPI.upload(file, {
        class_id:     activeClass.id,
        subject_id:   activeSubject.id,
        title:        bookTitle.trim(),
        chapter_name: chapter.trim(),
      })
      toast.success("Uploaded as chapter — topics will be detected from headings")
      setFile(null)
      setChapter("")
      setTimeout(loadContents, 2000)
    } catch { toast.error("Upload failed") }
    finally { setUploading(false) }
  }

  const handleTogglePublish = async (item: ContentItem) => {
    try {
      await contentAPI.togglePublish(item.id)
      setContents((prev) =>
        prev.map((c) => c.id === item.id ? { ...c, is_published: !c.is_published } : c)
      )
    } catch { toast.error("Failed to update") }
  }

  const handlePublishBook = async (book: BookGroup, publish: boolean) => {
    if (!activeSubject) return
    try {
      await contentAPI.publishBook({ title: book.title, subject_id: activeSubject.id, publish })
      setContents((prev) =>
        prev.map((c) => (c.title || c.chapter_name) === book.title && c.is_processed
          ? { ...c, is_published: publish }
          : c
        )
      )
      toast.success(publish ? `Published all chapters of "${book.title}"` : `Unpublished "${book.title}"`)
    } catch { toast.error("Failed to update book") }
  }

  const handleDelete = async (item: ContentItem) => {
    if (!confirm(`Delete "${item.chapter_name || item.title}"?`)) return
    try {
      await contentAPI.delete(item.id)
      setContents((prev) => prev.filter((c) => c.id !== item.id))
      toast.success("Deleted")
    } catch { toast.error("Delete failed") }
  }

  const toggleExpand = (title: string) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      next.has(title) ? next.delete(title) : next.add(title)
      return next
    })
  }

  if (!activeClass) {
    return (
      <div className="flex flex-col items-center justify-center h-64 text-gray-400">
        <p className="font-medium">No class selected</p>
        <p className="text-sm mt-1">Use the class selector in the top bar</p>
      </div>
    )
  }

  const books = groupByBook(contents)

  return (
    <div className="max-w-5xl">
      <div className="mb-6">
        <h1 className="text-xl font-bold text-gray-900">Content Upload</h1>
        <p className="text-sm text-gray-500 mt-0.5">{activeClass.name}</p>
      </div>

      <div className="flex flex-col lg:flex-row gap-6">
        {/* Left: Subject tabs + upload */}
        <div className="lg:w-80 shrink-0 space-y-4">
          <div className="bg-white rounded-xl border border-gray-200 p-4">
            <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-3">Subject</p>
            {subjects.length === 0 ? (
              <p className="text-sm text-gray-400">No subjects in this class</p>
            ) : (
              <div className="flex flex-col gap-1">
                {subjects.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => setActiveSubject(s)}
                    className={`text-left px-3 py-2 rounded-lg text-sm transition-colors ${
                      activeSubject?.id === s.id
                        ? "bg-indigo-50 text-indigo-700 font-medium"
                        : "text-gray-600 hover:bg-gray-50"
                    }`}
                  >
                    {s.name}
                  </button>
                ))}
              </div>
            )}
          </div>

          {activeSubject && (
            <form onSubmit={handleUpload} className="bg-white rounded-xl border border-gray-200 p-4 space-y-4">
              <p className="text-xs font-medium text-gray-500 uppercase tracking-wide">
                Upload to {activeSubject.name}
              </p>

              <div
                {...getRootProps()}
                className={`border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-colors ${
                  isDragActive ? "border-indigo-400 bg-indigo-50" : "border-gray-200 hover:border-indigo-300 hover:bg-gray-50"
                }`}
              >
                <input {...getInputProps()} />
                <Upload className="w-6 h-6 text-gray-300 mx-auto mb-2" />
                {file ? (
                  <p className="text-xs font-medium text-gray-700 break-all">{file.name}</p>
                ) : (
                  <>
                    <p className="text-xs text-gray-500">Drop PDF, DOCX, or image</p>
                    <p className="text-xs text-gray-400 mt-0.5">or click to browse</p>
                  </>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">
                  Book Title <span className="text-red-500">*</span>
                </label>
                <input
                  value={bookTitle}
                  onChange={(e) => setBookTitle(e.target.value)}
                  placeholder="e.g. Class 9 Mathematics"
                  required
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <p className="text-xs text-gray-400 mt-1">Use the same book title for every PDF in this book.</p>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">
                  Chapter Name <span className="text-gray-400 font-normal">(optional — defaults to file name)</span>
                </label>
                <input
                  value={chapter}
                  onChange={(e) => setChapter(e.target.value)}
                  placeholder="e.g. Chapter 1 — Real Numbers"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <button
                type="submit"
                disabled={uploading || !file || !bookTitle.trim()}
                className="w-full py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 disabled:opacity-60 transition-colors"
              >
                {uploading ? "Uploading…" : "Upload"}
              </button>
            </form>
          )}
        </div>

        {/* Right: Content list grouped by book */}
        <div className="flex-1 bg-white rounded-xl border border-gray-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-100">
            <h2 className="font-semibold text-gray-800 text-sm">
              {activeSubject?.name ?? "Select a subject"} — Books & Chapters
            </h2>
          </div>

          {loading ? (
            <div className="p-5 space-y-3">
              {[...Array(3)].map((_, i) => <div key={i} className="h-14 bg-gray-100 rounded-lg animate-pulse" />)}
            </div>
          ) : !activeSubject ? (
            <p className="p-5 text-sm text-gray-400">Select a subject on the left</p>
          ) : books.length === 0 ? (
            <p className="p-5 text-sm text-gray-400">No content yet for this subject</p>
          ) : (
            <div className="divide-y divide-gray-100">
              {books.map((book) => {
                const isOpen = expanded.has(book.title)
                const isPdf  = book.chapters[0]?.file_type === "pdf"
                return (
                  <div key={book.title}>
                    {/* Book header */}
                    <div className="flex items-center gap-3 px-5 py-3 hover:bg-gray-50 transition-colors">
                      <button
                        onClick={() => toggleExpand(book.title)}
                        className="flex items-center gap-2 flex-1 min-w-0 text-left"
                      >
                        {isOpen
                          ? <ChevronDown className="w-4 h-4 text-gray-400 shrink-0" />
                          : <ChevronRight className="w-4 h-4 text-gray-400 shrink-0" />
                        }
                        <div className="w-7 h-7 rounded-md bg-indigo-50 flex items-center justify-center shrink-0">
                          <BookOpen className="w-3.5 h-3.5 text-indigo-600" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold text-gray-900 truncate">{book.title}</p>
                          <p className="text-xs text-gray-400 mt-0.5">
                            {book.chapters.length} chapter{book.chapters.length !== 1 ? "s" : ""}
                            {" · "}
                            {book.allDone ? (
                              <span className="text-emerald-600">Ready</span>
                            ) : (
                              <span className="text-amber-600 inline-flex items-center gap-1">
                                <Loader2 className="w-3 h-3 animate-spin" /> Processing…
                              </span>
                            )}
                          </p>
                        </div>
                      </button>

                      {/* Bulk publish button */}
                      {isPdf && book.allDone && (
                        <button
                          onClick={() => handlePublishBook(book, !book.allPublished)}
                          className={`shrink-0 text-xs px-3 py-1.5 rounded-lg border font-medium transition-colors ${
                            book.allPublished
                              ? "border-emerald-300 text-emerald-700 bg-emerald-50 hover:bg-emerald-100"
                              : "border-gray-300 text-gray-600 bg-white hover:bg-gray-50"
                          }`}
                        >
                          {book.allPublished ? "Unpublish All" : "Publish All"}
                        </button>
                      )}
                    </div>

                    {/* Chapter rows */}
                    {isOpen && (
                      <div className="bg-gray-50/50 border-t border-gray-100">
                        {book.chapters.map((item) => {
                          const Icon = FILE_ICON[item.file_type] ?? File
                          return (
                            <div
                              key={item.id}
                              className="flex items-center gap-3 px-5 py-2.5 pl-14 hover:bg-white/80 transition-colors border-b border-gray-100 last:border-0"
                            >
                              <div className="w-7 h-7 rounded-md bg-gray-100 flex items-center justify-center shrink-0">
                                <Icon className="w-3.5 h-3.5 text-gray-500" />
                              </div>

                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-1.5">
                                  {item.chapter_index != null && (
                                    <span className="text-xs text-gray-400 font-mono">#{item.chapter_index + 1}</span>
                                  )}
                                  <p className="text-sm text-gray-800 truncate">{item.chapter_name || item.title}</p>
                                </div>
                                <div className="flex items-center gap-2 mt-0.5">
                                  <span className={`text-xs px-1.5 py-0.5 rounded font-medium ${TYPE_COLOR[item.file_type] ?? "bg-gray-100 text-gray-600"}`}>
                                    {item.file_type}
                                  </span>
                                  {item.topic_count != null && item.topic_count > 0 && (
                                    <span className="text-xs text-gray-400">
                                      {item.topic_count} topic{item.topic_count !== 1 ? "s" : ""}
                                    </span>
                                  )}
                                  {item.is_processed ? (
                                    <span className="flex items-center gap-0.5 text-xs text-emerald-600">
                                      <CheckCircle2 className="w-3 h-3" /> Ready
                                    </span>
                                  ) : (
                                    <span className="flex items-center gap-1 text-xs text-amber-600">
                                      <Loader2 className="w-3 h-3 animate-spin" /> Processing
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  onClick={() => handleTogglePublish(item)}
                                  title={item.is_published ? "Unpublish" : "Publish"}
                                  disabled={!item.is_processed}
                                  className={`p-1.5 rounded-lg transition-colors disabled:opacity-40 ${
                                    item.is_published
                                      ? "text-green-600 hover:bg-green-50"
                                      : "text-gray-400 hover:bg-gray-100"
                                  }`}
                                >
                                  {item.is_published ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                                </button>
                                <button
                                  onClick={() => handleDelete(item)}
                                  className="p-1.5 rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-50 transition-colors"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
