"use client";

/**
 * What a visit's page still says about the save that opened it: that it is saved and which place it is, "Saved without
 * the pin." with Add it (the browser is asked where the phone is only on that tap), and "1 photo not sent. Send it" for
 * photos the server has not answered for (photo-store.ts keeps them on this device). Nothing is drawn otherwise.
 *
 * A photo is sent to the place it was given, and one the visit already has is not sent again (stillUnsent), so it is
 * never there twice. A tap while they are on their way does nothing. `onChanged` is the page's refresh, once they are.
 */
import { useEffect, useRef, useState } from "react";
import { draftOfVisit, type VisitPhoto, type VisitView } from "@/lib/places";
import { Button } from "@/components/ui/Button";
import { newClientId } from "./client-id";
import { LOCATING, whereNow } from "./locate";
import { forgetUnsent, keepUnsent, readUnsent, stillUnsent, type UnsentPhoto } from "./photo-store";
import { dropNote, savedLineOf, savedNote } from "./saved-note";
import { uploadPhoto } from "./upload";
import type { UploadPhoto, VisitFormActions } from "./types";

const UNREACHABLE = "Couldn't reach the server. Try again.";
export const NO_PIN = "Saved without the pin.";

/** '1 photo not sent.' */
export const notSentLineOf = (n: number): string => `${n} ${n === 1 ? "photo" : "photos"} not sent.`;

export function VisitAfter({ visit, others, photos, updateVisit, upload = uploadPhoto, onChanged }: { visit: VisitView; others: number; photos: readonly VisitPhoto[]; updateVisit?: VisitFormActions["updateVisit"]; upload?: UploadPhoto; onChanged?: () => void }) {
  // Only a save made in this page load has a note, so the server and a reload draw none.
  const [note] = useState(() => savedNote(visit.id));
  useEffect(() => dropNote(visit.id), [visit.id]);
  return (
    <>
      {note && (
        <p className="t-body pl-note" role="status">
          {savedLineOf(note, others)}
        </p>
      )}
      <NotSent visitId={visit.id} photos={photos} upload={upload} onChanged={onChanged} />
      {note?.noPin && visit.location === null && updateVisit && <AddPin visit={visit} photos={photos} updateVisit={updateVisit} />}
    </>
  );
}

function AddPin({ visit, photos, updateVisit }: { visit: VisitView; photos: readonly VisitPhoto[]; updateVisit: VisitFormActions["updateVisit"] }) {
  const [state, setState] = useState<"idle" | "looking" | "saving">("idle");
  const [error, setError] = useState<string | null>(null);
  const asked = useRef(0);
  useEffect(
    () => () => {
      asked.current++;
    },
    []
  );
  function add() {
    const no = ++asked.current;
    setError(null);
    setState("looking");
    whereNow((at, said) => {
      if (no !== asked.current) return;
      if (!at) {
        setState("idle");
        setError(said);
        return;
      }
      setState("saving");
      void (async () => {
        const { placeName, address, visitedLocal, kind, ratings, tags, summary } = draftOfVisit(visit, photos);
        let line: string | null = null;
        try {
          // No photo is touched (null): one still on this device keeps its place in the visit.
          const res = await updateVisit(visit.id, { placeName, address, visitedLocal, kind, ratings, tags, summary, location: at, clientId: newClientId() }, null, { refresh: true });
          if (!res.ok) line = res.error;
        } catch {
          line = UNREACHABLE;
        }
        // Saved: the page comes back with the pin in its place, and this goes.
        if (line !== null) {
          setState("idle");
          setError(line);
        }
      })();
    });
  }
  return (
    <div className="pl-after">
      <p className="t-meta pl-note" role="status">
        {state === "looking" ? LOCATING : state === "saving" ? "Saving the pin…" : NO_PIN}
      </p>
      {state === "looking" ? (
        <Button
          variant="quiet"
          onClick={() => {
            asked.current++;
            setState("idle");
          }}
        >
          Stop looking
        </Button>
      ) : (
        <Button variant="secondary" icon="pin" onClick={add} disabled={state === "saving"}>
          Add it
        </Button>
      )}
      {error && (
        <p className="t-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function NotSent({ visitId, photos, upload, onChanged }: { visitId: string; photos: readonly VisitPhoto[]; upload: UploadPhoto; onChanged?: () => void }) {
  const [left, setLeft] = useState<readonly UnsentPhoto[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const sending = useRef(false);
  const ids = photos.map((p) => p.full.id).join(" ");
  useEffect(() => {
    let here = true;
    void readUnsent(visitId).then((kept) => {
      if (!here || sending.current) return;
      const still = stillUnsent(kept, photos);
      setLeft(still);
      if (kept.length > 0 && still.length === 0) void forgetUnsent(visitId);
    });
    return () => {
      here = false;
    };
    // `ids` says which photos the page was drawn with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visitId, ids]);

  async function send() {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    let rest = left;
    let line: string | null = null;
    let any = false;
    // Their places first: a page closed half way sends each to the same one again.
    void keepUnsent(visitId, rest);
    for (const p of left) {
      let res: Awaited<ReturnType<UploadPhoto>>;
      try {
        res = await upload(visitId, p.ord, p.photo);
      } catch {
        res = { ok: false, error: UNREACHABLE };
      }
      if (!res.ok) {
        line = res.error;
        continue;
      }
      any = true;
      rest = rest.filter((x) => x !== p);
      void keepUnsent(visitId, rest);
    }
    sending.current = false;
    setLeft(rest);
    setBusy(false);
    setError(line);
    setSent(rest.length === 0);
    if (any) onChanged?.();
  }

  if (left.length === 0) {
    return sent ? (
      <p className="t-meta pl-note" role="status">
        Sent.
      </p>
    ) : null;
  }
  return (
    <div className="pl-after">
      <p className="t-meta pl-note" role="status">
        {busy ? "Sending…" : notSentLineOf(left.length)}
      </p>
      <Button variant="secondary" onClick={() => void send()} disabled={busy}>
        {left.length === 1 ? "Send it" : "Send them"}
      </Button>
      <Button
        variant="quiet"
        disabled={busy}
        onClick={() => {
          setLeft([]);
          void forgetUnsent(visitId);
        }}
      >
        Leave {left.length === 1 ? "it" : "them"} out
      </Button>
      {error && (
        <p className="t-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
