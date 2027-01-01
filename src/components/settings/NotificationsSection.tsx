"use client";

/**
 * Settings › Notifications (2026-10-12; web push for scheduled task reminders, push-client.ts):
 *
 *   This device   the switch turns notifications on or off HERE. On calls enablePush() straight from the tap:
 *                 its first step is the permission prompt, which Safari shows only inside a user gesture, so
 *                 nothing is awaited before it and nothing calls it on load. The line under it is push-client's
 *                 (on, off, blocked in the browser, iPhone outside the Home Screen app, unsupported, not set up).
 *   Send a test   POST /api/push/test: one notification to every device turned on, once a minute (429 says when
 *                 the next one may go). Its answer is one line (testLineOf).
 *
 * The status is read after mount (pushStatus asks nothing and sends nothing); until then the row says it is
 * checking, so the server and the first client render agree. When this browser is on, confirmPush() then saves its
 * subscription to the server again, once: the row there can be gone (a failed send deletes it) while the browser still
 * holds its half. The row keeps saying it is checking until that answers.
 *
 *   Evening reminder (momentum.md §E.7; only once momentum is live, when the page passes `nudge`):
 *                 UserPrefs.nudge through actions/momentum setMomentumNudge. Its words say when it comes: on a
 *                 day with nothing done yet, at most once, at 8 pm, and not again after three unanswered.
 *
 * With no push keys on the server (`configured` false, push-server.ts vapidFor) nothing here could ever work: the section
 * is one line, with no switch and no test button.
 */
import { useEffect, useRef, useState } from "react";
import { PUSH_LINES, confirmPush, disablePush, enablePush, pushStatus, setPushKey, type PushResult } from "@/lib/push-client";
import { MOMENTUM_NUDGE } from "@/lib/momentum";
import { setMomentumNudge } from "@/app/actions/momentum";
import { Button } from "@/components/ui/Button";
import { SectionHeader, Switch } from "@/components/ui/Tabs";

export const NOTIFICATIONS_SECTION_ID = "notifications";
export const TEST_PUSH_API = "/api/push/test";
const CHECKING_LINE = "Checking this device…";
export const TEST_IDLE_LINE = "One test notification to every device you turned on. Once a minute.";
const UNREACHABLE = "Couldn't reach the server. Check the connection and try again.";

/** What /api/push/test answered, as one line. */
export function testLineOf(status: number, body: unknown): string {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const n = (k: string) => (typeof b[k] === "number" && Number.isFinite(b[k]) ? (b[k] as number) : 0);
  if (status === 429) {
    const wait = n("retryAfter");
    return wait > 0 ? `One test a minute. Try again in ${wait} s.` : "One test a minute. Try again shortly.";
  }
  if (status < 200 || status >= 300) return "Couldn't send a test. Try again.";
  if (b.skipped === "no-vapid") return PUSH_LINES["not-configured"];
  if (b.skipped === "no-subscriptions") return "No device has notifications on yet. Turn them on above, then send a test.";
  if (b.skipped === "store-error") return "Couldn't read your devices. Try again.";
  const sent = n("sent");
  const failed = n("failed");
  const removed = n("removed");
  if (sent > 0) {
    const refused = failed + removed > 0 ? ` ${failed + removed} other device${failed + removed === 1 ? "" : "s"} didn't take it.` : "";
    return `Sent to ${sent} device${sent === 1 ? "" : "s"}. It should arrive in a few seconds.${refused}`;
  }
  if (removed > 0) return "That device's subscription had expired and was removed. Turn notifications off and on again.";
  if (failed > 0) return "The push service refused it. Turn notifications off and on again on this device.";
  return "Nothing was sent. Turn notifications on above first.";
}

/** The states the switch can act on; the others are a line that says why (and how, where there is a way). */
const TOGGLES = new Set<PushResult["state"]>(["on", "off", "error"]);

/** 20 → "8 pm". */
const clock = (h: number) => `${h % 12 || 12} ${h < 12 ? "am" : "pm"}`;
/** The evening reminder's row (§E.7), its hours from momentum.ts MOMENTUM_NUDGE. */
export const NUDGE_COPY = {
  name: `Evening reminder, ${clock(MOMENTUM_NUDGE.PUSH_FROM_HOUR)}`,
  note: `Only on a day with nothing done yet. Never after ${clock(MOMENTUM_NUDGE.PUSH_UNTIL_HOUR)}. After ${MOMENTUM_NUDGE.STOP_AFTER} without an answer it stops until you are back.`,
  label: "Evening reminder",
} as const;

/** The whole section while the server has no push keys. */
export const PUSH_NOT_SET_UP = "Reminders on this phone aren't set up yet.";

