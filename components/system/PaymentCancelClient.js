"use client";

import { useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { useAuthUser } from "@/lib/use-auth-user";
import PaymentCancelled from "./PaymentCancelled";

function buildReturnPath(pathname, searchParams) {
  const query = searchParams.toString();
  return query ? `${pathname}?${query}` : pathname;
}

export default function PaymentCancelClient() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const bookingId = searchParams.get("booking_id");
  const { user, isPending } = useAuthUser();
  const [isRetrying, setIsRetrying] = useState(false);

  const returnPath = buildReturnPath(pathname, searchParams);
  const signInHref = `/sign-in?redirect=${encodeURIComponent(returnPath)}`;

  async function handleRetry() {
    if (isRetrying || isPending) return;
    if (!bookingId) {
      toast.error("No booking was found for this payment. Open My Bookings to try again.");
      return;
    }
    if (!user) {
      toast.error("Please sign in to try this payment again.");
      return;
    }

    setIsRetrying(true);
    try {
      const { url } = await apiFetch("/api/payments/create-checkout-session", {
        method: "POST",
        body: { bookingId }, // the server reloads the amount from MongoDB
      });
      if (!url) throw new Error("Stripe did not return a checkout URL");
      window.location.assign(url);
    } catch (err) {
      if (err?.status === 401 || err?.message === "Please sign in again") {
        toast.error("Please sign in to try this payment again.");
      } else {
        toast.error(err.message || "Could not start the payment");
      }
      setIsRetrying(false);
    }
  }

  if (isPending) {
    return <PaymentCancelled onRetry={null} isRetrying={false} />;
  }

  if (!user) {
    return <PaymentCancelled unauthenticated signInHref={signInHref} />;
  }

  return (
    <PaymentCancelled
      onRetry={bookingId ? handleRetry : null}
      isRetrying={isRetrying}
    />
  );
}
