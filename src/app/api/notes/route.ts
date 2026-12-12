import { NextResponse, type NextRequest } from "next/server";
import { requireCurrentUser, UnauthorizedError } from "@/lib/auth";
import { getSupabaseDb, isSupabaseConfigured } from "@/lib/supabase";
import type { NoteTargetType, SavedNote } from "@/types";

export async function GET(request: NextRequest) {
  try {
    const user = await requireCurrentUser();
    if (!isSupabaseConfigured()) {
      return NextResponse.json(
        { error: "Supabase database is not configured." },
        { status: 503 }
      );
    }

    const username = request.nextUrl.searchParams.get("username")?.trim();
    const repo = request.nextUrl.searchParams.get("repo")?.trim();
    const targetType = request.nextUrl.searchParams.get("targetType")?.trim();

    const db = getSupabaseDb();
    let query = db
      .from("notes")
      .select("id, user_id, target_type, github_username, repo_name, title, content, created_at, updated_at")
      .eq("user_id", user.id)
      .order("updated_at", { ascending: false });

    if (username) {
      query = query.ilike("github_username", username);
    }
    if (repo) {
      query = query.ilike("repo_name", repo);
    }
    if (targetType === "profile" || targetType === "repo") {
      query = query.eq("target_type", targetType);
    }

    const { data, error } = await query.returns<SavedNote[]>();
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ notes: data ?? [] });
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    console.error("Notes GET error:", error);
    return NextResponse.json({ error: "Failed to load notes." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUser();
    if (!isSupabaseConfigured()) {
      return NextResponse.json(
        { error: "Supabase database is not configured." },
        { status: 503 }
      );
    }

    const body = (await request.json()) as {
      targetType?: NoteTargetType;
      githubUsername?: string;
      repoName?: string | null;
      title?: string;
      content?: string;
    };

    const targetType = body.targetType;
    const githubUsername = body.githubUsername?.trim() ?? "";
    const repoName = targetType === "repo" ? body.repoName?.trim() || null : null;
    const title = body.title?.trim() ?? "";
    const content = body.content?.trim() ?? "";

    if (targetType !== "profile" && targetType !== "repo") {
      return NextResponse.json({ error: "Invalid note target type." }, { status: 400 });
    }
    if (!githubUsername) {
      return NextResponse.json({ error: "GitHub username is required." }, { status: 400 });
    }
    if (targetType === "repo" && !repoName) {
      return NextResponse.json(
        { error: "Repository name is required for repository notes." },
        { status: 400 }
      );
    }
    if (!content) {
      return NextResponse.json({ error: "Note content cannot be empty." }, { status: 400 });
    }

    const db = getSupabaseDb();
    const { data, error } = await db
      .from("notes")
      .insert({
        user_id: user.id,
        target_type: targetType,
        github_username: githubUsername,
        repo_name: repoName,
        title,
        content,
      })
      .select("id, user_id, target_type, github_username, repo_name, title, content, created_at, updated_at")
      .single<SavedNote>();

    if (error || !data) {
      return NextResponse.json({ error: error?.message ?? "Failed to save note." }, { status: 500 });
    }

    return NextResponse.json({ note: data }, { status: 201 });
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    console.error("Notes POST error:", error);
    return NextResponse.json({ error: "Failed to save note." }, { status: 500 });
  }
}
