"use client";

import {
  AlertCircle,
  Bot,
  Building2,
  Calendar,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  GitFork,
  Globe,
  Loader2,
  MapPin,
  Search,
  Sparkles,
  Star,
  StickyNote,
  Users,
} from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import type { GitHubRepo, GitHubUser, SavedNote } from "@/types";
import { MarkdownRenderer } from "./MarkdownRenderer";
import { NotesPanel } from "./NotesPanel";
import { RepoInspectorDrawer } from "./RepoInspectorDrawer";

interface ExplorerWorkspaceProps {
  initialNotes: SavedNote[];
  initialUsername?: string;
  initialProfile?: GitHubUser | null;
  initialRepos?: GitHubRepo[];
  initialError?: string | null;
}

const QUICK_PROFILES = ["octocat", "torvalds", "vercel", "gaearon"];
const REPOS_PER_PAGE = 20;

const LANGUAGE_COLORS: Record<string, string> = {
  TypeScript: "#3178c6",
  JavaScript: "#f1e05a",
  Python: "#3572A5",
  Go: "#00ADD8",
  Rust: "#dea584",
  Java: "#b07219",
  Ruby: "#701516",
  "C++": "#f34b7d",
  C: "#555555",
  HTML: "#e34c26",
  CSS: "#563d7c",
  Shell: "#89e051",
};

