import { NextResponse } from "next/server";
import { requireCurrentUser, UnauthorizedError } from "@/lib/auth";
import { getSupabaseDb, isSupabaseConfigured } from "@/lib/supabase";
import type { SavedNote } from "@/types";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const user = await requireCurrentUser();
    if (!isSupabaseConfigured()) {
      return NextResponse.json(
        { error: "Supabase database is not configured." },
        { status: 503 }
      );
    }

    const { id } = await context.params;
    const body = (await request.json()) as { title?: string; content?: string };
    const title = body.title !== undefined ? body.title.trim() : undefined;
    const content = body.content !== undefined ? body.content.trim() : undefined;

    if (content !== undefined && !content) {
      return NextResponse.json({ error: "Note content cannot be empty." }, { status: 400 });
    }

    const updates: Partial<Pick<SavedNote, "title" | "content">> = {};
    if (title !== undefined) updates.title = title;
    if (content !== undefined) updates.content = content;

    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ error: "No fields provided to update." }, { status: 400 });
    }

    const db = getSupabaseDb();
    const { data, error } = await db
      .from("notes")
      .update(updates)
      .eq("id", id)
      .eq("user_id", user.id)
      .select("id, user_id, target_type, github_username, repo_name, title, content, created_at, updated_at")
      .maybeSingle<SavedNote>();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    if (!data) {
      return NextResponse.json({ error: "Note not found." }, { status: 404 });
    }

    return NextResponse.json({ note: data });
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    console.error("Notes PATCH error:", error);
    return NextResponse.json({ error: "Failed to update note." }, { status: 500 });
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

    const { id } = await context.params;
    const db = getSupabaseDb();
    const { error } = await db
      .from("notes")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    console.error("Notes DELETE error:", error);
    return NextResponse.json({ error: "Failed to delete note." }, { status: 500 });
  }
}
