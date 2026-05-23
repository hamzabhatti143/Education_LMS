"use client"

import { Suspense, useCallback, useEffect, useRef, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { Send, Bot, User, Pencil } from "lucide-react"
import toast from "react-hot-toast"
import { chatAPI } from "@/lib/api"
import { useAuthStore } from "@/lib/auth"

interface Subject { subject_id: string; subject_name: string }
interface Message { role: "user" | "assistant"; content: string; timestamp: string }

// ── Lightweight markdown renderer ─────────────────────────────────────────────

function cleanLatex(s: string): string {
  // Strip LaTeX block/inline delimiters the LLM might emit
  return s
    .replace(/\\\[|\\\]/g, "")
    .replace(/\\\(|\\\)/g, "")
    .trim()
}

function renderInline(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/)
  return parts.map((p, i) => {
    if (p.startsWith("**") && p.endsWith("**")) return <strong key={i}>{p.slice(2, -2)}</strong>
    if (p.startsWith("`") && p.endsWith("`"))   return <code key={i} className="bg-gray-100 px-1 rounded text-[13px] font-mono">{p.slice(1, -1)}</code>
    return p
  })
}

type ListBuf = { items: string[]; ordered: boolean }

function Markdown({ text }: { text: string }) {
  const lines = cleanLatex(text).split("\n")
  const nodes: React.ReactNode[] = []
  let listBuf: ListBuf | null = null

  const flushList = (key: number) => {
    if (!listBuf) return
    if (listBuf.ordered) {
      nodes.push(
        <ol key={`ol-${key}`} className="list-decimal pl-5 space-y-0.5">
          {listBuf.items.map((item, j) => <li key={j}>{renderInline(item)}</li>)}
        </ol>
      )
    } else {
      nodes.push(
        <ul key={`ul-${key}`} className="list-disc pl-5 space-y-0.5">
          {listBuf.items.map((item, j) => <li key={j}>{renderInline(item)}</li>)}
        </ul>
      )
    }
    listBuf = null
  }

  lines.forEach((line, i) => {
    const trimmed = line.trim()
    if (!trimmed) { flushList(i); return }

    // Horizontal rule — used as the separator between Roman Urdu and English translation
    if (/^---+$/.test(trimmed)) {
      flushList(i)
      nodes.push(<hr key={i} className="my-3 border-gray-200" />)
      return
    }

    if (/^[-•*] /.test(trimmed)) {
      if (listBuf && listBuf.ordered) flushList(i)
      if (!listBuf) listBuf = { items: [], ordered: false }
      listBuf.items.push(trimmed.replace(/^[-•*] /, ""))
    } else if (/^\d+\. /.test(trimmed)) {
      if (listBuf && !listBuf.ordered) flushList(i)
      if (!listBuf) listBuf = { items: [], ordered: true }
      listBuf.items.push(trimmed.replace(/^\d+\. /, ""))
    } else {
      flushList(i)
      if (/^#{4,} /.test(trimmed)) {
        nodes.push(<h3 key={i} className="font-semibold text-gray-800 mt-2">{trimmed.replace(/^#{4,} /, "")}</h3>)
      } else if (/^### /.test(trimmed)) {
        nodes.push(<h3 key={i} className="font-semibold text-gray-800 mt-2">{trimmed.slice(4)}</h3>)
      } else if (/^## /.test(trimmed)) {
        nodes.push(<h2 key={i} className="font-bold text-gray-900 mt-3">{trimmed.slice(3)}</h2>)
      } else if (/^# /.test(trimmed)) {
        nodes.push(<h2 key={i} className="font-bold text-gray-900 mt-3">{trimmed.slice(2)}</h2>)
      } else {
        nodes.push(<p key={i}>{renderInline(trimmed)}</p>)
      }
    }
  })
  flushList(lines.length)
  return <div className="space-y-1.5 text-sm leading-relaxed">{nodes}</div>
}

// ── Page ──────────────────────────────────────────────────────────────────────

function ChatInner() {
  const router       = useRouter()
  const searchParams = useSearchParams()
  const { user }     = useAuthStore()

  const [subjects,   setSubjects]   = useState<Subject[]>([])
  const [messages,   setMessages]   = useState<Message[]>([])
  const [sessionId,  setSessionId]  = useState<string | null>(null)
  const [subjectId,  setSubjectId]  = useState<string | null>(null)
  const [input,      setInput]      = useState("")
  const [sending,    setSending]    = useState(false)
  const [initDone,   setInitDone]   = useState(false)
  const [editingIdx, setEditingIdx] = useState<number | null>(null)

  const bottomRef  = useRef<HTMLDivElement>(null)
  const inputRef   = useRef<HTMLInputElement>(null)

  // Scroll to bottom on new messages
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }) }, [messages, sending])

  // Load subjects
  useEffect(() => {
    chatAPI.getSubjects().then((r) => {
      const subs = r.data as Subject[]
      setSubjects(subs)
    }).catch(() => {})
  }, [])

  // Initialise session from URL or create new
  const initSession = useCallback(async (sid: string | null, subId: string | null) => {
    if (initDone) return
    setInitDone(true)
    try {
      if (sid) {
        // Restore existing session
        const res     = await chatAPI.getSession(sid)
        const session = res.data as { session_id: string; messages: Message[] }
        setSessionId(session.session_id)
        setMessages(session.messages ?? [])
      } else {
        // Create new session
        const res     = await chatAPI.newSession(subId ?? undefined)
        const session = res.data as { session_id: string }
        setSessionId(session.session_id)
        router.replace(`/student/chat?session=${session.session_id}${subId ? `&subject=${subId}` : ""}`, { scroll: false })
      }
    } catch {
      toast.error("Could not start session")
    }
  }, [initDone, router])

  useEffect(() => {
    const sid   = searchParams.get("session")
    const subId = searchParams.get("subject")
    if (subId) setSubjectId(subId)
    initSession(sid, subId)
  }, [searchParams, initSession])

  const switchSubject = async (subId: string) => {
    setSubjectId(subId)
    setMessages([])
    setInitDone(false)
    setSessionId(null)
    const res     = await chatAPI.newSession(subId)
    const session = res.data as { session_id: string }
    setSessionId(session.session_id)
    router.replace(`/student/chat?session=${session.session_id}&subject=${subId}`, { scroll: false })
    setInitDone(true)
  }

  const sendMessage = async () => {
    if (!input.trim() || sending || !sessionId) return
    const text = input.trim()
    setInput("")
    setSending(true)

    const userMsg: Message = { role: "user", content: text, timestamp: new Date().toISOString() }
    setMessages((prev) => [...prev, userMsg])

    try {
      const res  = await chatAPI.sendMessage({ message: text, subject_id: subjectId ?? undefined, session_id: sessionId })
      const data = res.data as { reply: string; session_id: string }
      const aiMsg: Message = { role: "assistant", content: data.reply, timestamp: new Date().toISOString() }
      setMessages((prev) => [...prev, aiMsg])
    } catch {
      toast.error("Failed to send. Please try again.")
      setMessages((prev) => prev.slice(0, -1)) // remove optimistic user msg
      setInput(text)
    } finally {
      setSending(false)
      inputRef.current?.focus()
    }
  }

  const handleKey = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage() }
  }

  // Load a past user message back into the input for editing.
  // Removes that message and everything after it so the conversation rewinds.
  const editMessage = (idx: number) => {
    const msg = messages[idx]
    if (!msg || msg.role !== "user") return
    setInput(msg.content)
    setMessages((prev) => prev.slice(0, idx))
    setEditingIdx(null)
    setTimeout(() => inputRef.current?.focus(), 0)
  }

  return (
    <div className="flex flex-col" style={{ height: "calc(100vh - 120px)" }}>
      {/* Subject chips */}
      {subjects.length > 0 && (
        <div className="flex gap-2 flex-wrap pb-3 shrink-0">
          {subjects.map((s) => (
            <button
              key={s.subject_id}
              onClick={() => switchSubject(s.subject_id)}
              className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                subjectId === s.subject_id
                  ? "bg-indigo-600 text-white"
                  : "bg-gray-100 text-gray-600 hover:bg-indigo-50 hover:text-indigo-600"
              }`}
            >
              {s.subject_name}
            </button>
          ))}
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 overflow-y-auto space-y-4 pr-1">
        {messages.length === 0 && !sending && (
          <div className="flex flex-col items-center justify-center h-full text-gray-400 select-none">
            <div className="w-14 h-14 bg-indigo-100 rounded-2xl flex items-center justify-center mb-3">
              <Bot className="w-7 h-7 text-indigo-600" />
            </div>
            <p className="font-medium text-gray-600">Hi, I&apos;m EduBot!</p>
            <p className="text-sm mt-1">Ask me anything about your subjects.</p>
          </div>
        )}

        {messages.map((msg, i) => (
          <div key={i} className={`flex items-end gap-2 ${msg.role === "user" ? "flex-row-reverse" : "flex-row"}`}>
            {msg.role === "assistant" && (
              <div className="w-7 h-7 rounded-full bg-indigo-100 flex items-center justify-center shrink-0 mb-1">
                <Bot className="w-4 h-4 text-indigo-600" />
              </div>
            )}
            {msg.role === "user" && (
              <div className="w-7 h-7 rounded-full bg-gray-200 flex items-center justify-center shrink-0 mb-1">
                <User className="w-4 h-4 text-gray-600" />
              </div>
            )}

            <div className={`group relative max-w-[75%] ${msg.role === "user" ? "flex flex-col items-end gap-1" : ""}`}>
              <div className={`rounded-2xl px-4 py-2.5 ${
                msg.role === "user"
                  ? "bg-indigo-600 text-white rounded-br-sm"
                  : "bg-white border border-gray-200 text-gray-800 rounded-bl-sm"
              }`}>
                {msg.role === "assistant" ? (
                  <Markdown text={msg.content} />
                ) : (
                  <p className="text-sm leading-relaxed">{msg.content}</p>
                )}
              </div>

              {/* Edit button — only on user messages, shown on hover */}
              {msg.role === "user" && !sending && (
                <button
                  onClick={() => editMessage(i)}
                  title="Edit message"
                  className="opacity-0 group-hover:opacity-100 flex items-center gap-1 text-xs text-gray-400 hover:text-indigo-500 transition-opacity px-1"
                >
                  <Pencil className="w-3 h-3" /> Edit
                </button>
              )}
            </div>
          </div>
        ))}

        {/* Typing indicator */}
        {sending && (
          <div className="flex items-end gap-2">
            <div className="w-7 h-7 rounded-full bg-indigo-100 flex items-center justify-center shrink-0 mb-1">
              <Bot className="w-4 h-4 text-indigo-600" />
            </div>
            <div className="bg-white border border-gray-200 rounded-2xl rounded-bl-sm px-4 py-3">
              <div className="flex gap-1">
                {[0, 1, 2].map((n) => (
                  <span key={n} className="w-1.5 h-1.5 bg-indigo-400 rounded-full animate-bounce"
                    style={{ animationDelay: `${n * 0.15}s` }} />
                ))}
              </div>
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Input bar */}
      <div className="shrink-0 pt-3 border-t border-gray-100">
        {input && messages.length > 0 && messages[messages.length - 1]?.role === "user" && (
          <p className="text-xs text-indigo-500 mb-1.5 flex items-center gap-1">
            <Pencil className="w-3 h-3" /> Editing message — press Enter to resend
          </p>
        )}
        <div className="flex gap-2">
          <input
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKey}
            disabled={sending || !sessionId}
            placeholder={sessionId ? "Ask EduBot anything…" : "Starting session…"}
            className="flex-1 px-4 py-2.5 border border-gray-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-gray-50 disabled:text-gray-400"
          />
          <button
            onClick={sendMessage}
            disabled={sending || !input.trim() || !sessionId}
            className="px-4 py-2.5 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 disabled:opacity-50 transition-colors"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  )
}

export default function StudentChatPage() {
  return (
    <Suspense fallback={
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
      </div>
    }>
      <ChatInner />
    </Suspense>
  )
}
