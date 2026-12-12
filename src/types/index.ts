export type AuthProvider = "credentials" | "google" | "both";

export interface SessionUser {
  id: string;
  email: string;
  username: string;
  name: string | null;
  avatarUrl: string | null;
  authProvider: AuthProvider;
}

export interface GitHubUser {
  login: string;
  id: number;
  avatar_url: string;
  html_url: string;
  name: string | null;
  company: string | null;
  blog: string | null;
  location: string | null;
  email: string | null;
  bio: string | null;
  twitter_username: string | null;
  public_repos: number;
  public_gists: number;
  followers: number;
  following: number;
  created_at: string;
  updated_at: string;
}

export interface GitHubRepo {
  id: number;
  name: string;
  full_name: string;
  html_url: string;
  description: string | null;
  fork: boolean;
  created_at: string;
  updated_at: string;
  pushed_at: string;
  homepage: string | null;
  size: number;
  stargazers_count: number;
  watchers_count: number;
  forks_count: number;
  open_issues_count: number;
  language: string | null;
  topics?: string[];
  default_branch: string;
  archived: boolean;
  license: {
    key: string;
    name: string;
    spdx_id: string | null;
  } | null;
}

export interface LanguageStat {
  language: string;
  repoCount: number;
  percentage: number;
}

export interface UserComparisonMetrics {
  user: GitHubUser;
  totalRepos: number;
  originalRepos: number;
  forkedRepos: number;
  totalStars: number;
  totalForks: number;
  totalOpenIssues: number;
  avgStarsPerRepo: number;
  topRepo: {
    name: string;
    stars: number;
    language: string | null;
    html_url: string;
  } | null;
  topLanguages: LanguageStat[];
  recentCommits90d: number;
  commitsPerWeek: number;
  activeDays90d: number;
  pushEventsCount: number;
  lastActiveAt: string | null;
}

export interface RepoCommitSummary {
  sha: string;
  message: string;
  author: string;
  date: string;
  url: string;
}

export interface RepoGroundingContext {
  repo: GitHubRepo;
  languages: Record<string, number>;
  readme: string | null;
  fileTree: string[];
  treeTruncated: boolean;
  recentCommits: RepoCommitSummary[];
  manifestSnippet: {
    filename: string;
    content: string;
  } | null;
}

export type NoteTargetType = "profile" | "repo";

export interface SavedNote {
  id: string;
  user_id: string;
  target_type: NoteTargetType;
  github_username: string;
  repo_name: string | null;
  title: string;
  content: string;
  created_at: string;
  updated_at: string;
}

export interface RepoChatMessage {
  id: string;
  user_id: string;
  repo_full_name: string;
  role: "user" | "assistant";
  content: string;
  created_at: string;
}
