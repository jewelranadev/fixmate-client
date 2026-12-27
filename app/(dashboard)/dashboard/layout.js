// Dashboard route group layout: DashboardShell (sidebar + top bar).
// Deliberately NO public Navbar/Footer here — separate chrome per A03.

import { redirect } from "next/navigation";
import DashboardGuard from "@/components/dashboard/DashboardGuard";
import DashboardShell from "@/components/layout/DashboardShell";
import {
  getServerAuthSession,
  SERVER_AUTH_STATUS,
} from "@/lib/server-auth";

export const metadata = {
  title: "Dashboard",
};

// Auth checks require request headers/cookies; allow blocking render.
export const instant = false;

export default async function DashboardLayout({ children }) {
  // Server-side defense in depth: proxy.js is the first gate, but this layout
  // must never render protected dashboard chrome without a verified session.
  const { status } = await getServerAuthSession();

  if (status === SERVER_AUTH_STATUS.UNAUTHENTICATED) {
    redirect("/sign-in");
  }

  if (status === SERVER_AUTH_STATUS.UNKNOWN_ERROR) {
    return (
      <main className="mx-auto max-w-lg px-6 py-16 text-center">
        <h1 className="text-2xl font-semibold">Session check failed</h1>
        <p className="mt-3 text-sm text-muted">
          We could not verify your session right now. Please refresh the page.
          If the problem continues, sign in again.
        </p>
        <div className="mt-6 flex items-center justify-center gap-3">
          <a
            href="/sign-in"
            className="inline-flex items-center rounded-field bg-primary px-4 py-2 text-sm font-medium text-white"
          >
            Go to sign in
          </a>
        </div>
      </main>
    );
  }

  return (
    <DashboardGuard>
      <DashboardShell>{children}</DashboardShell>
    </DashboardGuard>
  );
}
