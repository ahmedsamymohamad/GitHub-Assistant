import { NextResponse } from "next/server";
import { AiConfigError, createAiTextStream, type AiChatMessage } from "@/lib/ai";
import { requireCurrentUser, UnauthorizedError } from "@/lib/auth";
import { fetchRepoGroundingContext, GitHubApiError } from "@/lib/github";
import { getSupabaseDb, isSupabaseConfigured } from "@/lib/supabase";
import type { RepoChatMessage, RepoGroundingContext } from "@/types";

interface RouteContext {
  params: Promise<{ owner: string; repo: string }>;
}

function normalizeRepoFullName(owner: string, repo: string): string {
  return `${owner.trim().toLowerCase()}/${repo.trim().toLowerCase()}`;
}

function buildGroundedSystemPrompt(ctx: RepoGroundingContext): string {
  const languagesSummary = Object.entries(ctx.languages)
    .sort((a, b) => b[1] - a[1])
    .map(([lang, bytes]) => `${lang} (${bytes} bytes)`)
    .join(", ");

  const commitsText =
    ctx.recentCommits.length > 0
      ? ctx.recentCommits
          .map((c) => `- [${c.sha}] ${c.date.slice(0, 10)} (${c.author}): ${c.message}`)
          .join("\n")
      : "No recent commits available.";

  const treeText =
    ctx.fileTree.length > 0
      ? ctx.fileTree.join("\n") + (ctx.treeTruncated ? "\n... (file tree truncated)" : "")
      : "File tree unavailable or repository is empty.";

  const manifestBlock = ctx.manifestSnippet
    ? `\n### Key Manifest File (${ctx.manifestSnippet.filename})\n\`\`\`\n${ctx.manifestSnippet.content}\n\`\`\`\n`
    : "";

  const readmeBlock = ctx.readme
    ? ctx.readme
    : "No README file was found in this repository.";

  return `You are a technical assistant answering questions about the GitHub repository "${ctx.repo.full_name}".

CRITICAL GROUNDING RULES:
- Base your answers strictly on the LIVE repository data provided below (metadata, README, file structure, manifest file, and recent commits).
- Do NOT rely on prior training knowledge about this repository or invent files, APIs, dependencies, or commit history not shown below.
- If a user asks about details inside specific source files that are not included in the README/manifest/tree below, explicitly explain what is visible in the file structure/commits/README and state that the full contents of that specific file were not retrieved in the context.
- Reference concrete file paths, commit SHAs/messages, and README details when answering.

### Repository Metadata
- Full Name: ${ctx.repo.full_name}
- Description: ${ctx.repo.description ?? "None"}
- Default Branch: ${ctx.repo.default_branch}
- Stars: ${ctx.repo.stargazers_count} | Forks: ${ctx.repo.forks_count} | Open Issues: ${ctx.repo.open_issues_count}
- License: ${ctx.repo.license?.name ?? "None"}
- Topics: ${ctx.repo.topics?.join(", ") || "None"}
- Languages: ${languagesSummary || ctx.repo.language || "Unknown"}
- Last Pushed: ${ctx.repo.pushed_at}

### File Structure
\`\`\`
${treeText}
\`\`\`
${manifestBlock}
### Recent Commits (latest ${ctx.recentCommits.length})
${commitsText}

### README
${readmeBlock}`;
}

export async function GET(_request: Request, context: RouteContext) {
  try {
    const user = await requireCurrentUser();
    if (!isSupabaseConfigured()) {
      return NextResponse.json(
        { error: "Supabase database is not configured." },
        { status: 503 }
      );
    }

    const { owner, repo } = await context.params;
    const repoFullName = normalizeRepoFullName(owner, repo);

    const db = getSupabaseDb();
    const { data, error } = await db
      .from("repo_chat_messages")
      .select("id, user_id, repo_full_name, role, content, created_at")
      .eq("user_id", user.id)
      .eq("repo_full_name", repoFullName)
      .order("created_at", { ascending: true })
      .returns<RepoChatMessage[]>();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ messages: data ?? [] });
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    console.error("Repo chat GET error:", error);
    return NextResponse.json({ error: "Failed to load chat history." }, { status: 500 });
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const user = await requireCurrentUser();
    if (!isSupabaseConfigured()) {
      return NextResponse.json(
        { error: "Supabase database is not configured." },
        { status: 503 }
      );
    }

    const { owner, repo } = await context.params;
    const repoFullName = normalizeRepoFullName(owner, repo);

    const db = getSupabaseDb();
    const { error } = await db
      .from("repo_chat_messages")
      .delete()
      .eq("user_id", user.id)
      .eq("repo_full_name", repoFullName);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    console.error("Repo chat DELETE error:", error);
    return NextResponse.json({ error: "Failed to clear chat history." }, { status: 500 });
  }
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const user = await requireCurrentUser();
    if (!isSupabaseConfigured()) {
      return NextResponse.json(
        { error: "Supabase database is not configured." },
        { status: 503 }
      );
    }

    const { owner, repo } = await context.params;
    const repoFullName = normalizeRepoFullName(owner, repo);

    const body = (await request.json()) as { message?: string };
    const message = body.message?.trim();
    if (!message) {
      return NextResponse.json({ error: "Message cannot be empty." }, { status: 400 });
    }

    const db = getSupabaseDb();

    // Load persisted conversation history & live repo grounding context in parallel
    const [historyResult, groundingContext] = await Promise.all([
      db
        .from("repo_chat_messages")
        .select("role, content")
        .eq("user_id", user.id)
        .eq("repo_full_name", repoFullName)
        .order("created_at", { ascending: true })
        .limit(20)
        .returns<AiChatMessage[]>(),
      fetchRepoGroundingContext(owner, repo),
    ]);

    if (historyResult.error) {
      return NextResponse.json({ error: historyResult.error.message }, { status: 500 });
    }

    // Persist the user's message immediately
    const { error: insertUserMsgErr } = await db.from("repo_chat_messages").insert({
      user_id: user.id,
      repo_full_name: repoFullName,
      role: "user",
      content: message,
    });

    if (insertUserMsgErr) {
      return NextResponse.json({ error: insertUserMsgErr.message }, { status: 500 });
    }

    const priorMessages = (historyResult.data ?? []).slice(-16);
    const messagesForAi: AiChatMessage[] = [
      ...priorMessages,
      { role: "user", content: message },
    ];

    const systemPrompt = buildGroundedSystemPrompt(groundingContext);

    const stream = await createAiTextStream({
      systemPrompt,
      messages: messagesForAi,
      onComplete: async (assistantReply) => {
        await db.from("repo_chat_messages").insert({
          user_id: user.id,
          repo_full_name: repoFullName,
          role: "assistant",
          content: assistantReply,
        });
      },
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
    console.error("Repo chat POST error:", error);
    return NextResponse.json({ error: "Failed to process repository chat." }, { status: 500 });
  }
}
