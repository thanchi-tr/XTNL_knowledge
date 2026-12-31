"use client";

/**
 * The pages' bindings: the list, the form and a visit's page with the router (a saved check-in opens its visit; a
 * deleted one goes back to Visits). Only these call useRouter, so the checks and the fixtures render PlacesList,
 * PlaceForm and VisitDetail with no router. Every URL here is a path with an id, never a value.
 *
 * The pages are force-dynamic, so a tap on a link reads them fresh. Back does not: the router keeps every page it has
 * drawn and shows it again as it was, however old, until a refresh clears them. So every write here ends in a
 * refresh, and the form and a deleted visit never stay behind in the history, so Back never reopens a form that is
 * saved or cancelled (after-write.ts).
 */
import { useEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { PLACES_PATH, visitHref } from "@/lib/places";
import { Button } from "@/components/ui/Button";
import { useDayTurn } from "@/components/ui/useDayTurn";
import { PlaceForm } from "./PlaceForm";
import { PlacesList } from "./PlacesList";
import { VisitDetail } from "./VisitDetail";
import { afterWrite } from "./after-write";

type ListProps = Omit<Parameters<typeof PlacesList>[0], "retry">;
type FormProps = Omit<Parameters<typeof PlaceForm>[0], "onDone" | "onUnsent" | "onCancel" | "keepDraft" | "encode" | "upload">;
type DetailProps = Omit<Parameters<typeof VisitDetail>[0], "onDeleted" | "onChanged" | "upload" | "retry">;

/** afterWrite with this page's router. If the user has left while a write was sent, they stay where they are. */
function useAfterWrite(): (to: string | null) => void {
  const router = useRouter();
  const here = useRef(false);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  return (to) => afterWrite(router, to, () => here.current);
}

/**
 * Try again, under a line that says the read failed: it reads the page again. It keeps the focus while it runs, and
 * when the page arrives and this goes, the focus moves to the page's heading rather than nowhere.
 */
export function RetryLoad() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const pressed = useRef(false);
  useEffect(
    () => () => {
      if (!pressed.current || (document.activeElement && document.activeElement !== document.body)) return;
      const heading = document.querySelector<HTMLElement>(".pl-page h2");
      if (!heading) return;
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    },
    []
  );
  return (
    <Button
      variant="secondary"
      aria-disabled={pending || undefined}
      onClick={() => {
        if (pending) return;
        pressed.current = true;
        startTransition(() => router.refresh());
      }}
    >
      {pending ? "Trying again…" : "Try again"}
    </Button>
  );
}

export function PlacesListRoute(props: ListProps) {
  // Today and Yesterday turn over at 04:00: a list left open asks for the new day.
  useDayTurn(props.view.today);
  return <PlacesList {...props} retry={<RetryLoad />} />;
}

export function PlaceFormRoute(props: FormProps) {
  const after = useAfterWrite();
  return <PlaceForm {...props} keepDraft onDone={(id) => after(visitHref(id))} onUnsent={() => after(null)} onCancel={() => after(props.cancelHref)} />;
}

export function VisitDetailRoute(props: DetailProps) {
  const after = useAfterWrite();
  useDayTurn(props.detail.today);
  return <VisitDetail {...props} onDeleted={() => after(PLACES_PATH)} onChanged={() => after(null)} retry={<RetryLoad />} />;
}