export function ExplorerWorkspace({
  initialNotes,
  initialUsername = "",
  initialProfile = null,
  initialRepos = [],
  initialError = null,
}: ExplorerWorkspaceProps) {
  const [usernameInput, setUsernameInput] = useState(initialUsername);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(initialError);
  const [profile, setProfile] = useState<GitHubUser | null>(initialProfile);
  const [repos, setRepos] = useState<GitHubRepo[]>(initialRepos);

  // Repo filters & pagination
  const [repoSearch, setRepoSearch] = useState("");
  const [languageFilter, setLanguageFilter] = useState("all");
  const [sortBy, setSortBy] = useState<"updated" | "stars" | "forks" | "name">("updated");
  const [hideForks, setHideForks] = useState(false);
  const [page, setPage] = useState(1);
  const [showAllRepos, setShowAllRepos] = useState(false);

  // AI Profile Summary state
  const [summaryText, setSummaryText] = useState("");
  const [summarizing, setSummarizing] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  // Saved Notes state (loaded immediately from Server Component)
  const [notes, setNotes] = useState<SavedNote[]>(initialNotes);

  // Quick Profile Note composer
  const [showProfileNoteForm, setShowProfileNoteForm] = useState(false);
  const [profileNoteTitle, setProfileNoteTitle] = useState("");
  const [profileNoteContent, setProfileNoteContent] = useState("");
  const [savingProfileNote, setSavingProfileNote] = useState(false);

  // Selected Repo Drawer
  const [selectedRepo, setSelectedRepo] = useState<{
    owner: string;
    repoName: string;
    repo?: GitHubRepo | null;
    tab: "chat" | "data" | "notes";
  } | null>(null);

  const loadGitHubUser = useCallback(async (targetUsername: string, openRepoName?: string | null) => {
    const clean = targetUsername.trim();
    if (!clean) return;

    setUsernameInput(clean);
    setLoadingProfile(true);
    setProfileError(null);
    setSummaryText("");
    setSummaryError(null);
    setPage(1);
    setLanguageFilter("all");
    setRepoSearch("");

    try {
      const res = await fetch(
        `/api/github/user?username=${encodeURIComponent(clean)}`
      );
      const data = (await res.json()) as {
        user?: GitHubUser;
        repos?: GitHubRepo[];
        error?: string;
      };

      if (!res.ok || !data.user) {
        setProfile(null);
        setRepos([]);
        setProfileError(data.error || "Could not load GitHub user.");
        return;
      }

      setProfile(data.user);
      setRepos(data.repos ?? []);

      if (openRepoName) {
        const matched = (data.repos ?? []).find(
          (r) => r.name.toLowerCase() === openRepoName.toLowerCase()
        );
        setSelectedRepo({
          owner: data.user.login,
          repoName: matched?.name ?? openRepoName,
          repo: matched ?? null,
          tab: "notes",
        });
      }
    } catch {
      setProfileError("Network error fetching GitHub profile.");
    } finally {
      setLoadingProfile(false);
    }
  }, []);

  async function handleSummarizeProfile() {
    if (!profile || summarizing) return;
    setSummarizing(true);
    setSummaryError(null);
    setSummaryText("");

    try {
      const res = await fetch("/api/ai/profile-summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: profile.login }),
      });

      if (!res.ok || !res.body) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        setSummaryError(errData.error || "Failed to generate AI profile summary.");
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let accumulated = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        accumulated += decoder.decode(value, { stream: true });
        setSummaryText(accumulated);
      }
    } catch {
      setSummaryError("Streaming error while generating profile summary.");
    } finally {
      setSummarizing(false);
    }
  }

  async function handleSaveProfileNote(e: React.FormEvent) {
    e.preventDefault();
    if (!profile || !profileNoteContent.trim()) return;

    setSavingProfileNote(true);
    try {
      const res = await fetch("/api/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetType: "profile",
          githubUsername: profile.login,
          title: profileNoteTitle,
          content: profileNoteContent,
        }),
      });
      const data = (await res.json()) as { note?: SavedNote };
      if (res.ok && data.note) {
        setNotes((prev) => [data.note!, ...prev]);
        setProfileNoteTitle("");
        setProfileNoteContent("");
        setShowProfileNoteForm(false);
      }
    } finally {
      setSavingProfileNote(false);
    }
  }

  const availableLanguages = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of repos) {
      if (r.language) {
        counts.set(r.language, (counts.get(r.language) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([lang]) => lang);
  }, [repos]);

  const filteredRepos = useMemo(() => {
    const q = repoSearch.trim().toLowerCase();
    const list = repos.filter((r) => {
      if (hideForks && r.fork) return false;
      if (languageFilter !== "all" && r.language !== languageFilter) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        (r.description ?? "").toLowerCase().includes(q) ||
        (r.topics ?? []).some((t) => t.toLowerCase().includes(q))
      );
    });

    list.sort((a, b) => {
      if (sortBy === "stars") return b.stargazers_count - a.stargazers_count;
      if (sortBy === "forks") return b.forks_count - a.forks_count;
      if (sortBy === "name") return a.name.localeCompare(b.name);
      return Date.parse(b.updated_at) - Date.parse(a.updated_at);
    });

    return list;
  }, [repos, repoSearch, languageFilter, sortBy, hideForks]);

  const totalPages = Math.max(1, Math.ceil(filteredRepos.length / REPOS_PER_PAGE));
  const displayedRepos = showAllRepos
    ? filteredRepos
    : filteredRepos.slice((page - 1) * REPOS_PER_PAGE, page * REPOS_PER_PAGE);

  const profileNotesCount = profile
    ? notes.filter(
        (n) =>
          n.target_type === "profile" &&
          n.github_username.toLowerCase() === profile.login.toLowerCase()
      ).length
    : 0;

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      {/* Main Search Hero */}
      <section className="rounded-2xl border border-slate-800 bg-gradient-to-br from-[#0d1322] via-[#0d1320] to-[#11192d] p-5 sm:p-6 shadow-xl shadow-black/25">
        <div className="max-w-3xl">
          <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
            GitHub Profile & Repository Explorer
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Search any GitHub username to inspect their profile, explore all repositories,
            generate an AI profile analysis, chat with AI grounded in repo data, and save notes.
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              loadGitHubUser(usernameInput);
            }}
            className="mt-4 flex flex-col gap-2.5 sm:flex-row"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={usernameInput}
                onChange={(e) => setUsernameInput(e.target.value)}
                placeholder="Enter a GitHub username (e.g. octocat)"
                aria-label="GitHub username"
                className="w-full rounded-xl border border-slate-700/80 bg-[#090d16] py-2.5 pl-10 pr-4 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>
            <button
              type="submit"
              disabled={loadingProfile || !usernameInput.trim()}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {loadingProfile ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Searching...</span>
                </>
              ) : (
                <>
                  <Search className="h-4 w-4" />
                  <span>Explore</span>
                </>
              )}
            </button>
          </form>

          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-500">Try:</span>
            {QUICK_PROFILES.map((handle) => (
              <button
                key={handle}
                type="button"
                onClick={() => loadGitHubUser(handle)}
                className="rounded-lg border border-slate-800 bg-[#090d16] px-2.5 py-1 text-slate-300 hover:border-indigo-500/40 hover:text-indigo-300 transition-colors cursor-pointer"
              >
                @{handle}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Main Content + Persistent Saved Notes Sidebar */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          {profileError && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{profileError}</span>
            </div>
          )}

          {loadingProfile && (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-800 bg-[#0d1320] py-16 text-sm text-slate-400">
              <Loader2 className="mb-3 h-7 w-7 animate-spin text-indigo-400" />
              <span>Fetching profile and repositories from GitHub API...</span>
            </div>
          )}

          {!loadingProfile && !profile && !profileError && (
            <div className="rounded-2xl border border-dashed border-slate-800 bg-[#0d1320]/60 p-10 text-center">
              <Users className="mx-auto h-9 w-9 text-slate-600" />
              <h2 className="mt-3 text-base font-semibold text-slate-200">
                Enter a GitHub username to get started
              </h2>
              <p className="mx-auto mt-1 max-w-md text-xs text-slate-400">
                Type <span className="font-mono text-indigo-300">octocat</span> above or click
                any saved note on the right to jump straight into a profile or repository.
              </p>
            </div>
          )}

          {!loadingProfile && profile && (
            <>
              {/* Profile Card */}
              <section className="rounded-2xl border border-slate-800 bg-[#0d1320] p-5 sm:p-6 shadow-xl shadow-black/20">
                <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={profile.avatar_url}
                    alt={`${profile.login} avatar`}
                    className="h-24 w-24 shrink-0 rounded-2xl border border-slate-700 object-cover"
                  />

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h2 className="text-xl font-bold text-white">
                          {profile.name || profile.login}
                        </h2>
                        <a
                          href={profile.html_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-sm text-indigo-400 hover:text-indigo-300"
                        >
                          <span>@{profile.login}</span>
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={handleSummarizeProfile}
                          disabled={summarizing}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-60 transition-colors cursor-pointer"
                        >
                          {summarizing ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Sparkles className="h-3.5 w-3.5" />
                          )}
                          <span>
                            {summarizing ? "Analyzing..." : "AI Profile Analysis"}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setShowProfileNoteForm((prev) => !prev)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer"
                        >
                          <StickyNote className="h-3.5 w-3.5 text-amber-400" />
                          <span>
                            Profile Note{profileNotesCount > 0 ? ` (${profileNotesCount})` : ""}
                          </span>
                        </button>
                      </div>
                    </div>

                    {profile.bio && (
                      <p className="mt-3 text-sm leading-relaxed text-slate-300">
                        {profile.bio}
                      </p>
                    )}

                    <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-slate-400">
                      {profile.company && (
                        <span className="inline-flex items-center gap-1">
                          <Building2 className="h-3.5 w-3.5 text-slate-500" />
                          {profile.company}
                        </span>
                      )}
                      {profile.location && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5 text-slate-500" />
                          {profile.location}
                        </span>
                      )}
                      {profile.blog && (
                        <a
                          href={
                            profile.blog.startsWith("http")
                              ? profile.blog
                              : `https://${profile.blog}`
                          }
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-indigo-400 hover:underline"
                        >
                          <Globe className="h-3.5 w-3.5" />
                          {profile.blog}
                        </a>
                      )}
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5 text-slate-500" />
                        Joined {new Date(profile.created_at).toLocaleDateString()}
                      </span>
                    </div>

                    {/* Metrics Strip */}
                    <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      <div className="rounded-xl border border-slate-800 bg-[#090d16] px-3 py-2">
                        <div className="text-[11px] text-slate-400">Repositories</div>
                        <div className="text-base font-bold text-white">
                          {profile.public_repos.toLocaleString()}
                        </div>
                      </div>
                      <div className="rounded-xl border border-slate-800 bg-[#090d16] px-3 py-2">
                        <div className="text-[11px] text-slate-400">Followers</div>
                        <div className="text-base font-bold text-white">
                          {profile.followers.toLocaleString()}
                        </div>
                      </div>
                      <div className="rounded-xl border border-slate-800 bg-[#090d16] px-3 py-2">
                        <div className="text-[11px] text-slate-400">Following</div>
                        <div className="text-base font-bold text-white">
                          {profile.following.toLocaleString()}
                        </div>
                      </div>
                      <div className="rounded-xl border border-slate-800 bg-[#090d16] px-3 py-2">
                        <div className="text-[11px] text-slate-400">Public Gists</div>
                        <div className="text-base font-bold text-white">
                          {profile.public_gists.toLocaleString()}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Inline Profile Note Composer */}
                {showProfileNoteForm && (
                  <form
                    onSubmit={handleSaveProfileNote}
                    className="mt-5 space-y-2.5 rounded-xl border border-slate-800 bg-[#090d16] p-4"
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-semibold text-amber-300">
                        Add Note for @{profile.login}
                      </h3>
                      <button
                        type="button"
                        onClick={() => setShowProfileNoteForm(false)}
                        className="text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
                      >
                        Close
                      </button>
                    </div>
                    <input
                      type="text"
                      value={profileNoteTitle}
                      onChange={(e) => setProfileNoteTitle(e.target.value)}
                      placeholder="Note title (optional)"
                      className="w-full rounded-lg border border-slate-800 bg-[#0d1320] px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
                    />
                    <textarea
                      required
                      rows={3}
                      value={profileNoteContent}
                      onChange={(e) => setProfileNoteContent(e.target.value)}
                      placeholder={`Write your thoughts on @${profile.login}...`}
                      className="w-full rounded-lg border border-slate-800 bg-[#0d1320] px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={savingProfileNote}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50 cursor-pointer"
                    >
                      {savingProfileNote && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      Save Profile Note
                    </button>
                  </form>
                )}

                {/* AI Profile Analysis Output */}
                {(summaryText || summaryError) && (
                  <div className="mt-5 rounded-xl border border-indigo-500/30 bg-[#090d16] p-4">
                    <div className="mb-2 flex items-center justify-between">
                      <div className="flex items-center gap-2 text-xs font-semibold text-indigo-300">
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>AI Profile Summary & Analysis</span>
                      </div>
                      {summarizing && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                          <Loader2 className="h-3 w-3 animate-spin" />
                          Streaming...
                        </span>
                      )}
                    </div>
                    {summaryError ? (
                      <p className="text-xs text-rose-300">{summaryError}</p>
                    ) : (
                      <MarkdownRenderer content={summaryText} />
                    )}
                  </div>
                )}
              </section>

              {/* Repositories List */}
              <section className="rounded-2xl border border-slate-800 bg-[#0d1320] p-5 sm:p-6 shadow-xl shadow-black/20">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="text-base font-bold text-white">
                      Repositories ({filteredRepos.length}
                      {filteredRepos.length !== repos.length ? ` of ${repos.length}` : ""})
                    </h2>
                    <p className="text-xs text-slate-400">
                      Click &quot;Ask AI&quot; on any repo to open a grounded streaming chat with
                      persistent history.
                    </p>
                  </div>

                  {filteredRepos.length > REPOS_PER_PAGE && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowAllRepos((prev) => !prev);
                        setPage(1);
                      }}
                      className="self-start rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
                    >
                      {showAllRepos
                        ? `Paginate (${REPOS_PER_PAGE}/page)`
                        : `Show all ${filteredRepos.length}`}
                    </button>
                  )}
                </div>

                {/* Filters */}
                <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                  <input
                    type="text"
                    value={repoSearch}
                    onChange={(e) => {
                      setRepoSearch(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Filter repositories by name, description, or topic..."
                    className="sm:col-span-5 rounded-xl border border-slate-800 bg-[#090d16] px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
                  />

                  <select
                    value={languageFilter}
                    onChange={(e) => {
                      setLanguageFilter(e.target.value);
                      setPage(1);
                    }}
                    className="sm:col-span-3 rounded-xl border border-slate-800 bg-[#090d16] px-3 py-2 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="all">All Languages</option>
                    {availableLanguages.map((lang) => (
                      <option key={lang} value={lang}>
                        {lang}
                      </option>
                    ))}
                  </select>

                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                    className="sm:col-span-2 rounded-xl border border-slate-800 bg-[#090d16] px-3 py-2 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="updated">Updated</option>
                    <option value="stars">Stars</option>
                    <option value="forks">Forks</option>
                    <option value="name">Name</option>
                  </select>

                  <label className="sm:col-span-2 flex items-center justify-center gap-1.5 rounded-xl border border-slate-800 bg-[#090d16] px-2.5 py-2 text-xs text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hideForks}
                      onChange={(e) => {
                        setHideForks(e.target.checked);
                        setPage(1);
                      }}
                      className="rounded border-slate-700 accent-indigo-500"
                    />
                    <span>No forks</span>
                  </label>
                </div>

                {/* Repo cards */}
                <div className="mt-4 space-y-3">
                  {displayedRepos.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-800 py-10 text-center text-xs text-slate-400">
                      No repositories match your current filters.
                    </div>
                  ) : (
                    displayedRepos.map((repo) => {
                      const repoNotesCount = notes.filter(
                        (n) =>
                          n.target_type === "repo" &&
                          n.github_username.toLowerCase() === profile.login.toLowerCase() &&
                          (n.repo_name ?? "").toLowerCase() === repo.name.toLowerCase()
                      ).length;

                      return (
                        <div
                          key={repo.id}
                          className="rounded-xl border border-slate-800/90 bg-[#090d16] p-4 transition-colors hover:border-slate-700"
                        >
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSelectedRepo({
                                      owner: profile.login,
                                      repoName: repo.name,
                                      repo,
                                      tab: "chat",
                                    })
                                  }
                                  className="text-sm font-semibold text-indigo-300 hover:text-indigo-200 hover:underline text-left cursor-pointer"
                                >
                                  {repo.name}
                                </button>

                                {repo.fork && (
                                  <span className="rounded-full border border-slate-700 px-2 py-0.5 text-[10px] text-slate-400">
                                    Fork
                                  </span>
                                )}
                                {repo.archived && (
                                  <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] text-amber-300">
                                    Archived
                                  </span>
                                )}
                                <a
                                  href={repo.html_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-slate-500 hover:text-slate-300"
                                  title="View on GitHub"
                                >
                                  <ExternalLink className="h-3.5 w-3.5" />
                                </a>
                              </div>

                              {repo.description && (
                                <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                                  {repo.description}
                                </p>
                              )}

                              {repo.topics && repo.topics.length > 0 && (
                                <div className="mt-2 flex flex-wrap gap-1.5">
                                  {repo.topics.slice(0, 5).map((topic) => (
                                    <span
                                      key={topic}
                                      className="rounded-md bg-indigo-500/10 px-2 py-0.5 text-[10px] font-medium text-indigo-300"
                                    >
                                      {topic}
                                    </span>
                                  ))}
                                </div>
                              )}

                              <div className="mt-3 flex flex-wrap items-center gap-4 text-[11px] text-slate-400">
                                {repo.language && (
                                  <span className="inline-flex items-center gap-1.5">
                                    <span
                                      className="h-2.5 w-2.5 rounded-full"
                                      style={{
                                        backgroundColor:
                                          LANGUAGE_COLORS[repo.language] ?? "#8b949e",
                                      }}
                                    />
                                    {repo.language}
                                  </span>
                                )}
                                <span className="inline-flex items-center gap-1">
                                  <Star className="h-3.5 w-3.5 text-amber-400" />
                                  {repo.stargazers_count.toLocaleString()}
                                </span>
                                <span className="inline-flex items-center gap-1">
                                  <GitFork className="h-3.5 w-3.5 text-slate-500" />
                                  {repo.forks_count.toLocaleString()}
                                </span>
                                <span>
                                  Updated {new Date(repo.updated_at).toLocaleDateString()}
                                </span>
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  setSelectedRepo({
                                    owner: profile.login,
                                    repoName: repo.name,
                                    repo,
                                    tab: "chat",
                                  })
                                }
                                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600/20 border border-indigo-500/30 px-2.5 py-1.5 text-xs font-medium text-indigo-300 hover:bg-indigo-600/35 hover:text-white transition-colors cursor-pointer"
                              >
                                <Bot className="h-3.5 w-3.5" />
                                <span>Ask AI</span>
                              </button>

                              <button
                                type="button"
                                onClick={() =>
                                  setSelectedRepo({
                                    owner: profile.login,
                                    repoName: repo.name,
                                    repo,
                                    tab: "notes",
                                  })
                                }
                                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:border-slate-700 hover:text-white transition-colors cursor-pointer"
                              >
                                <StickyNote className="h-3.5 w-3.5 text-amber-400" />
                                <span>
                                  Note{repoNotesCount > 0 ? ` (${repoNotesCount})` : ""}
                                </span>
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Pagination */}
                {!showAllRepos && totalPages > 1 && (
                  <div className="mt-5 flex items-center justify-between border-t border-slate-800 pt-4 text-xs text-slate-400">
                    <span>
                      Page {page} of {totalPages}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={page <= 1}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-[#090d16] px-2.5 py-1.5 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                        Prev
                      </button>
                      <button
                        type="button"
                        disabled={page >= totalPages}
                        onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-[#090d16] px-2.5 py-1.5 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                      >
                        Next
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </section>
            </>
          )}
        </div>

        {/* Right Sidebar: Saved Notes shown immediately upon accessing web app */}
        <div className="lg:col-span-4">
          <div className="lg:sticky lg:top-20">
            <NotesPanel
              notes={notes}
              activeUsername={profile?.login ?? null}
              onNoteCreated={(created) => setNotes((prev) => [created, ...prev])}
              onNoteUpdated={(updated) =>
                setNotes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)))
              }
              onNoteDeleted={(id) =>
                setNotes((prev) => prev.filter((n) => n.id !== id))
              }
              onSelectTarget={(targetUser, targetRepo) =>
                loadGitHubUser(targetUser, targetRepo)
              }
            />
          </div>
        </div>
      </div>

      {/* Repo Inspector + Grounded AI Chat Drawer */}
      {selectedRepo && (
        <RepoInspectorDrawer
          key={`${selectedRepo.owner}/${selectedRepo.repoName}-${selectedRepo.tab}`}
          owner={selectedRepo.owner}
          repoName={selectedRepo.repoName}
          initialRepo={selectedRepo.repo}
          initialTab={selectedRepo.tab}
          notes={notes}
          onClose={() => setSelectedRepo(null)}
          onNoteCreated={(created) => setNotes((prev) => [created, ...prev])}
          onNoteDeleted={(id) => setNotes((prev) => prev.filter((n) => n.id !== id))}
        />
      )}
    </div>
  );
}
