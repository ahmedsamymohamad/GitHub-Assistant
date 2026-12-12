import { NextResponse, type NextRequest } from "next/server";
import { requireCurrentUser, UnauthorizedError } from "@/lib/auth";
import {
  fetchAllUserRepos,
  fetchGitHubUser,
  GitHubApiError,
} from "@/lib/github";

export async function GET(request: NextRequest) {
  try {
    await requireCurrentUser();

    const username = request.nextUrl.searchParams.get("username")?.trim();
    if (!username) {
      return NextResponse.json({ error: "GitHub username is required." }, { status: 400 });
    }

    const [user, repos] = await Promise.all([
      fetchGitHubUser(username),
      fetchAllUserRepos(username),
    ]);

    return NextResponse.json({ user, repos });
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    if (error instanceof GitHubApiError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("GitHub user route error:", error);
    return NextResponse.json({ error: "Failed to fetch GitHub profile." }, { status: 500 });
  }
}
