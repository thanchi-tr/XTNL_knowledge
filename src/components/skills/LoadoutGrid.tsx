"use client";

/**
 * You › Loadout (final-you.html ?tab=loadout): the ten slots as a 5×2 grid.
 *
 *   Empty slot (dashed "+")  → the bench in a sheet; choosing equips it.
 *   Filled slot              → a sheet that asks: Swap or Unequip. A single tap never detaches.
 *   Equip is Tier 0: the slot fills and glints once, mark() writes the fact to
 *   the live region and the log. Nothing else: the big moment is the unlock.
 *
 * Optimistic: the grid answers on the tap and reconciles with the server
 * (snap back and say why on failure). A set shape assembled for the first
 * time in this browser gets one quiet toast naming it, with the codex one
 * tap away; the codex also has its own button.
 */
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { clearSlot, equipSkill } from "@/app/actions/skills";
import { mark } from "@/lib/celebrate";
import { markSetsSeen, loadSeenSetIds } from "@/lib/combo-discovery";
import { resolveResonance, type ActiveSet } from "@/lib/loadout-sets";
import { GRADE_VISUALS } from "@/lib/resonance-visuals";
import { motionLevel } from "@/lib/motion";
import { emblemTruthOf, outdoneBy } from "@/lib/modifier-display";
import { reach } from "@/lib/reach";
import { depthOf } from "@/lib/skill-form";
import type { Skill } from "@/lib/skill-pool";
import { RANK_META } from "@/lib/skill-visuals";
import { FROZEN_NOTE } from "@/lib/skill-decay";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { EmblemCoin } from "@/components/ui/Crest";
import { HeldGlyph, Icon } from "@/components/ui/Icon";
import { Sheet } from "@/components/ui/Sheet";
import { pushToast } from "@/components/ui/toast-store";
import { cx } from "@/components/ui/cx";
import { ActionError } from "@/components/home/ActionError";
import { SkillLogo } from "./SkillLogo";
import { CodexSheet } from "./ComboCodex";

export interface LoadoutSlotView {
  slot: number;
  skill: Skill | null;
  /** Equipped but requirements no longer met: holds a slot, yields nothing. */
  active: boolean;
  /**
   * Blueprint P28 (D24b): inactive only because an idle attribute's condition lowered a trait: "Frozen · Body 12 days
   * idle · a Body tick thaws it (Physical 120)". It stays owned and in its slot, and practice thaws it. Absent while
   * condition decay is off.
   */
  frozen?: string | null;
}

interface Props {
  slots: LoadoutSlotView[];
  bench: Skill[];
  /** P28: every owned emblem that is frozen (ProgressionState.frozen), for the bench's marks. Absent while decay is off. */
  frozen?: Readonly<Record<string, string>>;
}

type Pick = { mode: "equip"; slot: number } | { mode: "manage"; slot: number } | { mode: "swap"; slot: number } | null;

