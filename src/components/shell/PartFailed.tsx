"use client";

/** A part of a page whose read failed: the one line, and the way to try again. The rest of the page stands. */
import { useTransition } from "react";
import { useRouter } from "next/navigation";

export function PartFailed({ className }: { className?: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  return (
    <p className={["part-failed", className].filter(Boolean).join(" ")} role="status">
      Couldn&apos;t load this.{" "}
      <button type="button" className="link" aria-disabled={busy || undefined} onClick={() => !busy && start(() => router.refresh())}>
        {busy ? "Trying…" : "Try again"}
      </button>
    </p>
  );
}
