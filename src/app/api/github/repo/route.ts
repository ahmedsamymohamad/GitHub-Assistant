import { NextResponse, type NextRequest } from "next/server";
import { requireCurrentUser, UnauthorizedError } from "@/lib/auth";
import { fetchRepoGroundingContext, GitHubApiError } from "@/lib/github";

export async function GET(request: NextRequest) {
  try {
    await requireCurrentUser();

    const owner = request.nextUrl.searchParams.get("owner")?.trim();
    const repo = request.nextUrl.searchParams.get("repo")?.trim();

    if (!owner || !repo) {
      return NextResponse.json(
        { error: "Both owner and repo query parameters are required." },
        { status: 400 }
      );
    }

    const context = await fetchRepoGroundingContext(owner, repo);
    return NextResponse.json({ context });
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    if (error instanceof GitHubApiError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("GitHub repo detail error:", error);
    return NextResponse.json({ error: "Failed to fetch repository details." }, { status: 500 });
  }
}
