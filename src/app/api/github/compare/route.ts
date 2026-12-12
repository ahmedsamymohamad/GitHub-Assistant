import { NextResponse, type NextRequest } from "next/server";
import { requireCurrentUser, UnauthorizedError } from "@/lib/auth";
import { fetchUserComparisonMetrics, GitHubApiError } from "@/lib/github";

export async function GET(request: NextRequest) {
  try {
    await requireCurrentUser();

    const userA = request.nextUrl.searchParams.get("userA")?.trim();
    const userB = request.nextUrl.searchParams.get("userB")?.trim();

    if (!userA || !userB) {
      return NextResponse.json(
        { error: "Both userA and userB GitHub usernames are required." },
        { status: 400 }
      );
    }

    const [metricsA, metricsB] = await Promise.all([
      fetchUserComparisonMetrics(userA),
      fetchUserComparisonMetrics(userB),
    ]);

    return NextResponse.json({ userA: metricsA, userB: metricsB });
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    if (error instanceof GitHubApiError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("GitHub compare route error:", error);
    return NextResponse.json({ error: "Failed to compare GitHub users." }, { status: 500 });
  }
}
