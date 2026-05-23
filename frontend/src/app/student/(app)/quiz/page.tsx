"use client"

import { useCallback, useEffect, useState } from "react"
import { Brain, Check, X, RotateCcw, ChevronRight, BookOpen, ChevronLeft, Zap, Target, Flame } from "lucide-react"
import toast from "react-hot-toast"
import { chatAPI, contentAPI } from "@/lib/api"

type Difficulty = "easy" | "medium" | "hard"

interface Subject     { subject_id: string; subject_name: string }
interface ContentItem { id: string; title: string; chapter_name: string; chapter_index: number | null }
interface BookGroup   { title: string; chapters: ContentItem[] }
interface QuizQuestion {
  question:       string
  options:        string[]
  correct_answer: string
  explanation:    string
}

const DIFFICULTY_CONFIG: Record<Difficulty, { label: string; icon: React.ElementType; color: string; bg: string; ring: string }> = {
  easy:   { label: "Easy",   icon: Zap,    color: "text-emerald-700", bg: "bg-emerald-50",  ring: "ring-emerald-400" },
  medium: { label: "Medium", icon: Target, color: "text-amber-700",   bg: "bg-amber-50",    ring: "ring-amber-400"   },
  hard:   { label: "Hard",   icon: Flame,  color: "text-red-700",     bg: "bg-red-50",      ring: "ring-red-400"     },
}

function groupByBook(items: ContentItem[]): BookGroup[] {
  const map = new Map<string, ContentItem[]>()
  for (const item of items) {
    const key = item.title || "Untitled"
    if (!map.has(key)) map.set(key, [])
    map.get(key)!.push(item)
  }
  return Array.from(map.entries()).map(([title, chapters]) => ({
    title,
    chapters: chapters.sort((a, b) => (a.chapter_index ?? 999) - (b.chapter_index ?? 999)),
  }))
}

// ── Quiz runner ───────────────────────────────────────────────────────────────

