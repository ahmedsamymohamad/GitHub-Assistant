import { SignJWT, jwtVerify } from "jose";
import type { AuthProvider, SessionUser } from "@/types";

export const SESSION_COOKIE_NAME = "gh_explorer_session";
export const GOOGLE_OAUTH_STATE_COOKIE = "gh_google_oauth_state";
const SESSION_DURATION_SECONDS = 60 * 60 * 24 * 7; // 7 days

function getSecretKey(): Uint8Array {
  const secret = process.env.AUTH_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("AUTH_SECRET environment variable must be set in production.");
    }
    return new TextEncoder().encode("dev-only-insecure-secret-change-in-env");
  }
  return new TextEncoder().encode(secret);
}

interface TokenPayload {
  sub: string;
  email: string;
  username: string;
  name: string | null;
  avatarUrl: string | null;
  authProvider: AuthProvider;
}

export async function signSessionToken(user: SessionUser): Promise<string> {
  const key = getSecretKey();
  return new SignJWT({
    email: user.email,
    username: user.username,
    name: user.name,
    avatarUrl: user.avatarUrl,
    authProvider: user.authProvider,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DURATION_SECONDS}s`)
    .sign(key);
}

export async function verifySessionToken(token: string): Promise<SessionUser | null> {
  try {
    const key = getSecretKey();
    const { payload } = await jwtVerify(token, key, {
      algorithms: ["HS256"],
    });
    const typed = payload as unknown as Partial<TokenPayload>;
    if (!typed.sub || !typed.email || !typed.username) {
      return null;
    }
    return {
      id: typed.sub,
      email: typed.email,
      username: typed.username,
      name: typed.name ?? null,
      avatarUrl: typed.avatarUrl ?? null,
      authProvider: typed.authProvider ?? "credentials",
    };
  } catch {
    return null;
  }
}

export function getSessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_DURATION_SECONDS,
  };
}
