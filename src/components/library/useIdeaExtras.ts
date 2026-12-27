"use client";

/**
 * The open idea's history strip and other wordings, read when it opens: the
 * Field page's idea sheet (the Library's own sheet reads them inline, the
 * same way). History is kept per idea once read; the wordings are read afresh
 * on every open (an edit in the sheet changes them). Each is null while it loads and "failed" when it couldn't be
 * read, so neither "no reviews" nor "no other wordings" is said of a card nobody could look at. Opening it again retries.
 */
import { useEffect, useState } from "react";
import { ideaHistory, ideaVariants } from "@/app/actions/ideas";
import type { Loaded } from "./IdeaDetail";
import { historyOf, type IdeaHistory } from "./library-model";

export function useIdeaExtras(openId: string | null): { history: Loaded<IdeaHistory>; variants: Loaded<readonly string[]> } {
  const [histories, setHistories] = useState<Record<string, IdeaHistory>>({});
  const [unread, setUnread] = useState(false);
  const [variants, setVariants] = useState<Loaded<string[]>>(null);
  const [openWas, setOpenWas] = useState(openId);
  if (openWas !== openId) {
    setOpenWas(openId);
    setUnread(false);
    setVariants(null);
  }
  useEffect(() => {
    if (!openId || histories[openId]) return;
    let cancelled = false;
    ideaHistory(openId)
      .then((rows) => {
        if (!cancelled) setHistories((h) => ({ ...h, [openId]: historyOf(rows) }));
      })
      .catch(() => {
        if (!cancelled) setUnread(true);
      });
    return () => {
      cancelled = true;
    };
  }, [openId, histories]);

  useEffect(() => {
    if (!openId) return;
    let cancelled = false;
    ideaVariants(openId)
      .then((list) => {
        if (!cancelled) setVariants(list ?? "failed");
      })
      .catch(() => {
        if (!cancelled) setVariants("failed");
      });
    return () => {
      cancelled = true;
    };
  }, [openId]);

  return {
    history: openId ? (histories[openId] ?? (unread ? "failed" : null)) : null,
    variants: openId ? variants : null,
  };
}
