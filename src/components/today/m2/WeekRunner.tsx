"use client";

import "../today.css";
import Link from "next/link";
import type { ReactNode } from "react";
import type { Material } from "@/lib/materials";
import type { WhatMoved } from "@/lib/celebration-types";
import { REVIEW_STEPS } from "@/lib/rituals";
import { FocusMode } from "@/components/shell/FocusMode";
import { Button, IconButton } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { CurrencyGlyph, Icon, Sigil, type TrackSigil } from "@/components/ui/Icon";
import { Medallion } from "@/components/ui/Medallion";
import { SegmentStrip, type Segment } from "@/components/ui/Meter";
import { formatAmount } from "@/components/ui/format";

/**
 * The weekly review as a runner (focus mode: no shell, max 560, exit
 * top-left, progress on top, actions in the thumb zone) with six skippable
 * steps — The week, Inbox to zero, Goals check-in, Owed, Next week, and the
 * main quest's Sprint (blueprint P15; only with a main quest) — ending
 * on the WEEK CARD when the reviewed week is judged (m2-refit.md F14).
 * Presentational: the caller owns the step and every number. The live
 * wiring is components/home/WeekReview.tsx (/today/week?view=run); the
 * fixtures are on /dev/style/today.
 *
 * The review covers rituals.ts reviewedWeek(today): Saturday and Sunday the
 * week being finished, Monday to Wednesday the week just ended. Its first
 * step states only what settlement has judged, never a verdict the M5 judge
 * has not written. Before Duty's launch day Owed does not run (rituals.ts
 * reviewPlanOf): the caller passes the steps that do, and the progress
 * counts only those ("2 of 4"), each keeping its own number.
 */
export const WEEK_STEPS = REVIEW_STEPS.map((s) => s.name);

export function WeekRunner({
  step,
  steps = REVIEW_STEPS,
  onNext,
  onSkip,
  exitHref = "/today",
  focus = true,
  doneLabel = "Back to Today",
  children,
}: {
  /** A step's fixed number (1..6); past the last that runs is the week card. */
  step: number;
  /** The steps that run, in order (rituals.ts reviewPlanOf); all six by default. */
  steps?: readonly { n: number; name: string }[];
  onNext: () => void;
  onSkip: () => void;
  exitHref?: string;
  /** Render <FocusMode/> (the chrome steps aside). Off inside /dev/style. */
  focus?: boolean;
  /** The one button at the end. */
  doneLabel?: string;
  children: ReactNode;
}) {
  const segs: Segment[] = steps.map((s) => (s.n < step ? "on" : s.n === step ? "cur" : "off"));
  const last = steps.length > 0 ? steps[steps.length - 1].n : 0;
  const done = step > last;
  const at = steps.findIndex((s) => s.n === step);
  return (
    <div className="wr">
      {focus && <FocusMode />}
      <div className="wr-top">
        {exitHref ? (
          <Link href={exitHref} className="icon-btn" aria-label="Leave this look back. Where you are is kept">
            <Icon name="x" />
          </Link>
        ) : (
          <IconButton icon="x" label="Leave this look back. Where you are is kept" />
        )}
        <SegmentStrip segs={segs} tall label={done ? "Your week, done" : `Step ${at + 1} of ${steps.length}: ${steps[at]?.name ?? ""}`} />
        <span className="t-meta num">{done ? "Done" : `${at + 1} of ${steps.length}`}</span>
      </div>
      <section className="wr-step">{children}</section>
      <div className="wr-spacer" />
      <div className="wr-nav">
        {!done && (
          <Button variant="quiet" size="lg" onClick={onSkip}>
            Skip
          </Button>
        )}
        {done && exitHref ? (
          <Button variant="primary" size="lg" className="wr-grow" href={exitHref}>
            {doneLabel}
          </Button>
        ) : (
          <Button variant="primary" size="lg" className="wr-grow" onClick={onNext}>
            {done ? doneLabel : step === last ? "Finish" : "Next"}
          </Button>
        )}
      </div>
    </div>
  );
}

/** One track's line in "Last week". */
export function WeekTrack({ track, name, detail, kept, held }: { track: TrackSigil; name: string; detail: string; kept: boolean; held?: boolean }) {
  return (
    <div className="wr-tr">
      <Sigil track={track} />
      <div>
        <b>{name}</b>
        <div className="t-meta">{detail}</div>
      </div>
      {kept ? (
        <Chip tone="kept">Kept</Chip>
      ) : held ? (
        <Chip tone="held" held="rest">
          Held
        </Chip>
      ) : (
        <Chip>Not kept</Chip>
      )}
    </div>
  );
}

/**
 * The WEEK CARD, which IS the week's Tier 2 Seal (one per week, not one per
 * track): "3 of 4 tracks kept" ("· 1 held" when a track's week was held),
 * the track chips (kept, held with its hatch, or quiet), the exact MP paid
 * (1.5 per kept track) and What moved. It renders in the runner with no
 * button of its own; L3's presenter merges it rather than stacking a second
 * Seal. A held week is never shown as 'not kept': it bridges the kept-week
 * streak (life-tracks weekMarkOf).
 */
export function WeekCard({
  eyebrow,
  kept,
  total,
  tracks,
  mp,
  line,
  what,
  material = "silver",
  sweep,
}: {
  /** "Week 40 · settled Sunday". */
  eyebrow: string;
  kept: number;
  total: number;
  /** held (M2, optional): the track's week was held (life-tracks weekMarkOf), not missed. */
  tracks: { track: TrackSigil; name: string; kept: boolean; held?: boolean }[];
  /** Exact MP paid for the kept tracks. */
  mp: number;
  /** "1.5 per kept track · Duty's kept-week streak is 9." */
  line: string;
  what: WhatMoved[];
  material?: Material;
  /** Play the card sweep (the T2 visual; Still shows it settled). */
  sweep?: boolean;
}) {
  const held = tracks.filter((t) => !t.kept && t.held).length;
  const heading = `${kept} of ${total} tracks kept${held > 0 ? ` · ${held} held` : ""}`;
  return (
    <div className={`card weekcard${sweep ? " sweep go" : ""}`} aria-labelledby="weekcard-h">
      <Medallion material={material} numeral={kept} label={heading} />
      <p className="t-eyebrow">{eyebrow}</p>
      <h2 id="weekcard-h">{heading}</h2>
      <div className="kw">
        {tracks.map((t) =>
          !t.kept && t.held ? (
            <Chip key={t.name} tone="held" held="rest" sigil={t.track}>
              {t.name} · held
            </Chip>
          ) : (
            <Chip key={t.name} tone={t.kept ? "kept" : "quiet"} sigil={t.track}>
              {t.name}
            </Chip>
          )
        )}
      </div>
      <p className="t-meta">
        Paid{" "}
        <b className="ink-0 cur">
          <CurrencyGlyph kind="mp" />
          <span className="num">{formatAmount(mp)} MP</span>
        </b>{" "}
        · {line}
      </p>
      {what.length > 0 && (
        <div className="what">
          <p className="t-eyebrow">What moved</p>
          <ul>
            {what.map((w) => (
              <li key={w.label}>
                <span>{w.label}</span>
                <b>{w.value}</b>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
