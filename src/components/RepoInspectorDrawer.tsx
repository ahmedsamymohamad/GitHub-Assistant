"use client";

import {
  Bot,
  ExternalLink,
  FileCode2,
  GitCommitHorizontal,
  GitFork,
  Loader2,
  Send,
  Sparkles,
  Star,
  StickyNote,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type {
  GitHubRepo,
  RepoChatMessage,
  RepoGroundingContext,
  SavedNote,
} from "@/types";
import { MarkdownRenderer } from "./MarkdownRenderer";

interface RepoInspectorDrawerProps {
  owner: string;
  repoName: string;
  initialRepo?: GitHubRepo | null;
  initialTab?: "chat" | "data" | "notes";
  notes: SavedNote[];
  onClose: () => void;
  onNoteCreated: (note: SavedNote) => void;
  onNoteDeleted: (id: string) => void;
}

const STARTER_PROMPTS = [
  "Summarize what this repository does based on its README and structure.",
  "What tech stack, frameworks, and dependencies does this project use?",
  "Walk me through the repository file structure and key directories.",
  "What are the most recent commits focusing on?",
];

export function RepoInspectorDrawer({
  owner,
  repoName,
  initialRepo,
  initialTab = "chat",
  notes,
  onClose,
  onNoteCreated,
  onNoteDeleted,
}: RepoInspectorDrawerProps) {
  const [activeTab, setActiveTab] = useState<"chat" | "data" | "notes">(initialTab);
  const [grounding, setGrounding] = useState<RepoGroundingContext | null>(null);
  const [loadingGrounding, setLoadingGrounding] = useState(true);
  const [groundingError, setGroundingError] = useState<string | null>(null);

  // Chat state
  const [messages, setMessages] = useState<
    Array<{ id: string; role: "user" | "assistant"; content: string }>
  >([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Repo Note state
  const [noteTitle, setNoteTitle] = useState("");
  const [noteContent, setNoteContent] = useState("");
  const [savingNote, setSavingNote] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);

  const repoNotes = notes.filter(
    (n) =>
      n.target_type === "repo" &&
      n.github_username.toLowerCase() === owner.toLowerCase() &&
      (n.repo_name ?? "").toLowerCase() === repoName.toLowerCase()
  );

  useEffect(() => {
    let cancelled = false;

    async function loadRepoDataAndHistory() {
      const [repoRes, chatRes] = await Promise.allSettled([
        fetch(
          `/api/github/repo?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(
            repoName
          )}`
        ),
        fetch(
          `/api/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}/chat`
        ),
      ]);

      if (cancelled) return;

      if (repoRes.status === "fulfilled") {
        const data = (await repoRes.value.json()) as {
          context?: RepoGroundingContext;
          error?: string;
        };
        if (repoRes.value.ok && data.context) {
          setGrounding(data.context);
        } else {
          setGroundingError(data.error || "Failed to load repository grounding context.");
        }
      } else {
        setGroundingError("Network error loading repository data.");
      }
      setLoadingGrounding(false);

      if (chatRes.status === "fulfilled") {
        const chatData = (await chatRes.value.json()) as {
          messages?: RepoChatMessage[];
          error?: string;
        };
        if (chatRes.value.ok && chatData.messages) {
          setMessages(
            chatData.messages.map((m) => ({
              id: m.id,
              role: m.role,
              content: m.content,
            }))
          );
        } else if (chatData.error) {
          setChatError(chatData.error);
        }
      }
      setLoadingHistory(false);
    }

    loadRepoDataAndHistory();
    return () => {
      cancelled = true;
    };
  }, [owner, repoName]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streaming]);

  async function sendChatMessage(question: string) {
    const trimmed = question.trim();
    if (!trimmed || streaming) return;

    setChatError(null);
    setInput("");

    const userMsgId = `user-${crypto.randomUUID()}`;
    const assistantMsgId = `assistant-${crypto.randomUUID()}`;

    setMessages((prev) => [
      ...prev,
      { id: userMsgId, role: "user", content: trimmed },
      { id: assistantMsgId, role: "assistant", content: "" },
    ]);
    setStreaming(true);

    try {
      const res = await fetch(
        `/api/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}/chat`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: trimmed }),
        }
      );

      if (!res.ok || !res.body) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        setChatError(errData.error || "Failed to get AI response.");
        setMessages((prev) => prev.filter((m) => m.id !== assistantMsgId));
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        if (chunk) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId ? { ...m, content: m.content + chunk } : m
            )
          );
        }
      }
    } catch {
      setChatError("Streaming connection interrupted.");
    } finally {
      setStreaming(false);
    }
  }

  async function handleClearHistory() {
    const res = await fetch(
      `/api/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}/chat`,
      { method: "DELETE" }
    );
    if (res.ok) {
      setMessages([]);
    }
  }

  async function handleSaveRepoNote(e: React.FormEvent) {
    e.preventDefault();
    setNoteError(null);
    setSavingNote(true);
    try {
      const res = await fetch("/api/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetType: "repo",
          githubUsername: owner,
          repoName,
          title: noteTitle,
          content: noteContent,
        }),
      });
      const data = (await res.json()) as { note?: SavedNote; error?: string };
      if (!res.ok || !data.note) {
        setNoteError(data.error || "Failed to save note.");
        return;
      }
      onNoteCreated(data.note);
      setNoteTitle("");
      setNoteContent("");
    } finally {
      setSavingNote(false);
    }
  }

  const repoMeta = grounding?.repo ?? initialRepo;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-sm">
      <div className="flex h-full w-full max-w-2xl flex-col border-l border-slate-800 bg-[#0b101b] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="truncate text-base font-bold text-white">
                {owner}/{repoName}
              </h2>
              {repoMeta && (
                <a
                  href={repoMeta.html_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-slate-400 hover:text-indigo-300"
                  title="Open on GitHub"
                >
                  <ExternalLink className="h-4 w-4" />
                </a>
              )}
            </div>
            {repoMeta?.description && (
              <p className="mt-1 line-clamp-2 text-xs text-slate-400">
                {repoMeta.description}
              </p>
            )}
            {repoMeta && (
              <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-400">
                <span className="inline-flex items-center gap-1">
                  <Star className="h-3.5 w-3.5 text-amber-400" />
                  {repoMeta.stargazers_count.toLocaleString()}
                </span>
                <span className="inline-flex items-center gap-1">
                  <GitFork className="h-3.5 w-3.5 text-slate-400" />
                  {repoMeta.forks_count.toLocaleString()}
                </span>
                {repoMeta.language && (
                  <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-200">
                    {repoMeta.language}
                  </span>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-800 bg-slate-900 p-1.5 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Sub-tabs */}
        <div className="flex items-center gap-1 border-b border-slate-800 bg-[#090d16] px-5 py-2">
          <button
            type="button"
            onClick={() => setActiveTab("chat")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              activeTab === "chat"
                ? "bg-indigo-600 text-white"
                : "text-slate-400 hover:bg-slate-800 hover:text-slate-200"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>AI Repo Chat</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("data")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              activeTab === "data"
                ? "bg-indigo-600 text-white"
                : "text-slate-400 hover:bg-slate-800 hover:text-slate-200"
            }`}
          >
            <FileCode2 className="h-3.5 w-3.5" />
            <span>Repo Context</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("notes")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              activeTab === "notes"
                ? "bg-indigo-600 text-white"
                : "text-slate-400 hover:bg-slate-800 hover:text-slate-200"
            }`}
          >
            <StickyNote className="h-3.5 w-3.5" />
            <span>Notes ({repoNotes.length})</span>
          </button>
        </div>

        {/* Tab Body */}
        {activeTab === "chat" && (
          <div className="flex flex-1 flex-col overflow-hidden">
            {/* Grounding status banner */}
            <div className="flex items-center justify-between border-b border-slate-800/70 bg-slate-900/50 px-5 py-2 text-[11px] text-slate-400">
              <span>
                {loadingGrounding ? (
                  <span className="inline-flex items-center gap-1.5">
                    <Loader2 className="h-3 w-3 animate-spin text-indigo-400" />
                    Fetching live README, file tree & commits...
                  </span>
                ) : grounding ? (
                  <span className="text-emerald-400">
                    Grounded in live repo data ({grounding.fileTree.length} files,{" "}
                    {grounding.recentCommits.length} commits
                    {grounding.readme ? ", README" : ""})
                  </span>
                ) : (
                  <span className="text-rose-300">{groundingError}</span>
                )}
              </span>

              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearHistory}
                  className="inline-flex items-center gap-1 text-slate-400 hover:text-rose-300 cursor-pointer"
                >
                  <Trash2 className="h-3 w-3" />
                  Clear history
                </button>
              )}
            </div>

            {/* Messages */}
            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
              {loadingHistory ? (
                <div className="flex items-center justify-center py-12 text-xs text-slate-400">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Loading persisted conversation...
                </div>
              ) : messages.length === 0 ? (
                <div className="space-y-4 py-6">
                  <div className="rounded-xl border border-slate-800 bg-[#0d1320] p-4">
                    <div className="flex items-center gap-2 text-sm font-medium text-white">
                      <Bot className="h-4 w-4 text-indigo-400" />
                      <span>Ask anything about {repoName}</span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                      Answers are strictly grounded in this repository&apos;s live README, file
                      structure, manifest, and recent commit history. Your conversation is
                      automatically saved.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                      Try asking
                    </p>
                    <div className="grid gap-2">
                      {STARTER_PROMPTS.map((prompt) => (
                        <button
                          key={prompt}
                          type="button"
                          onClick={() => sendChatMessage(prompt)}
                          className="rounded-xl border border-slate-800 bg-[#090d16] px-3.5 py-2.5 text-left text-xs text-slate-300 hover:border-indigo-500/40 hover:bg-indigo-500/10 hover:text-white transition-colors cursor-pointer"
                        >
                          {prompt}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex ${
                      msg.role === "user" ? "justify-end" : "justify-start"
                    }`}
                  >
                    <div
                      className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm ${
                        msg.role === "user"
                          ? "bg-indigo-600 text-white"
                          : "border border-slate-800 bg-[#0d1320] text-slate-200"
                      }`}
                    >
                      {msg.role === "user" ? (
                        <p className="whitespace-pre-wrap text-sm">{msg.content}</p>
                      ) : msg.content ? (
                        <MarkdownRenderer content={msg.content} />
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-400" />
                          Thinking...
                        </span>
                      )}
                    </div>
                  </div>
                ))
              )}

              {chatError && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
                  {chatError}
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Composer */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendChatMessage(input);
              }}
              className="border-t border-slate-800 bg-[#090d16] p-4"
            >
              <div className="flex items-end gap-2">
                <textarea
                  rows={2}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      sendChatMessage(input);
                    }
                  }}
                  placeholder={`Ask about ${repoName}'s README, files, or commits...`}
                  className="flex-1 resize-none rounded-xl border border-slate-800 bg-[#0d1320] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={streaming || !input.trim()}
                  className="inline-flex h-11 items-center justify-center rounded-xl bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {streaming ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                </button>
              </div>
            </form>
          </div>
        )}

        {activeTab === "data" && (
          <div className="flex-1 space-y-5 overflow-y-auto p-5">
            {loadingGrounding ? (
              <div className="flex items-center justify-center py-12 text-xs text-slate-400">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Loading live repository data...
              </div>
            ) : groundingError ? (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-200">
                {groundingError}
              </div>
            ) : grounding ? (
              <>
                <section>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Recent Commits ({grounding.recentCommits.length})
                  </h3>
                  <div className="space-y-2">
                    {grounding.recentCommits.length === 0 ? (
                      <p className="text-xs text-slate-500">No recent commits found.</p>
                    ) : (
                      grounding.recentCommits.map((c) => (
                        <div
                          key={c.sha}
                          className="flex items-start justify-between gap-3 rounded-xl border border-slate-800 bg-[#090d16] p-3 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-medium text-slate-200">{c.message}</p>
                            <p className="mt-1 text-[11px] text-slate-400">
                              {c.author} · {c.date ? new Date(c.date).toLocaleDateString() : ""}
                            </p>
                          </div>
                          <a
                            href={c.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex shrink-0 items-center gap-1 rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-indigo-300 hover:bg-slate-700"
                          >
                            <GitCommitHorizontal className="h-3 w-3" />
                            {c.sha}
                          </a>
                        </div>
                      ))
                    )}
                  </div>
                </section>

                <section>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    File Structure ({grounding.fileTree.length}
                    {grounding.treeTruncated ? "+" : ""} entries)
                  </h3>
                  <pre className="max-h-64 overflow-y-auto rounded-xl border border-slate-800 bg-[#060910] p-3 text-xs text-slate-300">
                    {grounding.fileTree.join("\n") || "Empty repository"}
                  </pre>
                </section>

                <section>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    README
                  </h3>
                  {grounding.readme ? (
                    <div className="rounded-xl border border-slate-800 bg-[#090d16] p-4">
                      <MarkdownRenderer content={grounding.readme} />
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">No README found.</p>
                  )}
                </section>
              </>
            ) : null}
          </div>
        )}

        {activeTab === "notes" && (
          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            <form
              onSubmit={handleSaveRepoNote}
              className="space-y-3 rounded-xl border border-slate-800 bg-[#090d16] p-4"
            >
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                Add Note for {owner}/{repoName}
              </h3>
              {noteError && (
                <p className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-200">
                  {noteError}
                </p>
              )}
              <input
                type="text"
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
                placeholder="Note title (optional)"
                className="w-full rounded-lg border border-slate-800 bg-[#0d1320] px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
              />
              <textarea
                required
                rows={3}
                value={noteContent}
                onChange={(e) => setNoteContent(e.target.value)}
                placeholder="Write a note about this repository..."
                className="w-full rounded-lg border border-slate-800 bg-[#0d1320] px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={savingNote}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50 cursor-pointer"
              >
                {savingNote && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Save Repo Note
              </button>
            </form>

            <div className="space-y-2.5">
              {repoNotes.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">
                  No notes saved for this repository yet.
                </p>
              ) : (
                repoNotes.map((note) => (
                  <div
                    key={note.id}
                    className="rounded-xl border border-slate-800 bg-[#090d16] p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        {note.title && (
                          <h4 className="text-xs font-semibold text-white">{note.title}</h4>
                        )}
                        <p className="mt-1 whitespace-pre-wrap text-xs text-slate-300">
                          {note.content}
                        </p>
                        <p className="mt-2 text-[10px] text-slate-500">
                          Updated {new Date(note.updated_at).toLocaleString()}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await fetch(`/api/notes/${note.id}`, {
                            method: "DELETE",
                          });
                          if (res.ok) onNoteDeleted(note.id);
                        }}
                        className="rounded p-1 text-slate-500 hover:bg-rose-500/15 hover:text-rose-300 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