export function LoadoutGrid({ slots, bench, frozen }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [local, setLocal] = useState(slots);
  const [localBench, setLocalBench] = useState(bench);
  const [last, setLast] = useState({ slots, bench });
  if (last.slots !== slots || last.bench !== bench) {
    setLast({ slots, bench });
    setLocal(slots);
    setLocalBench(bench);
  }
  const [pick, setPick] = useState<Pick>(null);
  const [glint, setGlint] = useState<{ slot: number; n: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [codex, setCodex] = useState(false);
  const glintSeq = useRef(0);
  // Filling or freeing a slot swaps its button for another: the slot takes focus back once it can be pressed again.
  const focusSlot = useRef<number | null>(null);
  const slotList = useRef<HTMLUListElement | null>(null);
  useEffect(() => {
    if (isPending || focusSlot.current === null) return;
    const slot = focusSlot.current;
    focusSlot.current = null;
    const at = document.activeElement;
    if (at === null || at === document.body) slotList.current?.querySelector<HTMLElement>(`[data-slot="${slot}"] button`)?.focus({ preventScroll: true });
  }, [isPending]);

  const active = useMemo(() => local.filter((s) => s.skill && s.active).map((s) => s.skill!), [local]);
  const resonance = useMemo(() => resolveResonance(active), [active]);
  const visual = GRADE_VISUALS[resonance.grade];
  const filled = local.filter((s) => s.skill).length;
  const current = pick ? local.find((s) => s.slot === pick.slot) ?? null : null;
  // What an emblem on the bench would do in the slot being chosen for: a swap takes the other one out first.
  const beside = pick?.mode === "swap" && current?.skill ? active.filter((s) => s.code !== current.skill!.code) : active;

  function announceNewSets(before: ActiveSet[], after: ActiveSet[]) {
    const had = new Set(before.map((s) => s.id));
    const gained = after.filter((s) => !had.has(s.id));
    if (gained.length === 0) return;
    const fresh = new Set(markSetsSeen(gained.map((s) => s.id)));
    for (const s of gained.filter((g) => fresh.has(g.id))) {
      pushToast({
        key: `set:${s.id}`,
        title: `New combination: ${s.name}`,
        body: s.blurb,
        action: { label: "Codex", onAction: () => setCodex(true) },
        holdMs: 8000,
      });
    }
  }

  function equip(slot: number, skill: Skill) {
    setError(null);
    const displaced = local.find((s) => s.slot === slot)?.skill ?? null;
    // P28: a frozen emblem equipped stays frozen (paused) until the server's read; a slot's frozen line goes with its emblem.
    const iced = frozen?.[skill.code] ?? null;
    const next = local.map((s) =>
      s.slot === slot ? { ...s, skill, active: !iced, frozen: iced } : s.skill?.code === skill.code ? { ...s, skill: null, active: false, frozen: null } : s
    );
    const before = resonance.sets;
    setLocal(next);
    setLocalBench((b) => [...b.filter((x) => x.code !== skill.code), ...(displaced ? [displaced] : [])]);
    setPick(null);
    if (motionLevel() !== "still") {
      glintSeq.current += 1;
      setGlint({ slot, n: glintSeq.current });
      window.setTimeout(() => setGlint((g) => (g && g.n === glintSeq.current ? null : g)), 700);
    }
    focusSlot.current = slot;
    startTransition(async () => {
      const res = await reach(() => equipSkill(skill.code, slot));
      if (!res.ok) {
        setError(res.error);
        setLocal(slots);
        setLocalBench(bench);
        return;
      }
      // Said once the server has it: a failed equip is never logged or named a new combination.
      void mark({ kind: "equip", id: `equip:${skill.code}:${slot}`, text: `${skill.name} equipped in slot ${slot + 1}` });
      announceNewSets(before, resolveResonance(next.filter((s) => s.skill && s.active).map((s) => s.skill!)).sets);
      router.refresh();
    });
  }

  function unequip(slot: number) {
    setError(null);
    focusSlot.current = slot;
    const removed = local.find((s) => s.slot === slot)?.skill ?? null;
    setLocal((prev) => prev.map((s) => (s.slot === slot ? { ...s, skill: null, active: false, frozen: null } : s)));
    if (removed) setLocalBench((b) => [...b, removed]);
    setPick(null);
    startTransition(async () => {
      const res = await reach(() => clearSlot(slot));
      if (!res.ok) {
        setError(res.error);
        setLocal(slots);
        setLocalBench(bench);
        return;
      }
      router.refresh();
    });
  }

  const choosing = pick && (pick.mode === "equip" || pick.mode === "swap");

  return (
    <>
      <section className="card pad-l" aria-labelledby="lo-h">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 14, gap: 8 }}>
          <h2 id="lo-h" className="t-body-l" style={{ margin: 0 }}>
            Loadout
          </h2>
          <span className="t-meta num">{filled} of {local.length}</span>
        </div>
        <ul ref={slotList} className="lo-slots">
          {local.map((s) => (
            <li key={s.slot} data-slot={s.slot}>
              {s.skill ? (
                <button
                  type="button"
                  className={cx("lo-slot", !s.active && "dormant", s.frozen && "frozen", glint?.slot === s.slot && "glint")}
                  key={glint?.slot === s.slot ? `g${glint.n}` : "s"}
                  onClick={() => setPick({ mode: "manage", slot: s.slot })}
                  aria-label={`Slot ${s.slot + 1}: ${s.skill.name}${s.active ? "" : s.frozen ? ", frozen" : ", dormant"}. Swap or unequip`}
                  disabled={isPending}
                >
                  <EmblemCoin rank={s.skill.rank} depth={depthOf(s.skill)} size={48}>
                    <SkillLogo skill={s.skill} size={28} animated={false} />
                  </EmblemCoin>
                  {/* P28: owned and dimmed, never locked; the held hue only with its freeze glyph (the word is in the label). */}
                  {s.frozen && <HeldGlyph kind="freeze" className="lo-freeze" />}
                </button>
              ) : (
                <button
                  type="button"
                  className="lo-slot empty"
                  onClick={() => setPick({ mode: "equip", slot: s.slot })}
                  aria-label={`Empty slot ${s.slot + 1}: equip`}
                  disabled={isPending}
                >
                  <Icon name="plus" />
                </button>
              )}
            </li>
          ))}
        </ul>
        <p className="t-meta" style={{ marginTop: 14 }}>
          {resonance.sets.length > 0 ? `${visual.label} · ` : ""}
          {active.length > 0 ? `Emblems here work at ${(resonance.powerShare * 100).toFixed(0)}% of their full strength` : "An emblem works while it is in a slot"}
          {resonance.sets.length > 0 ? ` · ${resonance.sets.map((s) => s.name).join(", ")}` : ". Emblems that belong together make each other stronger."}{" "}
          {active.length > 0 && "A whole number, like two days, always counts in full."}
        </p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 6 }}>
          <Button variant="quiet" icon="grid" onClick={() => setCodex(true)}>
            Combo codex
          </Button>
          {/* From the top, where the ones ready now stand; the paths are open under them. */}
          <Button variant="quiet" icon="star" href="/skills?all=1">
            Unlock more
          </Button>
        </div>
        {error && <ActionError>{error}</ActionError>}
      </section>

      <Sheet
        open={pick?.mode === "manage" && current?.skill != null}
        onClose={() => setPick(null)}
        title={current?.skill ? `Slot ${current.slot + 1}: ${current.skill.name}` : "Slot"}
        description={current?.skill ? `${RANK_META[current.skill.rank].label} · ${emblemTruthOf(current.skill, active).now}` : undefined}
        footer={
          current?.skill ? (
            <>
              <Button variant="secondary" onClick={() => setPick({ mode: "swap", slot: current.slot })} disabled={localBench.length === 0}>
                Swap
              </Button>
              <Button variant="quiet" onClick={() => unequip(current.slot)}>
                Unequip
              </Button>
            </>
          ) : undefined
        }
      >
        {current?.skill && (
          <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
            <EmblemCoin rank={current.skill.rank} depth={depthOf(current.skill)} size={64}>
              <SkillLogo skill={current.skill} size={36} animated={false} />
            </EmblemCoin>
            <div>
              {current.active ? (
                outdoneBy(current.skill, active) ? (
                  <Chip>A stronger one counts</Chip>
                ) : (
                  <Chip tone="kept" icon="check">
                    In effect
                  </Chip>
                )
              ) : current.frozen ? (
                <Chip tone="held" held="freeze" className="frozen-chip">
                  {current.frozen}
                </Chip>
              ) : (
                <Chip tone="owed">Dormant: its requirements lapsed</Chip>
              )}
              <p className="t-meta" style={{ marginTop: 6 }}>
                {current.active
                  ? "Unequipping frees the slot; the emblem stays yours, on the bench."
                  : current.frozen
                    ? FROZEN_NOTE
                    : "It holds a slot and yields nothing until its attribute recovers. Swap it for one that works now."}
              </p>
            </div>
          </div>
        )}
      </Sheet>

      <Sheet
        open={Boolean(choosing)}
        onClose={() => setPick(null)}
        title={pick ? (pick.mode === "swap" ? `Swap slot ${pick.slot + 1}` : `Equip into slot ${pick.slot + 1}`) : "Equip"}
        description={localBench.length > 0 ? `${localBench.length} on the bench` : undefined}
      >
        {localBench.length === 0 && filled === 0 ? (
          <>
            <p className="t-meta">You have no emblems yet. Unlock your first one from a path.</p>
            <Button variant="secondary" icon="star" href="/skills?all=1#all" style={{ marginTop: 12 }}>
              See the paths
            </Button>
          </>
        ) : localBench.length === 0 ? (
          <p className="t-meta">Every emblem you own is equipped. Unlock more from a path to widen the choice.</p>
        ) : (
          <ul className="pick-list">
            {[...localBench]
              .sort((a, b) => depthOf(b) - depthOf(a) || a.name.localeCompare(b.name))
              .map((skill) => (
                <li key={skill.code}>
                  <button type="button" className="pick" onClick={() => pick && equip(pick.slot, skill)} disabled={isPending}>
                    <EmblemCoin rank={skill.rank} depth={depthOf(skill)} size={44}>
                      <SkillLogo skill={skill} size={26} animated={false} />
                    </EmblemCoin>
                    <span style={{ minWidth: 0 }}>
                      <b>{skill.name}</b>
                      <span className="t-meta">
                        {RANK_META[skill.rank].label} · {emblemTruthOf(skill, beside).now}
                      </span>
                      {/* P28: a frozen emblem on the bench says so before it is equipped (it would hold a slot, paused). */}
                      {frozen?.[skill.code] && (
                        <span className="t-meta lo-frozen-note">
                          <HeldGlyph kind="freeze" /> {frozen[skill.code]}
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              ))}
          </ul>
        )}
      </Sheet>

      <CodexSheet open={codex} onClose={() => setCodex(false)} seenIds={codex ? loadSeenSetIds() : new Set<string>()} activeIds={new Set(resonance.sets.map((s) => s.id))} />
    </>
  );
}
