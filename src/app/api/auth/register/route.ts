import { NextResponse } from "next/server";
import {
  createSessionCookie,
  hashPassword,
  mapUserRowToSession,
  type AppUserRow,
} from "@/lib/auth";
import { getSupabaseDb, isSupabaseConfigured } from "@/lib/supabase";

const USERNAME_REGEX = /^[a-zA-Z0-9_-]{3,30}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: Request) {
  try {
    if (!isSupabaseConfigured()) {
      return NextResponse.json(
        { error: "Database is not configured. Check SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY." },
        { status: 503 }
      );
    }

    const body = (await request.json()) as {
      email?: string;
      username?: string;
      password?: string;
      name?: string;
    };

    const email = body.email?.trim().toLowerCase() ?? "";
    const username = body.username?.trim() ?? "";
    const password = body.password ?? "";
    const name = body.name?.trim() || null;

    if (!EMAIL_REGEX.test(email)) {
      return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
    }
    if (!USERNAME_REGEX.test(username)) {
      return NextResponse.json(
        { error: "Username must be 3-30 characters (letters, numbers, _ or -)." },
        { status: 400 }
      );
    }
    if (password.length < 8) {
      return NextResponse.json(
        { error: "Password must be at least 8 characters long." },
        { status: 400 }
      );
    }

    const db = getSupabaseDb();

    const { data: existingEmail } = await db
      .from("app_users")
      .select("id")
      .eq("email", email)
      .maybeSingle();

    if (existingEmail) {
      return NextResponse.json(
        { error: "An account with this email already exists." },
        { status: 409 }
      );
    }

    const { data: existingUsername } = await db
      .from("app_users")
      .select("id")
      .ilike("username", username)
      .maybeSingle();

    if (existingUsername) {
      return NextResponse.json(
        { error: "This username is already taken." },
        { status: 409 }
      );
    }

    const passwordHash = hashPassword(password);

    const { data: created, error: insertError } = await db
      .from("app_users")
      .insert({
        email,
        username,
        name,
        password_hash: passwordHash,
        auth_provider: "credentials",
      })
      .select("id, email, username, name, avatar_url, password_hash, auth_provider, google_id")
      .single<AppUserRow>();

    if (insertError || !created) {
      return NextResponse.json(
        { error: insertError?.message ?? "Failed to create account." },
        { status: 500 }
      );
    }

    const sessionUser = mapUserRowToSession(created);
    await createSessionCookie(sessionUser);

    return NextResponse.json({ user: sessionUser }, { status: 201 });
  } catch (error) {
    console.error("Register error:", error);
    return NextResponse.json({ error: "Unexpected error during registration." }, { status: 500 });
  }
}
