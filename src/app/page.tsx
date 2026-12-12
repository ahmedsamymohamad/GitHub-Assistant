import { redirect } from "next/navigation";
import { ExplorerWorkspace } from "@/components/ExplorerWorkspace";
import { Navbar } from "@/components/Navbar";
import { getCurrentUser } from "@/lib/auth";
import { fetchAllUserRepos, fetchGitHubUser } from "@/lib/github";
import { getSupabaseDb, isSupabaseConfigured } from "@/lib/supabase";
import type { GitHubRepo, GitHubUser, SavedNote } from "@/types";

export const dynamic = "force-dynamic";

interface HomePageProps {
  searchParams: Promise<{ user?: string }>;
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  const params = await searchParams;
  const initialUsername = params.user?.trim() ?? "";

  let initialNotes: SavedNote[] = [];
  if (isSupabaseConfigured()) {
    const db = getSupabaseDb();
    const { data } = await db
      .from("notes")
      .select(
        "id, user_id, target_type, github_username, repo_name, title, content, created_at, updated_at"
      )
      .eq("user_id", user.id)
      .order("updated_at", { ascending: false })
      .returns<SavedNote[]>();

    initialNotes = data ?? [];
  }

  let initialProfile: GitHubUser | null = null;
  let initialRepos: GitHubRepo[] = [];
  let initialError: string | null = null;

  if (initialUsername) {
    try {
      const [ghUser, ghRepos] = await Promise.all([
        fetchGitHubUser(initialUsername),
        fetchAllUserRepos(initialUsername),
      ]);
      initialProfile = ghUser;
      initialRepos = ghRepos;
    } catch (err) {
      initialError =
        err instanceof Error ? err.message : "Could not load GitHub user.";
    }
  }

  return (
    <div className="min-h-screen bg-[#090d16]">
      <Navbar user={user} />
      <main>
        <ExplorerWorkspace
          initialNotes={initialNotes}
          initialUsername={initialUsername}
          initialProfile={initialProfile}
          initialRepos={initialRepos}
          initialError={initialError}
        />
      </main>
    </div>
  );
}