function QuizRunner({
  questions,
  contentId,
  difficulty,
  chapterName,
  onReset,
}: {
  questions:   QuizQuestion[]
  contentId:   string
  difficulty:  Difficulty
  chapterName: string
  onReset:     () => void
}) {
  const [current,  setCurrent]  = useState(0)
  const [selected, setSelected] = useState<string | null>(null)
  const [results,  setResults]  = useState<boolean[]>([])
  const [done,     setDone]     = useState(false)
  const [saving,   setSaving]   = useState(false)

  const q = questions[current]

  const pick = (opt: string) => {
    if (selected) return
    setSelected(opt)
    setResults((prev) => [...prev, opt === q.correct_answer])
  }

  const next = async () => {
    if (current + 1 < questions.length) {
      setCurrent((c) => c + 1)
      setSelected(null)
    } else {
      setDone(true)
      setSaving(true)
      const allResults  = [...results, selected === q.correct_answer]
      const score       = allResults.filter(Boolean).length
      const total       = questions.length
      const wrongIdxs   = allResults.map((r, i) => r ? null : i).filter((i): i is number => i !== null)
      const weak_topics = wrongIdxs.map((i) => questions[i].question.slice(0, 60))
      try {
        await contentAPI.submitQuizResult({ content_id: contentId, score, total, weak_topics, difficulty })
      } catch { /* non-blocking */ }
      finally { setSaving(false) }
    }
  }

  if (done) {
    const score = results.filter(Boolean).length
    const pct   = Math.round((score / questions.length) * 100)
    return (
      <div className="text-center py-10">
        <div className={`w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-4 ${
          pct >= 70 ? "bg-green-100" : pct >= 50 ? "bg-amber-100" : "bg-red-100"
        }`}>
          <Brain className={`w-10 h-10 ${pct >= 70 ? "text-green-600" : pct >= 50 ? "text-amber-600" : "text-red-500"}`} />
        </div>
        <p className="text-3xl font-bold text-gray-900">{score}/{questions.length}</p>
        <p className="text-lg text-gray-500 mt-1">{pct}%</p>
        <div className="flex items-center justify-center gap-2 mt-2">
          <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${DIFFICULTY_CONFIG[difficulty].bg} ${DIFFICULTY_CONFIG[difficulty].color}`}>
            {DIFFICULTY_CONFIG[difficulty].label}
          </span>
          <span className="text-sm text-gray-500 truncate max-w-[160px]">{chapterName}</span>
        </div>
        <p className={`text-sm mt-3 font-medium ${pct >= 70 ? "text-green-600" : pct >= 50 ? "text-amber-600" : "text-red-500"}`}>
          {pct >= 70 ? "Excellent work!" : pct >= 50 ? "Keep practising!" : "Review the material and try again"}
        </p>
        {saving && <p className="text-xs text-gray-400 mt-2">Saving result…</p>}
        <div className="flex gap-3 justify-center mt-6">
          <button
            onClick={() => { setCurrent(0); setSelected(null); setResults([]); setDone(false) }}
            className="flex items-center gap-2 px-4 py-2 border border-gray-200 rounded-lg text-sm text-gray-600 hover:bg-gray-50 transition-colors"
          >
            <RotateCcw className="w-4 h-4" /> Retry
          </button>
          <button
            onClick={onReset}
            className="px-4 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 transition-colors"
          >
            Choose Another Chapter
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <span className="text-xs text-gray-400">Question {current + 1} / {questions.length}</span>
        <div className="flex gap-1.5">
          {questions.map((_, i) => (
            <span key={i} className={`w-2 h-2 rounded-full ${
              i < results.length
                ? results[i] ? "bg-green-400" : "bg-red-400"
                : i === current ? "bg-indigo-400" : "bg-gray-200"
            }`} />
          ))}
        </div>
      </div>

      <p className="text-base font-semibold text-gray-900 leading-snug">{q.question}</p>

      <div className="space-y-2">
        {q.options.map((opt) => {
          let cls = "border-gray-200 text-gray-700 hover:border-indigo-300 hover:bg-indigo-50/40"
          if (selected) {
            if (opt === q.correct_answer)        cls = "border-green-400 bg-green-50 text-green-800"
            else if (opt === selected)           cls = "border-red-400 bg-red-50 text-red-800"
            else                                 cls = "border-gray-200 text-gray-400"
          }
          return (
            <button
              key={opt}
              onClick={() => pick(opt)}
              disabled={!!selected}
              className={`w-full text-left px-4 py-3 border rounded-xl text-sm transition-colors ${cls}`}
            >
              <div className="flex items-center justify-between gap-3">
                <span>{opt}</span>
                {selected && opt === q.correct_answer && <Check className="w-4 h-4 text-green-600 shrink-0" />}
                {selected && opt === selected && opt !== q.correct_answer && <X className="w-4 h-4 text-red-500 shrink-0" />}
              </div>
            </button>
          )
        })}
      </div>

      {selected && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-3 text-sm text-blue-800">
          {q.explanation}
        </div>
      )}

      {selected && (
        <button
          onClick={next}
          className="w-full py-2.5 bg-indigo-600 text-white text-sm font-medium rounded-xl hover:bg-indigo-700 transition-colors flex items-center justify-center gap-2"
        >
          {current + 1 < questions.length
            ? <><span>Next Question</span><ChevronRight className="w-4 h-4" /></>
            : "Finish Quiz"}
        </button>
      )}
    </div>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function StudentQuizPage() {
  const [subjects,       setSubjects]       = useState<Subject[]>([])
  const [activeSubject,  setActiveSubject]  = useState<Subject | null>(null)
  const [books,          setBooks]          = useState<BookGroup[]>([])
  const [selectedBook,   setSelectedBook]   = useState<string | null>(null)
  const [selectedContent,setSelectedContent]= useState<ContentItem | null>(null)
  const [difficulty,     setDifficulty]     = useState<Difficulty>("medium")
  const [questions,      setQuestions]      = useState<QuizQuestion[] | null>(null)
  const [loadingSubs,    setLoadingSubs]    = useState(true)
  const [loadingContent, setLoadingContent] = useState(false)
  const [loadingQuiz,    setLoadingQuiz]    = useState(false)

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
    setSelectedBook(null)
    setSelectedContent(null)
    setQuestions(null)
    contentAPI.getStudentContent(activeSubject.subject_id)
      .then((r) => setBooks(groupByBook(r.data as ContentItem[])))
      .catch(() => setBooks([]))
      .finally(() => setLoadingContent(false))
  }, [activeSubject])

  useEffect(() => { loadContent() }, [loadContent])

  const reset = () => {
    setSelectedBook(null)
    setSelectedContent(null)
    setQuestions(null)
    setDifficulty("medium")
  }

  const startQuiz = async () => {
    if (!selectedContent) return
    setLoadingQuiz(true)
    setQuestions(null)
    try {
      const r  = await contentAPI.getQuiz(selectedContent.id, difficulty)
      const qs = (r.data as { questions: QuizQuestion[] }).questions
      if (!qs?.length) {
        toast.error("Quiz not ready yet. Try again shortly.")
      } else {
        setQuestions(qs)
      }
    } catch {
      toast.error("Failed to load quiz. Please try again.")
    } finally {
      setLoadingQuiz(false)
    }
  }

  const bookChapters = selectedBook ? (books.find((b) => b.title === selectedBook)?.chapters ?? []) : []

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-xl font-bold text-gray-900">Practice Quiz</h1>
        <p className="text-sm text-gray-500 mt-0.5">Test your knowledge chapter by chapter</p>
      </div>

      {/* Subject tabs */}
      {loadingSubs ? (
        <div className="flex gap-2">
          {[...Array(3)].map((_, i) => <div key={i} className="h-8 w-24 bg-gray-100 rounded-full animate-pulse" />)}
        </div>
      ) : subjects.length === 0 ? (
        <p className="text-sm text-gray-400">No subjects assigned yet.</p>
      ) : (
        <div className="flex gap-2 flex-wrap">
          {subjects.map((s) => (
            <button
              key={s.subject_id}
              onClick={() => { setActiveSubject(s); reset() }}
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

      {/* Main panel */}
      <div className="bg-white rounded-xl border border-gray-200 p-6 min-h-[300px]">

        {/* Step 1 — Book selection */}
        {!selectedBook && !loadingQuiz && (
          loadingContent ? (
            <div className="space-y-3">
              {[...Array(2)].map((_, i) => <div key={i} className="h-16 bg-gray-100 rounded-xl animate-pulse" />)}
            </div>
          ) : books.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-gray-300">
              <BookOpen className="w-10 h-10 mb-2" />
              <p className="text-sm">No books available for this subject</p>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-gray-500 mb-4">Select a book to get started:</p>
              {books.map((book) => (
                <button
                  key={book.title}
                  onClick={() => setSelectedBook(book.title)}
                  className="w-full flex items-center justify-between p-4 bg-gray-50 hover:bg-indigo-50 border border-gray-200 hover:border-indigo-300 rounded-xl text-left transition-all group"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-indigo-100 group-hover:bg-indigo-200 rounded-lg flex items-center justify-center transition-colors shrink-0">
                      <BookOpen className="w-5 h-5 text-indigo-600" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-gray-900">{book.title}</p>
                      <p className="text-xs text-gray-400">{book.chapters.length} chapter{book.chapters.length !== 1 ? "s" : ""}</p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-gray-400 group-hover:text-indigo-500 transition-colors" />
                </button>
              ))}
            </div>
          )
        )}

        {/* Step 2 — Chapter selection */}
        {selectedBook && !selectedContent && !loadingQuiz && (
          <div className="space-y-3">
            <div className="flex items-center gap-2 mb-4">
              <button onClick={() => setSelectedBook(null)} className="flex items-center gap-1 text-xs text-gray-400 hover:text-gray-600 transition-colors">
                <ChevronLeft className="w-3.5 h-3.5" /> Books
              </button>
              <span className="text-gray-300">/</span>
              <span className="text-sm font-semibold text-gray-800 truncate">{selectedBook}</span>
            </div>
            <p className="text-sm text-gray-500 mb-2">Select a chapter:</p>
            {bookChapters.map((c) => (
              <button
                key={c.id}
                onClick={() => setSelectedContent(c)}
                className="w-full flex items-center justify-between p-4 bg-gray-50 hover:bg-indigo-50 border border-gray-200 hover:border-indigo-300 rounded-xl text-left transition-all group"
              >
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 bg-indigo-100 group-hover:bg-indigo-200 rounded-lg flex items-center justify-center transition-colors shrink-0">
                    <Brain className="w-4 h-4 text-indigo-600" />
                  </div>
                  <span className="text-sm font-medium text-gray-900">{c.chapter_name}</span>
                </div>
                <ChevronRight className="w-4 h-4 text-gray-400 group-hover:text-indigo-500 transition-colors" />
              </button>
            ))}
          </div>
        )}

        {/* Step 3 — Difficulty selection */}
        {selectedContent && !questions && !loadingQuiz && (
          <div className="space-y-5">
            <div className="flex items-center gap-2">
              <button onClick={() => setSelectedContent(null)} className="flex items-center gap-1 text-xs text-gray-400 hover:text-gray-600 transition-colors">
                <ChevronLeft className="w-3.5 h-3.5" /> Chapters
              </button>
              <span className="text-gray-300">/</span>
              <span className="text-sm font-semibold text-gray-800 truncate">{selectedContent.chapter_name}</span>
            </div>

            <div>
              <p className="text-sm text-gray-600 mb-3 font-medium">Select difficulty:</p>
              <div className="grid grid-cols-3 gap-3">
                {(["easy", "medium", "hard"] as Difficulty[]).map((d) => {
                  const cfg = DIFFICULTY_CONFIG[d]
                  const Icon = cfg.icon
                  const active = difficulty === d
                  return (
                    <button
                      key={d}
                      onClick={() => setDifficulty(d)}
                      className={`flex flex-col items-center gap-2 p-4 rounded-xl border-2 transition-all ${
                        active ? `${cfg.bg} ${cfg.ring} ring-2 border-transparent` : "border-gray-200 hover:border-gray-300"
                      }`}
                    >
                      <Icon className={`w-5 h-5 ${active ? cfg.color : "text-gray-400"}`} />
                      <span className={`text-sm font-medium ${active ? cfg.color : "text-gray-500"}`}>{cfg.label}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            <button
              onClick={startQuiz}
              className="w-full py-3 bg-indigo-600 text-white font-medium rounded-xl hover:bg-indigo-700 transition-colors flex items-center justify-center gap-2"
            >
              <Brain className="w-4 h-4" />
              Start Quiz
            </button>
          </div>
        )}

        {/* Loading quiz */}
        {loadingQuiz && (
          <div className="flex flex-col items-center justify-center py-16 gap-3">
            <div className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
            <p className="text-sm text-gray-400">Loading quiz…</p>
          </div>
        )}

        {/* Step 4 — Quiz runner */}
        {selectedContent && questions && !loadingQuiz && (
          <>
            <div className="flex items-center gap-2 mb-6">
              <button onClick={reset} className="text-xs text-gray-400 hover:text-gray-600 transition-colors">← Back</button>
              <span className="text-gray-300">|</span>
              <h2 className="text-sm font-semibold text-gray-800 truncate">{selectedContent.chapter_name}</h2>
              <span className={`ml-auto px-2 py-0.5 rounded-full text-xs font-medium ${DIFFICULTY_CONFIG[difficulty].bg} ${DIFFICULTY_CONFIG[difficulty].color}`}>
                {DIFFICULTY_CONFIG[difficulty].label}
              </span>
            </div>
            <QuizRunner
              questions={questions}
              contentId={selectedContent.id}
              difficulty={difficulty}
              chapterName={selectedContent.chapter_name}
              onReset={reset}
            />
          </>
        )}
      </div>
    </div>
  )
}
