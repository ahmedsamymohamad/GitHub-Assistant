"use client";

import {
  Check,
  Edit3,
  FolderGit2,
  Loader2,
  Plus,
  StickyNote,
  Trash2,
  User,
  X,
} from "lucide-react";
import { useState } from "react";
import type { NoteTargetType, SavedNote } from "@/types";

interface NotesPanelProps {
  notes: SavedNote[];
  loading?: boolean;
  onNoteCreated: (note: SavedNote) => void;
  onNoteUpdated: (note: SavedNote) => void;
  onNoteDeleted: (id: string) => void;
  onSelectTarget: (username: string, repoName?: string | null) => void;
  activeUsername?: string | null;
}

export function NotesPanel({
  notes,
  loading = false,
  onNoteCreated,
  onNoteUpdated,
  onNoteDeleted,
  onSelectTarget,
  activeUsername,
}: NotesPanelProps) {
  const [filterType, setFilterType] = useState<"all" | NoteTargetType>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [showCreateForm, setShowCreateForm] = useState(false);

  // Create form state
  const [targetType, setTargetType] = useState<NoteTargetType>("profile");
  const [githubUsername, setGithubUsername] = useState(activeUsername ?? "");
  const [repoName, setRepoName] = useState("");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editContent, setEditContent] = useState("");
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const filteredNotes = notes.filter((note) => {
    if (filterType !== "all" && note.target_type !== filterType) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      note.github_username.toLowerCase().includes(q) ||
      (note.repo_name ?? "").toLowerCase().includes(q) ||
      note.title.toLowerCase().includes(q) ||
      note.content.toLowerCase().includes(q)
    );
  });

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      const res = await fetch("/api/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetType,
          githubUsername,
          repoName: targetType === "repo" ? repoName : null,
          title,
          content,
        }),
      });
      const data = (await res.json()) as { note?: SavedNote; error?: string };
      if (!res.ok || !data.note) {
        setFormError(data.error || "Failed to save note.");
        return;
      }
      onNoteCreated(data.note);
      setTitle("");
      setContent("");
      setRepoName("");
      setShowCreateForm(false);
    } catch {
      setFormError("Network error while saving note.");
    } finally {
      setSaving(false);
    }
  }

  async function handleUpdate(id: string) {
    if (!editContent.trim()) return;
    setUpdatingId(id);
    try {
      const res = await fetch(`/api/notes/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: editTitle, content: editContent }),
      });
      const data = (await res.json()) as { note?: SavedNote };
      if (res.ok && data.note) {
        onNoteUpdated(data.note);
        setEditingId(null);
      }
    } finally {
      setUpdatingId(null);
    }
  }

  async function handleDelete(id: string) {
    setUpdatingId(id);
    try {
      const res = await fetch(`/api/notes/${id}`, { method: "DELETE" });
      if (res.ok) {
        onNoteDeleted(id);
      }
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <aside className="rounded-2xl border border-slate-800 bg-[#0d1320] p-4 shadow-xl shadow-black/20">
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-800/80">
        <div className="flex items-center gap-2">
          <StickyNote className="h-4 w-4 text-amber-400" />
          <h2 className="text-sm font-semibold text-white">Saved Notes</h2>
          <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-300">
            {notes.length}
          </span>
        </div>

        <button
          type="button"
          onClick={() => {
            if (!showCreateForm && activeUsername && !githubUsername) {
              setGithubUsername(activeUsername);
            }
            setShowCreateForm((prev) => !prev);
          }}
          className="inline-flex items-center gap-1 rounded-lg bg-indigo-600/20 border border-indigo-500/30 px-2.5 py-1 text-xs font-medium text-indigo-300 hover:bg-indigo-600/30 transition-colors cursor-pointer"
        >
          {showCreateForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
          <span>{showCreateForm ? "Cancel" : "New Note"}</span>
        </button>
      </div>

      {showCreateForm && (
        <form
          onSubmit={handleCreate}
          className="mt-3 space-y-2.5 rounded-xl border border-slate-800 bg-[#090d16] p-3"
        >
          {formError && (
            <p className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-2.5 py-1.5 text-xs text-rose-200">
              {formError}
            </p>
          )}
          <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-slate-900 p-1">
            <button
              type="button"
              onClick={() => setTargetType("profile")}
              className={`rounded-md py-1 text-xs font-medium transition-colors cursor-pointer ${
                targetType === "profile"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Profile Note
            </button>
            <button
              type="button"
              onClick={() => setTargetType("repo")}
              className={`rounded-md py-1 text-xs font-medium transition-colors cursor-pointer ${
                targetType === "repo"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Repo Note
            </button>
          </div>

          <input
            type="text"
            required
            value={githubUsername}
            onChange={(e) => setGithubUsername(e.target.value)}
            placeholder="GitHub username (e.g. octocat)"
            className="w-full rounded-lg border border-slate-800 bg-[#0d1320] px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
          />

          {targetType === "repo" && (
            <input
              type="text"
              required
              value={repoName}
              onChange={(e) => setRepoName(e.target.value)}
              placeholder="Repository name (e.g. Hello-World)"
              className="w-full rounded-lg border border-slate-800 bg-[#0d1320] px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
            />
          )}

          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Title (optional)"
            className="w-full rounded-lg border border-slate-800 bg-[#0d1320] px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
          />

          <textarea
            required
            rows={3}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Write your note..."
            className="w-full rounded-lg border border-slate-800 bg-[#0d1320] px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
          />

          <button
            type="submit"
            disabled={saving}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50 cursor-pointer"
          >
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>Save Note</span>
          </button>
        </form>
      )}

      {/* Filter bar */}
      <div className="mt-3 space-y-2">
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Filter saved notes..."
          className="w-full rounded-lg border border-slate-800 bg-[#090d16] px-2.5 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
        />
        <div className="flex items-center gap-1 text-[11px]">
          {(["all", "profile", "repo"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setFilterType(t)}
              className={`rounded-md px-2 py-1 font-medium capitalize transition-colors cursor-pointer ${
                filterType === t
                  ? "bg-slate-800 text-white"
                  : "text-slate-400 hover:bg-slate-800/50 hover:text-slate-200"
              }`}
            >
              {t === "all" ? "All" : t === "profile" ? "Profiles" : "Repos"}
            </button>
          ))}
        </div>
      </div>

      {/* Notes list */}
      <div className="mt-3 space-y-2.5 max-h-[540px] overflow-y-auto pr-1">
        {loading ? (
          <div className="flex items-center justify-center py-8 text-xs text-slate-400">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Loading notes...
          </div>
        ) : filteredNotes.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-800 bg-[#090d16]/60 px-3 py-6 text-center text-xs text-slate-400">
            {notes.length === 0
              ? "No saved notes yet. Add notes on any GitHub profile or repository and they will appear here automatically."
              : "No notes match your filter."}
          </div>
        ) : (
          filteredNotes.map((note) => {
            const isEditing = editingId === note.id;
            const targetLabel =
              note.target_type === "repo"
                ? `${note.github_username}/${note.repo_name}`
                : `@${note.github_username}`;

            return (
              <div
                key={note.id}
                className="rounded-xl border border-slate-800/90 bg-[#090d16] p-3 transition-colors hover:border-slate-700"
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectTarget(note.github_username, note.repo_name)}
                    className="inline-flex items-center gap-1.5 rounded-md bg-slate-800/80 px-2 py-0.5 text-[11px] font-medium text-indigo-300 hover:bg-indigo-500/20 hover:text-indigo-200 transition-colors cursor-pointer text-left"
                    title="Open in Explorer"
                  >
                    {note.target_type === "repo" ? (
                      <FolderGit2 className="h-3 w-3 shrink-0" />
                    ) : (
                      <User className="h-3 w-3 shrink-0" />
                    )}
                    <span className="truncate max-w-[165px]">{targetLabel}</span>
                  </button>

                  <div className="flex items-center gap-1">
                    {!isEditing && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(note.id);
                          setEditTitle(note.title);
                          setEditContent(note.content);
                        }}
                        className="rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-slate-200 cursor-pointer"
                        title="Edit note"
                      >
                        <Edit3 className="h-3 w-3" />
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={updatingId === note.id}
                      onClick={() => handleDelete(note.id)}
                      className="rounded p-1 text-slate-500 hover:bg-rose-500/15 hover:text-rose-300 disabled:opacity-40 cursor-pointer"
                      title="Delete note"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>

                {isEditing ? (
                  <div className="mt-2 space-y-2">
                    <input
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      placeholder="Title (optional)"
                      className="w-full rounded-lg border border-slate-700 bg-[#0d1320] px-2 py-1 text-xs text-white focus:border-indigo-500 focus:outline-none"
                    />
                    <textarea
                      rows={3}
                      value={editContent}
                      onChange={(e) => setEditContent(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-[#0d1320] px-2 py-1 text-xs text-white focus:border-indigo-500 focus:outline-none"
                    />
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="rounded-md px-2 py-1 text-[11px] text-slate-400 hover:text-slate-200 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={updatingId === note.id}
                        onClick={() => handleUpdate(note.id)}
                        className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-indigo-500 cursor-pointer"
                      >
                        <Check className="h-3 w-3" />
                        Save
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    {note.title && (
                      <h3 className="mt-2 text-xs font-semibold text-slate-100">
                        {note.title}
                      </h3>
                    )}
                    <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-slate-300">
                      {note.content}
                    </p>
                    <p className="mt-2 text-[10px] text-slate-500">
                      Updated {new Date(note.updated_at).toLocaleDateString()}
                    </p>
                  </>
                )}
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
