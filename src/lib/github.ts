import type {
  GitHubRepo,
  GitHubUser,
  LanguageStat,
  RepoCommitSummary,
  RepoGroundingContext,
  UserComparisonMetrics,
} from "@/types";

const GITHUB_API_BASE = "https://api.github.com";

export class GitHubApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "GitHubApiError";
    this.status = status;
  }
}

function getGitHubHeaders(): HeadersInit {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "github-profile-explorer",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  const token = process.env.GITHUB_TOKEN?.trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function githubFetch<T>(path: string, revalidateSeconds = 120): Promise<T> {
  const url = path.startsWith("http") ? path : `${GITHUB_API_BASE}${path}`;
  const res = await fetch(url, {
    headers: getGitHubHeaders(),
    next: { revalidate: revalidateSeconds },
  });

  if (!res.ok) {
    if (res.status === 404) {
      throw new GitHubApiError("GitHub user or repository not found.", 404);
    }
    if (res.status === 403 || res.status === 429) {
      const remaining = res.headers.get("x-ratelimit-remaining");
      const resetHeader = res.headers.get("x-ratelimit-reset");
      if (remaining === "0" && resetHeader) {
        const resetAt = new Date(Number(resetHeader) * 1000).toLocaleTimeString();
        throw new GitHubApiError(
          `GitHub API rate limit exceeded. Resets around ${resetAt}. Add GITHUB_TOKEN in .env for 5,000 req/hr.`,
          429
        );
      }
      throw new GitHubApiError(
        "GitHub API rate limit or access restriction hit. Add GITHUB_TOKEN in .env for higher limits.",
        res.status
      );
    }
    const text = await res.text().catch(() => "");
    throw new GitHubApiError(
      `GitHub API error (${res.status}): ${text.slice(0, 180) || res.statusText}`,
      res.status
    );
  }

  return (await res.json()) as T;
}

export async function fetchGitHubUser(username: string): Promise<GitHubUser> {
  const clean = encodeURIComponent(username.trim());
  return githubFetch<GitHubUser>(`/users/${clean}`);
}

export async function fetchAllUserRepos(username: string): Promise<GitHubRepo[]> {
  const clean = encodeURIComponent(username.trim());
  const allRepos: GitHubRepo[] = [];
  const maxPages = 5; // up to 500 repos cleanly

  for (let page = 1; page <= maxPages; page++) {
    const pageRepos = await githubFetch<GitHubRepo[]>(
      `/users/${clean}/repos?per_page=100&sort=updated&type=owner&page=${page}`
    );
    allRepos.push(...pageRepos);
    if (pageRepos.length < 100) {
      break;
    }
  }

  return allRepos;
}

interface GitHubEvent {
  type: string;
  created_at: string;
  payload?: {
    size?: number;
    commits?: Array<{ sha: string }>;
  };
}

interface GitHubCommitItem {
  sha: string;
  html_url: string;
  commit: {
    message: string;
    author: {
      name: string;
      date: string;
    } | null;
  };
}

export async function fetchUserComparisonMetrics(
  username: string
): Promise<UserComparisonMetrics> {
  const clean = encodeURIComponent(username.trim());

  const [user, repos, events] = await Promise.all([
    fetchGitHubUser(username),
    fetchAllUserRepos(username),
    githubFetch<GitHubEvent[]>(`/users/${clean}/events/public?per_page=100`).catch(
      () => [] as GitHubEvent[]
    ),
  ]);

  let totalStars = 0;
  let totalForks = 0;
  let totalOpenIssues = 0;
  let forkedRepos = 0;
  const languageCounts = new Map<string, number>();

  let topRepo: UserComparisonMetrics["topRepo"] = null;

  for (const repo of repos) {
    totalStars += repo.stargazers_count;
    totalForks += repo.forks_count;
    totalOpenIssues += repo.open_issues_count;
    if (repo.fork) forkedRepos += 1;

    if (repo.language) {
      languageCounts.set(repo.language, (languageCounts.get(repo.language) ?? 0) + 1);
    }

    if (!topRepo || repo.stargazers_count > topRepo.stars) {
      topRepo = {
        name: repo.name,
        stars: repo.stargazers_count,
        language: repo.language,
        html_url: repo.html_url,
      };
    }
  }

  const totalWithLang = Array.from(languageCounts.values()).reduce((a, b) => a + b, 0);
  const topLanguages: LanguageStat[] = Array.from(languageCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([language, repoCount]) => ({
      language,
      repoCount,
      percentage: totalWithLang > 0 ? Math.round((repoCount / totalWithLang) * 100) : 0,
    }));

  const ninetyDaysAgoMs = Date.now() - 90 * 24 * 60 * 60 * 1000;
  const activeDaySet = new Set<string>();
  let recentCommits90d = 0;
  let pushEventsCount = 0;
  let lastActiveAt: string | null = events[0]?.created_at ?? null;

  for (const event of events) {
    const eventTime = Date.parse(event.created_at);
    if (Number.isNaN(eventTime) || eventTime < ninetyDaysAgoMs) continue;

    activeDaySet.add(event.created_at.slice(0, 10));
    if (event.type === "PushEvent") {
      pushEventsCount += 1;
      const count = event.payload?.size ?? event.payload?.commits?.length ?? 1;
      recentCommits90d += count;
    }
  }

  // Fallback/supplement: sample recent commits from top 3 recently-pushed original repos
  // when public events are sparse (e.g., older accounts or private-heavy activity)
  if (recentCommits90d === 0 && repos.length > 0) {
    const candidateRepos = repos
      .filter((r) => !r.fork)
      .sort((a, b) => Date.parse(b.pushed_at) - Date.parse(a.pushed_at))
      .slice(0, 3);

    const sinceIso = new Date(ninetyDaysAgoMs).toISOString();
    const commitLists = await Promise.all(
      candidateRepos.map((repo) =>
        githubFetch<GitHubCommitItem[]>(
          `/repos/${encodeURIComponent(user.login)}/${encodeURIComponent(repo.name)}/commits?author=${encodeURIComponent(user.login)}&since=${encodeURIComponent(sinceIso)}&per_page=30`
        ).catch(() => [] as GitHubCommitItem[])
      )
    );

    for (const list of commitLists) {
      for (const c of list) {
        recentCommits90d += 1;
        const dateStr = c.commit.author?.date;
        if (dateStr) {
          activeDaySet.add(dateStr.slice(0, 10));
          if (!lastActiveAt || Date.parse(dateStr) > Date.parse(lastActiveAt)) {
            lastActiveAt = dateStr;
          }
        }
      }
    }
  }

  if (!lastActiveAt && repos.length > 0) {
    const sortedByPush = [...repos].sort(
      (a, b) => Date.parse(b.pushed_at) - Date.parse(a.pushed_at)
    );
    lastActiveAt = sortedByPush[0]?.pushed_at ?? null;
  }

  const weeksInWindow = 90 / 7;
  const commitsPerWeek = Number((recentCommits90d / weeksInWindow).toFixed(1));
  const totalRepos = repos.length;

  return {
    user,
    totalRepos,
    originalRepos: totalRepos - forkedRepos,
    forkedRepos,
    totalStars,
    totalForks,
    totalOpenIssues,
    avgStarsPerRepo: totalRepos > 0 ? Number((totalStars / totalRepos).toFixed(1)) : 0,
    topRepo,
    topLanguages,
    recentCommits90d,
    commitsPerWeek,
    activeDays90d: activeDaySet.size,
    pushEventsCount,
    lastActiveAt,
  };
}

interface GitHubReadmeResponse {
  content?: string;
  encoding?: string;
}

interface GitHubTreeResponse {
  tree?: Array<{
    path: string;
    type: string;
    size?: number;
  }>;
  truncated?: boolean;
}

interface GitHubContentItem {
  name: string;
  path: string;
  type: string;
}

interface GitHubFileContentResponse {
  content?: string;
  encoding?: string;
}

function decodeBase64Content(encoded?: string): string | null {
  if (!encoded) return null;
  try {
    return Buffer.from(encoded.replace(/\n/g, ""), "base64").toString("utf-8");
  } catch {
    return null;
  }
}

const MANIFEST_CANDIDATES = [
  "package.json",
  "pyproject.toml",
  "Cargo.toml",
  "go.mod",
  "requirements.txt",
];

export async function fetchRepoGroundingContext(
  owner: string,
  repoName: string
): Promise<RepoGroundingContext> {
  const safeOwner = encodeURIComponent(owner.trim());
  const safeRepo = encodeURIComponent(repoName.trim());

  const repo = await githubFetch<GitHubRepo>(`/repos/${safeOwner}/${safeRepo}`, 60);
  const branch = encodeURIComponent(repo.default_branch || "main");

  const [languagesResult, readmeResult, treeResult, commitsResult] = await Promise.allSettled([
    githubFetch<Record<string, number>>(`/repos/${safeOwner}/${safeRepo}/languages`, 120),
    githubFetch<GitHubReadmeResponse>(`/repos/${safeOwner}/${safeRepo}/readme`, 120),
    githubFetch<GitHubTreeResponse>(
      `/repos/${safeOwner}/${safeRepo}/git/trees/${branch}?recursive=1`,
      120
    ),
    githubFetch<GitHubCommitItem[]>(
      `/repos/${safeOwner}/${safeRepo}/commits?per_page=20`,
      60
    ),
  ]);

  const languages = languagesResult.status === "fulfilled" ? languagesResult.value : {};

  let readme: string | null = null;
  if (readmeResult.status === "fulfilled") {
    const decoded = decodeBase64Content(readmeResult.value.content);
    if (decoded) {
      readme =
        decoded.length > 14000
          ? `${decoded.slice(0, 14000)}\n\n...[README truncated for context window]`
          : decoded;
    }
  }

  let fileTree: string[] = [];
  let treeTruncated = false;

  if (treeResult.status === "fulfilled" && Array.isArray(treeResult.value.tree)) {
    const rawPaths = treeResult.value.tree
      .filter((entry) => entry.type === "blob" || entry.type === "tree")
      .map((entry) => (entry.type === "tree" ? `${entry.path}/` : entry.path));

    treeTruncated = Boolean(treeResult.value.truncated) || rawPaths.length > 250;
    fileTree = rawPaths.slice(0, 250);
  } else {
    // Fallback to top-level /contents if git tree fails (e.g., empty repo)
    const rootContents = await githubFetch<GitHubContentItem[]>(
      `/repos/${safeOwner}/${safeRepo}/contents`,
      120
    ).catch(() => [] as GitHubContentItem[]);
    fileTree = rootContents.map((item) => (item.type === "dir" ? `${item.path}/` : item.path));
  }

  const recentCommits: RepoCommitSummary[] =
    commitsResult.status === "fulfilled"
      ? commitsResult.value.map((c) => ({
          sha: c.sha.slice(0, 7),
          message: c.commit.message.split("\n")[0] ?? "",
          author: c.commit.author?.name ?? "Unknown",
          date: c.commit.author?.date ?? "",
          url: c.html_url,
        }))
      : [];

  let manifestSnippet: RepoGroundingContext["manifestSnippet"] = null;
  const matchingManifest = MANIFEST_CANDIDATES.find((candidate) =>
    fileTree.includes(candidate)
  );

  if (matchingManifest) {
    const manifestRes = await githubFetch<GitHubFileContentResponse>(
      `/repos/${safeOwner}/${safeRepo}/contents/${encodeURIComponent(matchingManifest)}`,
      120
    ).catch(() => null);

    const decodedManifest = decodeBase64Content(manifestRes?.content);
    if (decodedManifest) {
      manifestSnippet = {
        filename: matchingManifest,
        content:
          decodedManifest.length > 4000
            ? `${decodedManifest.slice(0, 4000)}\n...[truncated]`
            : decodedManifest,
      };
    }
  }

  return {
    repo,
    languages,
    readme,
    fileTree,
    treeTruncated,
    recentCommits,
    manifestSnippet,
  };
}
