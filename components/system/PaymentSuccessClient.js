"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { useAuthUser } from "@/lib/use-auth-user";
import PaymentResult from "./PaymentResult";

function buildReturnPath(pathname, searchParams) {
  const query = searchParams.toString();
  return query ? `${pathname}?${query}` : pathname;
}

export default function PaymentSuccessClient() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const sessionId = searchParams.get("session_id");
  const { user, isPending } = useAuthUser();
  const [state, setState] = useState({ status: "verifying" });
  const verifiedSessionRef = useRef(null);

  const returnPath = buildReturnPath(pathname, searchParams);
  const signInHref = `/sign-in?redirect=${encodeURIComponent(returnPath)}`;

  useEffect(() => {
    if (isPending) return;
    if (!user) return;
    if (!sessionId) return;
    // Prevent duplicate verification (e.g. StrictMode remount or rerender).
    if (verifiedSessionRef.current === sessionId) return;
    verifiedSessionRef.current = sessionId;

    let active = true;
    apiFetch(`/api/payments/verify?session_id=${encodeURIComponent(sessionId)}`)
      .then(({ payment, stripePaymentStatus }) => {
        if (!active) return;
        if (payment?.paymentStatus !== "paid") {
          setState({
            status: "error",
            message:
              stripePaymentStatus === "unpaid"
                ? "This payment was not completed. Your booking is still waiting for payment — you can try again from My Bookings."
                : "We have not confirmed this payment with Stripe yet. Check My Bookings before trying again.",
          });
          return;
        }
        setState({
          status: "success",
          amount: payment.amount,
          transactionId: payment.transactionId,
          serviceTitle: payment.serviceTitle,
        });
      })
      .catch((error) => {
        if (!active) return;
        if (error?.status === 401 || error?.message === "Please sign in again") {
          // Session expired/missing: let the user sign in and return here.
          verifiedSessionRef.current = null;
          setState({ status: "unauthenticated" });
          return;
        }
        setState({ status: "error", message: error.message });
      });
    return () => {
      active = false;
    };
  }, [isPending, user, sessionId]);

  if (isPending) {
    return <PaymentResult status="verifying" />;
  }

  if (!sessionId) {
    return <PaymentResult status="error" message="No payment session was found." />;
  }

  if (!user) {
    return (
      <PaymentResult
        status="unauthenticated"
        signInHref={signInHref}
        message="Sign in to confirm this Stripe payment and view your receipt. Your payment session will still be verified after you return."
      />
    );
  }

  return <PaymentResult {...state} signInHref={signInHref} />;
}
