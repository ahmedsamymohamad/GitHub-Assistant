import { NextResponse } from "next/server";
import {
  createSessionCookie,
  mapUserRowToSession,
  verifyPassword,
  type AppUserRow,
} from "@/lib/auth";
import { getSupabaseDb, isSupabaseConfigured } from "@/lib/supabase";

export async function POST(request: Request) {
  try {
    if (!isSupabaseConfigured()) {
      return NextResponse.json(
        { error: "Database is not configured. Check SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY." },
        { status: 503 }
      );
    }

    const body = (await request.json()) as {
      identifier?: string;
      password?: string;
    };

    const identifier = body.identifier?.trim() ?? "";
    const password = body.password ?? "";

    if (!identifier || !password) {
      return NextResponse.json(
        { error: "Please enter both your username/email and password." },
        { status: 400 }
      );
    }

    const db = getSupabaseDb();
    const isEmail = identifier.includes("@");

    const query = db
      .from("app_users")
      .select("id, email, username, name, avatar_url, password_hash, auth_provider, google_id");

    const { data: userRow, error } = isEmail
      ? await query.eq("email", identifier.toLowerCase()).maybeSingle<AppUserRow>()
      : await query.ilike("username", identifier).maybeSingle<AppUserRow>();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    if (!userRow) {
      return NextResponse.json({ error: "Invalid credentials." }, { status: 401 });
    }

    if (!userRow.password_hash) {
      return NextResponse.json(
        { error: "This account uses Google Sign-In. Please continue with Google." },
        { status: 400 }
      );
    }

    const isValid = verifyPassword(password, userRow.password_hash);
    if (!isValid) {
      return NextResponse.json({ error: "Invalid credentials." }, { status: 401 });
    }

    const sessionUser = mapUserRowToSession(userRow);
    await createSessionCookie(sessionUser);

    return NextResponse.json({ user: sessionUser });
  } catch (error) {
    console.error("Login error:", error);
    return NextResponse.json({ error: "Unexpected error during sign in." }, { status: 500 });
  }
}
