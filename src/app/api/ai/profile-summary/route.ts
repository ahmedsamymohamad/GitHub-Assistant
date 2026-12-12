import { NextResponse } from "next/server";
import { AiConfigError, createAiTextStream } from "@/lib/ai";
import { requireCurrentUser, UnauthorizedError } from "@/lib/auth";
import {
  fetchAllUserRepos,
  fetchUserComparisonMetrics,
  GitHubApiError,
} from "@/lib/github";

export async function POST(request: Request) {
  try {
    await requireCurrentUser();

    const body = (await request.json()) as { username?: string };
    const username = body.username?.trim();
    if (!username) {
      return NextResponse.json({ error: "GitHub username is required." }, { status: 400 });
    }

    const [metrics, repos] = await Promise.all([
      fetchUserComparisonMetrics(username),
      fetchAllUserRepos(username),
    ]);

    const topRepos = [...repos]
      .sort((a, b) => b.stargazers_count - a.stargazers_count)
      .slice(0, 12)
      .map((r) => ({
        name: r.name,
        description: r.description,
        stars: r.stargazers_count,
        forks: r.forks_count,
        language: r.language,
        fork: r.fork,
        topics: r.topics?.slice(0, 5) ?? [],
        pushedAt: r.pushed_at,
      }));

    const profileSnapshot = {
      login: metrics.user.login,
      name: metrics.user.name,
      bio: metrics.user.bio,
      company: metrics.user.company,
      location: metrics.user.location,
      followers: metrics.user.followers,
      following: metrics.user.following,
      accountCreatedAt: metrics.user.created_at,
      totalReposAnalyzed: metrics.totalRepos,
      originalRepos: metrics.originalRepos,
      forkedRepos: metrics.forkedRepos,
      totalStars: metrics.totalStars,
      totalForks: metrics.totalForks,
      avgStarsPerRepo: metrics.avgStarsPerRepo,
      recentCommits90d: metrics.recentCommits90d,
      commitsPerWeek: metrics.commitsPerWeek,
      activeDays90d: metrics.activeDays90d,
      topLanguages: metrics.topLanguages,
      topRepos,
    };

    const systemPrompt = `You are a senior engineering analyst reviewing a GitHub developer profile.
Analyze ONLY the provided GitHub API profile and repository data. Do not invent repositories, metrics, or facts not present in the data.
Produce a concise, insightful markdown report with these sections:
1. **Developer Snapshot** — who they are, primary focus, and experience signal.
2. **Technical Stack & Strengths** — dominant languages, ecosystems, and patterns across their repositories.
3. **Standout Projects** — highlight notable repositories with exact star/fork counts and what they demonstrate.
4. **Activity & Engineering Cadence** — summarize commit frequency, original vs forked ratio, and community traction.
5. **Overall Assessment** — concise 2-3 sentence takeaway.`;

    const stream = await createAiTextStream({
      systemPrompt,
      messages: [
        {
          role: "user",
          content: `Please summarize and analyze this GitHub profile:\n\n\`\`\`json\n${JSON.stringify(
            profileSnapshot,
            null,
            2
          )}\n\`\`\``,
        },
      ],
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
      },
    });
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    if (error instanceof GitHubApiError || error instanceof AiConfigError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("AI profile summary error:", error);
    return NextResponse.json(
      { error: "Failed to generate AI profile summary." },
      { status: 500 }
    );
  }
}
