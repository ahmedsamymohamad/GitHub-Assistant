"use client";

import Link from "next/link";
import {
  Activity,
  AlertCircle,
  ExternalLink,
  GitCompareArrows,
  GitFork,
  Loader2,
  Star,
  Trophy,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import type { UserComparisonMetrics } from "@/types";

const PRESETS: Array<[string, string]> = [
  ["octocat", "torvalds"],
  ["gaearon", "sindresorhus"],
  ["vercel", "supabase"],
];

interface MetricRowProps {
  label: string;
  valueA: number;
  valueB: number;
  suffix?: string;
  format?: (val: number) => string;
}

function ComparisonBarRow({
  label,
  valueA,
  valueB,
  suffix = "",
  format = (v) => v.toLocaleString(),
}: MetricRowProps) {
  const maxVal = Math.max(valueA, valueB, 1);
  const pctA = Math.round((valueA / maxVal) * 100);
  const pctB = Math.round((valueB / maxVal) * 100);
  const winner = valueA === valueB ? "tie" : valueA > valueB ? "A" : "B";

  return (
    <div className="rounded-xl border border-slate-800/80 bg-[#090d16] p-3.5">
      <div className="mb-2 flex items-center justify-between text-xs">
        <span
          className={`font-semibold ${
            winner === "A" ? "text-indigo-300" : "text-slate-300"
          }`}
        >
          {format(valueA)}
          {suffix}
          {winner === "A" && (
            <Trophy className="ml-1.5 inline h-3 w-3 text-amber-400" />
          )}
        </span>
        <span className="font-medium text-slate-400">{label}</span>
        <span
          className={`font-semibold ${
            winner === "B" ? "text-emerald-300" : "text-slate-300"
          }`}
        >
          {winner === "B" && (
            <Trophy className="mr-1.5 inline h-3 w-3 text-amber-400" />
          )}
          {format(valueB)}
          {suffix}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="flex justify-end overflow-hidden rounded-full bg-slate-800/80 h-2">
          <div
            className="rounded-full bg-indigo-500 transition-all duration-500"
            style={{ width: `${pctA}%` }}
          />
        </div>
        <div className="overflow-hidden rounded-full bg-slate-800/80 h-2">
          <div
            className="rounded-full bg-emerald-500 transition-all duration-500"
            style={{ width: `${pctB}%` }}
          />
        </div>
      </div>
    </div>
  );
}

export function CompareWorkspace() {
  const [userAInput, setUserAInput] = useState("octocat");
  const [userBInput, setUserBInput] = useState("torvalds");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    userA: UserComparisonMetrics;
    userB: UserComparisonMetrics;
  } | null>(null);

  async function runComparison(a: string, b: string) {
    const cleanA = a.trim();
    const cleanB = b.trim();
    if (!cleanA || !cleanB) return;

    setUserAInput(cleanA);
    setUserBInput(cleanB);
    setLoading(true);
    setError(null);

    try {
      const res = await fetch(
        `/api/github/compare?userA=${encodeURIComponent(cleanA)}&userB=${encodeURIComponent(
          cleanB
        )}`
      );
      const data = (await res.json()) as {
        userA?: UserComparisonMetrics;
        userB?: UserComparisonMetrics;
        error?: string;
      };

      if (!res.ok || !data.userA || !data.userB) {
        setError(data.error || "Failed to compare GitHub users.");
        setResult(null);
        return;
      }

      setResult({ userA: data.userA, userB: data.userB });
    } catch {
      setError("Network error while comparing users.");
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    runComparison(userAInput, userBInput);
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 space-y-6">
      <section className="rounded-2xl border border-slate-800 bg-gradient-to-br from-[#0d1322] via-[#0d1320] to-[#11192d] p-5 sm:p-6 shadow-xl shadow-black/25">
        <div className="max-w-4xl">
          <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
            Compare GitHub Developers
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Compare commit frequency, repository counts, stars, forks, followers, and
            language distributions side-by-side.
          </p>

          <form
            onSubmit={handleSubmit}
            className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-11"
          >
            <input
              type="text"
              required
              value={userAInput}
              onChange={(e) => setUserAInput(e.target.value)}
              placeholder="First GitHub username"
              className="sm:col-span-4 rounded-xl border border-indigo-500/40 bg-[#090d16] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-indigo-400 focus:outline-none"
            />
            <div className="sm:col-span-1 flex items-center justify-center text-xs font-semibold text-slate-500">
              VS
            </div>
            <input
              type="text"
              required
              value={userBInput}
              onChange={(e) => setUserBInput(e.target.value)}
              placeholder="Second GitHub username"
              className="sm:col-span-4 rounded-xl border border-emerald-500/40 bg-[#090d16] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-emerald-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading}
              className="sm:col-span-2 inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <GitCompareArrows className="h-4 w-4" />
              )}
              <span>Compare</span>
            </button>
          </form>

          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-500">Presets:</span>
            {PRESETS.map(([a, b]) => (
              <button
                key={`${a}-${b}`}
                type="button"
                onClick={() => runComparison(a, b)}
                className="rounded-lg border border-slate-800 bg-[#090d16] px-2.5 py-1 text-slate-300 hover:border-indigo-500/40 hover:text-indigo-300 transition-colors cursor-pointer"
              >
                @{a} vs @{b}
              </button>
            ))}
          </div>
        </div>
      </section>

      {error && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading && (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-800 bg-[#0d1320] py-16 text-sm text-slate-400">
          <Loader2 className="mb-3 h-7 w-7 animate-spin text-indigo-400" />
          <span>Aggregating repositories, stars, languages & commit activity...</span>
        </div>
      )}

      {!loading && result && (
        <div className="space-y-6">
          {/* Profile Headers */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {(
              [
                { data: result.userA, accent: "border-indigo-500/40", badge: "text-indigo-300" },
                { data: result.userB, accent: "border-emerald-500/40", badge: "text-emerald-300" },
              ] as const
            ).map(({ data, accent, badge }) => (
              <div
                key={data.user.login}
                className={`rounded-2xl border ${accent} bg-[#0d1320] p-5 shadow-xl shadow-black/20`}
              >
                <div className="flex items-start gap-4">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={data.user.avatar_url}
                    alt={data.user.login}
                    className="h-16 w-16 rounded-2xl border border-slate-700 object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="truncate text-lg font-bold text-white">
                        {data.user.name || data.user.login}
                      </h2>
                      <Link
                        href={`/?user=${encodeURIComponent(data.user.login)}`}
                        className={`text-xs font-medium hover:underline ${badge}`}
                      >
                        Explore profile →
                      </Link>
                    </div>
                    <a
                      href={data.user.html_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-200"
                    >
                      @{data.user.login}
                      <ExternalLink className="h-3 w-3" />
                    </a>
                    {data.user.bio && (
                      <p className="mt-2 line-clamp-2 text-xs text-slate-300">
                        {data.user.bio}
                      </p>
                    )}

                    <div className="mt-3 flex flex-wrap gap-3 text-[11px] text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <Activity className="h-3.5 w-3.5 text-indigo-400" />
                        {data.commitsPerWeek} commits/wk (90d)
                      </span>
                      <span>{data.activeDays90d} active days (90d)</span>
                      <span>
                        {data.originalRepos} original / {data.forkedRepos} forked
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Head-to-head Metrics */}
          <section className="rounded-2xl border border-slate-800 bg-[#0d1320] p-5 sm:p-6">
            <div className="mb-4 flex items-center justify-between text-xs font-semibold">
              <span className="text-indigo-300">@{result.userA.user.login}</span>
              <span className="uppercase tracking-wider text-slate-400">
                Head-to-Head Metrics
              </span>
              <span className="text-emerald-300">@{result.userB.user.login}</span>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <ComparisonBarRow
                label="Commits / Week (90d)"
                valueA={result.userA.commitsPerWeek}
                valueB={result.userB.commitsPerWeek}
                format={(v) => v.toFixed(1)}
              />
              <ComparisonBarRow
                label="Recent Commits (90d)"
                valueA={result.userA.recentCommits90d}
                valueB={result.userB.recentCommits90d}
              />
              <ComparisonBarRow
                label="Public Repositories"
                valueA={result.userA.user.public_repos}
                valueB={result.userB.user.public_repos}
              />
              <ComparisonBarRow
                label="Total Stars Earned"
                valueA={result.userA.totalStars}
                valueB={result.userB.totalStars}
              />
              <ComparisonBarRow
                label="Average Stars / Repo"
                valueA={result.userA.avgStarsPerRepo}
                valueB={result.userB.avgStarsPerRepo}
                format={(v) => v.toFixed(1)}
              />
              <ComparisonBarRow
                label="Total Forks"
                valueA={result.userA.totalForks}
                valueB={result.userB.totalForks}
              />
              <ComparisonBarRow
                label="Followers"
                valueA={result.userA.user.followers}
                valueB={result.userB.user.followers}
              />
              <ComparisonBarRow
                label="Active Days (90d)"
                valueA={result.userA.activeDays90d}
                valueB={result.userB.activeDays90d}
              />
            </div>
          </section>

          {/* Languages & Top Repos */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {[
              { data: result.userA, barColor: "bg-indigo-500" },
              { data: result.userB, barColor: "bg-emerald-500" },
            ].map(({ data, barColor }) => (
              <section
                key={data.user.login}
                className="rounded-2xl border border-slate-800 bg-[#0d1320] p-5 space-y-4"
              >
                <h3 className="text-sm font-bold text-white">
                  @{data.user.login} — Top Languages & Standout Repo
                </h3>

                <div className="space-y-2.5">
                  {data.topLanguages.length === 0 ? (
                    <p className="text-xs text-slate-500">No primary languages detected.</p>
                  ) : (
                    data.topLanguages.map((lang) => (
                      <div key={lang.language} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="font-medium text-slate-200">{lang.language}</span>
                          <span className="text-slate-400">
                            {lang.repoCount} repos ({lang.percentage}%)
                          </span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-slate-800">
                          <div
                            className={`h-full rounded-full ${barColor}`}
                            style={{ width: `${lang.percentage}%` }}
                          />
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {data.topRepo && (
                  <div className="rounded-xl border border-slate-800 bg-[#090d16] p-3.5">
                    <div className="text-[11px] uppercase tracking-wider text-slate-500">
                      Most Starred Repository
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <a
                        href={data.topRepo.html_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-sm text-indigo-300 hover:underline truncate"
                      >
                        {data.topRepo.name}
                      </a>
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-300 shrink-0">
                        <Star className="h-3.5 w-3.5" />
                        {data.topRepo.stars.toLocaleString()}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-3 text-[11px] text-slate-400">
                      {data.topRepo.language && <span>{data.topRepo.language}</span>}
                      <span className="inline-flex items-center gap-1">
                        <GitFork className="h-3 w-3" />
                        Total account forks: {data.totalForks.toLocaleString()}
                      </span>
                    </div>
                  </div>
                )}
              </section>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
