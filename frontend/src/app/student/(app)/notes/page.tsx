"use client"

import { useCallback, useEffect, useState } from "react"
import { ChevronDown, ChevronUp, ChevronRight, BookOpen, FileText, List, HelpCircle, Brain, Check, X } from "lucide-react"
import toast from "react-hot-toast"
import { chatAPI, contentAPI } from "@/lib/api"

interface Subject     { subject_id: string; subject_name: string }
interface ContentItem { id: string; title: string; chapter_name: string; file_type: string }
interface BookGroup   { title: string; chapters: ContentItem[] }

type Format = "qa_pairs" | "key_definitions" | "short_notes" | "quiz"

interface QA   { question: string; answer: string }
interface KD   { term: string; definition: string }
interface QuizQ { question: string; options: string[]; correct_answer: string; explanation: string }

function groupByBook(items: ContentItem[]): BookGroup[] {
  const map = new Map<string, ContentItem[]>()
  for (const item of items) {
    const key = item.title || "Untitled"
    if (!map.has(key)) map.set(key, [])
    map.get(key)!.push(item)
  }
  return Array.from(map.entries()).map(([title, chapters]) => ({ title, chapters }))
}

// ── Q&A Accordion ─────────────────────────────────────────────────────────────

function QAAccordion({ items }: { items: QA[] }) {
  const [open, setOpen] = useState<number | null>(null)
  return (
    <div className="space-y-2">
      {items.map((item, i) => (
        <div key={i} className="border border-gray-200 rounded-lg overflow-hidden">
          <button
            onClick={() => setOpen(open === i ? null : i)}
            className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-gray-50 transition-colors"
          >
            <span className="text-sm font-medium text-gray-800">{item.question}</span>
            {open === i ? <ChevronUp className="w-4 h-4 text-gray-400 shrink-0" /> : <ChevronDown className="w-4 h-4 text-gray-400 shrink-0" />}
          </button>
          {open === i && (
            <div className="px-4 pb-3 text-sm text-gray-600 border-t border-gray-100 pt-3 bg-indigo-50/30">
              {item.answer}
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

// ── Short Notes ───────────────────────────────────────────────────────────────

function ShortNotes({ items }: { items: string[] }) {
  return (
    <ul className="space-y-2">
      {items.map((note, i) => (
        <li key={i} className="flex items-start gap-2 text-sm text-gray-700">
          <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-indigo-400 shrink-0" />
          {note}
        </li>
      ))}
    </ul>
  )
}

// ── Definitions table ─────────────────────────────────────────────────────────

function DefinitionsTable({ items }: { items: KD[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-gray-200">
            <th className="text-left py-2 pr-4 font-semibold text-gray-700 w-1/3">Term</th>
            <th className="text-left py-2 font-semibold text-gray-700">Definition</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {items.map((item, i) => (
            <tr key={i}>
              <td className="py-2.5 pr-4 font-medium text-indigo-700 align-top">{item.term}</td>
              <td className="py-2.5 text-gray-600">{item.definition}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// ── Practice Quiz ─────────────────────────────────────────────────────────────

function PracticeQuiz({ questions, contentId }: { questions: QuizQ[]; contentId: string }) {
  const [current,  setCurrent]  = useState(0)
  const [selected, setSelected] = useState<string | null>(null)
  const [results,  setResults]  = useState<boolean[]>([])
  const [done,     setDone]     = useState(false)

  const q = questions[current]

  const pick = (option: string) => {
    if (selected) return
    setSelected(option)
    setResults((prev) => [...prev, option === q.correct_answer])
  }

  const next = async () => {
    if (current + 1 < questions.length) {
      setCurrent((c) => c + 1)
      setSelected(null)
    } else {
      setDone(true)
      const score       = results.filter(Boolean).length + (selected === q.correct_answer ? 1 : 0)
      const total       = questions.length
      const wrongIdxs   = results.map((r, i) => r ? null : i).filter((i): i is number => i !== null)
      const weak_topics = wrongIdxs.map((i) => questions[i].question.slice(0, 60))
      try {
        await contentAPI.submitQuizResult({ content_id: contentId, score, total, weak_topics })
      } catch { /* non-blocking */ }
    }
  }

  if (done) {
    const score = results.filter(Boolean).length
    return (
      <div className="text-center py-6">
        <div className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-3 ${score / questions.length >= 0.7 ? "bg-green-100" : "bg-amber-100"}`}>
          <Brain className={`w-8 h-8 ${score / questions.length >= 0.7 ? "text-green-600" : "text-amber-600"}`} />
        </div>
        <p className="text-xl font-bold text-gray-900">{score}/{questions.length}</p>
        <p className="text-sm text-gray-500 mt-1">{score / questions.length >= 0.7 ? "Great job!" : "Keep practising!"}</p>
        <button
          onClick={() => { setCurrent(0); setSelected(null); setResults([]); setDone(false) }}
          className="mt-4 px-4 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 transition-colors"
        >
          Retry
        </button>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <span className="text-xs text-gray-400">Question {current + 1} / {questions.length}</span>
        <div className="flex gap-1">
          {questions.map((_, i) => (
            <span key={i} className={`w-2 h-2 rounded-full ${
              i < results.length ? (results[i] ? "bg-green-400" : "bg-red-400") : i === current ? "bg-indigo-400" : "bg-gray-200"
            }`} />
          ))}
        </div>
      </div>
      <p className="text-sm font-semibold text-gray-900">{q.question}</p>
      <div className="space-y-2">
        {q.options.map((opt) => {
          let cls = "border-gray-200 text-gray-700 hover:border-indigo-300 hover:bg-indigo-50/30"
          if (selected) {
            if (opt === q.correct_answer) cls = "border-green-400 bg-green-50 text-green-800"
            else if (opt === selected)    cls = "border-red-400 bg-red-50 text-red-800"
            else                          cls = "border-gray-200 text-gray-400"
          }
          return (
            <button
              key={opt}
              onClick={() => pick(opt)}
              disabled={!!selected}
              className={`w-full text-left px-4 py-2.5 border rounded-lg text-sm transition-colors ${cls}`}
            >
              <div className="flex items-center justify-between">
                <span>{opt}</span>
                {selected && opt === q.correct_answer && <Check className="w-4 h-4 text-green-600 shrink-0" />}
                {selected && opt === selected && opt !== q.correct_answer && <X className="w-4 h-4 text-red-500 shrink-0" />}
              </div>
            </button>
          )
        })}
      </div>
      {selected && (
        <div className="bg-blue-50 border border-blue-200 rounded-lg px-4 py-3 text-sm text-blue-800">
          {q.explanation}
        </div>
      )}
      {selected && (
        <button onClick={next} className="w-full py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 transition-colors">
          {current + 1 < questions.length ? "Next Question →" : "Finish Quiz"}
        </button>
      )}
    </div>
  )
}

// ── Format button config ──────────────────────────────────────────────────────

const FORMAT_BTNS: { key: Format; label: string; icon: React.ElementType }[] = [
  { key: "qa_pairs",        label: "Q&A",          icon: HelpCircle },
  { key: "short_notes",     label: "Short Notes",  icon: List       },
  { key: "key_definitions", label: "Definitions",  icon: FileText   },
  { key: "quiz",            label: "Practice Quiz",icon: Brain      },
]

// ── Page ──────────────────────────────────────────────────────────────────────

export default function StudentNotesPage() {
  const [subjects,       setSubjects]       = useState<Subject[]>([])
  const [activeSubject,  setActiveSubject]  = useState<Subject | null>(null)
  const [books,          setBooks]          = useState<BookGroup[]>([])
  const [expandedBooks,  setExpandedBooks]  = useState<Set<string>>(new Set())
  const [activeContent,  setActiveContent]  = useState<ContentItem | null>(null)
  const [activeFormat,   setActiveFormat]   = useState<Format | null>(null)
  const [formatData,     setFormatData]     = useState<unknown>(null)
  const [loadingFormat,  setLoadingFormat]  = useState(false)
  const [loadingSubs,    setLoadingSubs]    = useState(true)
  const [loadingContent, setLoadingContent] = useState(false)

  useEffect(() => {
    chatAPI.getSubjects()
      .then((r) => {
        const subs = r.data as Subject[]
        setSubjects(subs)
        if (subs.length) setActiveSubject(subs[0])
      })
      .finally(() => setLoadingSubs(false))
  }, [])

  const loadContent = useCallback(() => {
    if (!activeSubject) return
    setLoadingContent(true)
    setBooks([])
    setExpandedBooks(new Set())
    setActiveContent(null)
    setActiveFormat(null)
    setFormatData(null)
    contentAPI.getStudentContent(activeSubject.subject_id)
      .then((r) => {
        const grouped = groupByBook(r.data as ContentItem[])
        setBooks(grouped)
        // auto-expand the first book
        if (grouped.length) setExpandedBooks(new Set([grouped[0].title]))
      })
      .catch(() => setBooks([]))
      .finally(() => setLoadingContent(false))
  }, [activeSubject])

  useEffect(() => { loadContent() }, [loadContent])

  const toggleBook = (title: string) => {
    setExpandedBooks((prev) => {
      const next = new Set(prev)
      if (next.has(title)) next.delete(title)
      else next.add(title)
      return next
    })
  }

  const loadFormat = async (content: ContentItem, fmt: Format) => {
    setActiveContent(content)
    setActiveFormat(fmt)
    setFormatData(null)
    setLoadingFormat(true)
    try {
      if (fmt === "quiz") {
        const r    = await contentAPI.getQuiz(content.id)
        const data = (r.data as { questions: QuizQ[] }).questions
        setFormatData(data)
      } else {
        const r    = await contentAPI.getSummary(content.id, fmt)
        const data = (r.data as { data: unknown }).data
        setFormatData(data)
      }
    } catch {
      toast.error("Content not ready yet. Try again shortly.")
      setFormatData(null)
    } finally {
      setLoadingFormat(false)
    }
  }

  return (
    <div className="max-w-4xl space-y-4">
      <div>
        <h1 className="text-xl font-bold text-gray-900">Study Notes</h1>
        <p className="text-sm text-gray-500 mt-0.5">Browse chapters and choose your study format</p>
      </div>

      {/* Subject tabs */}
      {loadingSubs ? (
        <div className="flex gap-2">
          {[...Array(3)].map((_, i) => <div key={i} className="h-8 w-24 bg-gray-100 rounded-full animate-pulse" />)}
        </div>
      ) : (
        <div className="flex gap-2 flex-wrap">
          {subjects.map((s) => (
            <button
              key={s.subject_id}
              onClick={() => setActiveSubject(s)}
              className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors ${
                activeSubject?.subject_id === s.subject_id
                  ? "bg-indigo-600 text-white"
                  : "bg-gray-100 text-gray-600 hover:bg-indigo-50 hover:text-indigo-600"
              }`}
            >
              {s.subject_name}
            </button>
          ))}
        </div>
      )}

      <div className="flex flex-col lg:flex-row gap-4">
        {/* Book/chapter list */}
        <div className="lg:w-72 shrink-0 space-y-2">
          {loadingContent ? (
            [...Array(3)].map((_, i) => <div key={i} className="h-14 bg-gray-100 rounded-xl animate-pulse" />)
          ) : books.length === 0 ? (
            <div className="text-center py-8 text-gray-400">
              <BookOpen className="w-6 h-6 mx-auto mb-2 opacity-40" />
              <p className="text-sm">No chapters available</p>
            </div>
          ) : (
            books.map((book) => {
              const expanded = expandedBooks.has(book.title)
              return (
                <div key={book.title} className="bg-white border border-gray-200 rounded-xl overflow-hidden">
                  {/* Book header */}
                  <button
                    onClick={() => toggleBook(book.title)}
                    className="w-full flex items-center justify-between px-4 py-3 hover:bg-gray-50 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <BookOpen className="w-4 h-4 text-indigo-500 shrink-0" />
                      <span className="text-sm font-semibold text-gray-800 truncate">{book.title}</span>
                    </div>
                    {expanded
                      ? <ChevronUp className="w-4 h-4 text-gray-400 shrink-0" />
                      : <ChevronRight className="w-4 h-4 text-gray-400 shrink-0" />}
                  </button>

                  {/* Chapter list */}
                  {expanded && (
                    <div className="border-t border-gray-100 divide-y divide-gray-50">
                      {book.chapters.map((c) => (
                        <div
                          key={c.id}
                          className={`px-4 py-3 transition-colors ${
                            activeContent?.id === c.id ? "bg-indigo-50/40" : "hover:bg-gray-50/70"
                          }`}
                        >
                          <p className="text-xs font-medium text-gray-700 mb-2 truncate">{c.chapter_name}</p>
                          <div className="flex flex-wrap gap-1.5">
                            {FORMAT_BTNS.map(({ key, label, icon: Icon }) => (
                              <button
                                key={key}
                                onClick={() => loadFormat(c, key)}
                                className={`flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium transition-colors ${
                                  activeContent?.id === c.id && activeFormat === key
                                    ? "bg-indigo-600 text-white"
                                    : "bg-gray-100 text-gray-600 hover:bg-indigo-100 hover:text-indigo-700"
                                }`}
                              >
                                <Icon className="w-3 h-3" />{label}
                              </button>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )
            })
          )}
        </div>

        {/* Content panel */}
        <div className="flex-1 bg-white rounded-xl border border-gray-200 p-5 min-h-[300px]">
          {!activeContent || !activeFormat ? (
            <div className="flex flex-col items-center justify-center h-full text-gray-300 py-10">
              <BookOpen className="w-10 h-10 mb-2" />
              <p className="text-sm">Select a chapter and format</p>
            </div>
          ) : loadingFormat ? (
            <div className="flex items-center justify-center h-full py-10">
              <div className="w-7 h-7 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : !formatData ? (
            <p className="text-sm text-gray-400">No content available yet.</p>
          ) : (
            <div>
              <div className="flex items-center gap-2 mb-4 flex-wrap">
                <h2 className="font-semibold text-gray-900 text-sm">{activeContent.chapter_name}</h2>
                <span className="px-2 py-0.5 bg-indigo-100 text-indigo-700 text-xs rounded-full font-medium">
                  {FORMAT_BTNS.find((f) => f.key === activeFormat)?.label}
                </span>
              </div>
              {activeFormat === "qa_pairs"        && <QAAccordion      items={formatData as QA[]}    />}
              {activeFormat === "short_notes"      && <ShortNotes       items={formatData as string[]} />}
              {activeFormat === "key_definitions"  && <DefinitionsTable items={formatData as KD[]}    />}
              {activeFormat === "quiz"             && <PracticeQuiz     questions={formatData as QuizQ[]} contentId={activeContent.id} />}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
