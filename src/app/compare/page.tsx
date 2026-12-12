import { redirect } from "next/navigation";
import { CompareWorkspace } from "@/components/CompareWorkspace";
import { Navbar } from "@/components/Navbar";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function ComparePage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  return (
    <div className="min-h-screen bg-[#090d16]">
      <Navbar user={user} />
      <main>
        <CompareWorkspace />
      </main>
    </div>
  );
}
