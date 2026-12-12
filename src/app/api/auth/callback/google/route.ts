import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { createSessionCookie, mapUserRowToSession, type AppUserRow } from "@/lib/auth";
import { GOOGLE_OAUTH_STATE_COOKIE } from "@/lib/auth-token";
import { getSupabaseDb, isSupabaseConfigured } from "@/lib/supabase";

interface GoogleTokenResponse {
  access_token?: string;
  error?: string;
}

interface GoogleUserInfo {
  sub: string;
  email: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
}

async function buildUniqueUsername(email: string): Promise<string> {
  const db = getSupabaseDb();
  const baseRaw = email.split("@")[0]?.replace(/[^a-zA-Z0-9_-]/g, "") || "user";
  const base = baseRaw.slice(0, 20).length >= 3 ? baseRaw.slice(0, 20) : `user_${baseRaw}`;

  const { data: existing } = await db
    .from("app_users")
    .select("id")
    .ilike("username", base)
    .maybeSingle();

  if (!existing) {
    return base;
  }

  const suffix = randomBytes(3).toString("hex");
  return `${base}_${suffix}`.slice(0, 30);
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const oauthError = searchParams.get("error");

  const cookieStore = await cookies();
  const expectedState = cookieStore.get(GOOGLE_OAUTH_STATE_COOKIE)?.value;
  cookieStore.delete(GOOGLE_OAUTH_STATE_COOKIE);

  if (oauthError) {
    return NextResponse.redirect(new URL("/login?error=google_cancelled", request.url));
  }

  if (!code || !state || !expectedState || state !== expectedState) {
    return NextResponse.redirect(new URL("/login?error=google_state_mismatch", request.url));
  }

  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;

  if (!clientId || !clientSecret || !isSupabaseConfigured()) {
    return NextResponse.redirect(new URL("/login?error=google_not_configured", request.url));
  }

  try {
    const origin = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || request.nextUrl.origin;
    const redirectUri = `${origin}/api/auth/callback/google`;

    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
    });

    const tokenData = (await tokenRes.json()) as GoogleTokenResponse;
    if (!tokenRes.ok || !tokenData.access_token) {
      return NextResponse.redirect(new URL("/login?error=google_token_failed", request.url));
    }

    const userInfoRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });

    if (!userInfoRes.ok) {
      return NextResponse.redirect(new URL("/login?error=google_profile_failed", request.url));
    }

    const profile = (await userInfoRes.json()) as GoogleUserInfo;
    if (!profile.email || !profile.sub) {
      return NextResponse.redirect(new URL("/login?error=google_profile_incomplete", request.url));
    }

    const email = profile.email.toLowerCase();
    const db = getSupabaseDb();

    // Check by google_id first, then by email to link existing credentials account cleanly
    let { data: existingUser } = await db
      .from("app_users")
      .select("id, email, username, name, avatar_url, password_hash, auth_provider, google_id")
      .eq("google_id", profile.sub)
      .maybeSingle<AppUserRow>();

    if (!existingUser) {
      const { data: emailMatch } = await db
        .from("app_users")
        .select("id, email, username, name, avatar_url, password_hash, auth_provider, google_id")
        .eq("email", email)
        .maybeSingle<AppUserRow>();
      existingUser = emailMatch;
    }

    let userRow: AppUserRow;

    if (existingUser) {
      const nextProvider =
        existingUser.auth_provider === "credentials" || existingUser.password_hash
          ? "both"
          : "google";

      const { data: updated, error: updateError } = await db
        .from("app_users")
        .update({
          google_id: profile.sub,
          name: existingUser.name ?? profile.name ?? null,
          avatar_url: profile.picture ?? existingUser.avatar_url ?? null,
          auth_provider: nextProvider,
        })
        .eq("id", existingUser.id)
        .select("id, email, username, name, avatar_url, password_hash, auth_provider, google_id")
        .single<AppUserRow>();

      if (updateError || !updated) {
        return NextResponse.redirect(new URL("/login?error=google_db_error", request.url));
      }
      userRow = updated;
    } else {
      const username = await buildUniqueUsername(email);
      const { data: created, error: insertError } = await db
        .from("app_users")
        .insert({
          email,
          username,
          name: profile.name ?? null,
          avatar_url: profile.picture ?? null,
          google_id: profile.sub,
          auth_provider: "google",
        })
        .select("id, email, username, name, avatar_url, password_hash, auth_provider, google_id")
        .single<AppUserRow>();

      if (insertError || !created) {
        return NextResponse.redirect(new URL("/login?error=google_db_error", request.url));
      }
      userRow = created;
    }

    await createSessionCookie(mapUserRowToSession(userRow));
    return NextResponse.redirect(new URL("/", request.url));
  } catch (error) {
    console.error("Google OAuth callback error:", error);
    return NextResponse.redirect(new URL("/login?error=google_unexpected", request.url));
  }
}