/** UserPrefs.nudge, saved on the tap; a refusal or a failed request puts the switch back and says why. */
function NudgeRow({ initial }: { initial: boolean }) {
  const [on, setOn] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [line, setLine] = useState<string | null>(null);
  function flip(next: boolean) {
    setBusy(true);
    setLine(null);
    setOn(next);
    void setMomentumNudge(next).then(
      (res) => {
        if (!res.ok) {
          setOn(!next);
          setLine(res.error);
        }
        setBusy(false);
      },
      () => {
        setOn(!next);
        setLine(UNREACHABLE);
        setBusy(false);
      }
    );
  }
  return (
    <div className="set-row">
      <div className="n">
        <b>{NUDGE_COPY.name}</b>
        <span>{NUDGE_COPY.note}</span>
        {line && <span role="alert">{line}</span>}
      </div>
      <Switch checked={on} onChange={flip} busy={busy} label={NUDGE_COPY.label} />
    </div>
  );
}

/**
 * `nudge`: UserPrefs.nudge as on/off, passed only once momentum is live (absent: no row, as before).
 * `configured`: whether the server can send at all (absent: yes).
 */
export function NotificationsSection({ nudge, configured = true, pushKey = null, timed = true }: { nudge?: boolean; /** Whether reminders are sent at their hour here; without, only each morning's step is. */ timed?: boolean; configured?: boolean; /** The key the server sends with. */ pushKey?: string | null } = {}) {
  if (configured) return <Notifications nudge={nudge} pushKey={pushKey} timed={timed} />;
  return (
    <section aria-labelledby="set-notify" id={NOTIFICATIONS_SECTION_ID}>
      <SectionHeader id="set-notify" title="Notifications" />
      <div className="card set">
        <p className="set-one">{PUSH_NOT_SET_UP}</p>
      </div>
    </section>
  );
}

/** With no reminders at their hour, what is sent is the morning's. */
const MORNING_ONLY = { note: "Your year's step each morning, with why it matters, even with the app closed.", on: "It comes to this device." } as const;
function Notifications({ nudge, pushKey, timed }: { timed: boolean; nudge?: boolean; pushKey: string | null }) {
  const [status, setStatus] = useState<PushResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [testBusy, setTestBusy] = useState(false);
  const [testLine, setTestLine] = useState<string | null>(null);

  /** Set by the switch's first tap: what the check on load finds after it is out of date. */
  const tapped = useRef(false);
  /** The check on load. Turning off waits for it, so its save can't land after the delete. */
  const confirming = useRef<Promise<void>>(Promise.resolve());

  // Where this device stands: read once after mount. pushStatus never prompts and never subscribes.
  useEffect(() => {
    let alive = true;
    if (pushKey) setPushKey(pushKey);
    const say = (r: PushResult) => {
      if (alive && !tapped.current) setStatus(r);
    };
    confirming.current = pushStatus().then(async (r) => {
      if (r.state !== "on") return say(r);
      say({ ...r, line: CHECKING_LINE });
      say(await confirmPush());
    });
    return () => {
      alive = false;
    };
  }, [pushKey]);

  /** The switch's tap. enablePush() is called synchronously inside it: its permission prompt needs the gesture. */
  function toggle(next: boolean) {
    setBusy(true);
    setTestLine(null);
    tapped.current = true;
    const change = next ? enablePush() : confirming.current.then(() => disablePush());
    void change.then(
      (r) => {
        setStatus(r);
        setBusy(false);
      },
      () => {
        setStatus({ ok: false, state: "error", line: PUSH_LINES.error });
        setBusy(false);
      }
    );
  }

  async function sendTest() {
    if (testBusy) return;
    setTestBusy(true);
    setTestLine(null);
    try {
      const res = await fetch(TEST_PUSH_API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: "{}",
      });
      const body: unknown = await res.json().catch(() => null);
      setTestLine(testLineOf(res.status, body));
    } catch {
      setTestLine(UNREACHABLE);
    } finally {
      setTestBusy(false);
    }
  }

  const state = status?.state ?? null;
  const canToggle = state != null && TOGGLES.has(state);
  return (
    <section aria-labelledby="set-notify" id={NOTIFICATIONS_SECTION_ID}>
      <SectionHeader id="set-notify" title="Notifications" />
      <div className="card set">
        <div className="set-row">
          <div className="n">
            <b>On this device</b>
            <span>{timed ? "Scheduled task reminders, on time, even with the app closed. The bell, and a banner while the app is open, show them either way." : MORNING_ONLY.note}</span>
            <span role="status" aria-live="polite">
              {status ? (!timed && status.line === PUSH_LINES.on ? MORNING_ONLY.on : status.line) : CHECKING_LINE}
            </span>
          </div>
          {canToggle && <Switch checked={state === "on"} onChange={toggle} busy={busy} label="Notifications on this device" />}
        </div>
        <div className="set-row">
          <div className="n">
            <b>Send a test</b>
            <span aria-live="polite">{testLine ?? TEST_IDLE_LINE}</span>
          </div>
          <Button variant="secondary" onClick={() => void sendTest()} aria-disabled={testBusy || undefined}>
            {testBusy ? "Sending…" : "Send a test"}
          </Button>
        </div>
        {timed && nudge !== undefined && <NudgeRow initial={nudge} />}
      </div>
    </section>
  );
}
