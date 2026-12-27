import { redirect } from "next/navigation";
import { dashboardFor } from "@/lib/auth-helpers";
import {
  getServerAuthSession,
  SERVER_AUTH_STATUS,
} from "@/lib/server-auth";

// Auth checks require request headers/cookies; allow blocking render.
export const instant = false;

function SessionError() {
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

export default async function TechnicianDashboardLayout({ children }) {
  const { status, session } = await getServerAuthSession();
  const user = session?.user;

  if (status === SERVER_AUTH_STATUS.UNKNOWN_ERROR) {
    return <SessionError />;
  }

  if (status === SERVER_AUTH_STATUS.UNAUTHENTICATED || !user) {
    redirect("/sign-in");
  }

  if (user.role !== "technician") redirect(dashboardFor(user.role));
  return children;
}
