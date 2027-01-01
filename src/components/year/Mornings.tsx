"use client";

/**
 * Each morning, on this device: asked for once, by a tap. On the year page, and as one small line under a goal's step on
 * the opening screen while it doesn't reach this device, until it does or the user says no.
 */
import { useEffect, useState } from "react";
import { sendYearNow } from "@/app/actions/year";
import { Button } from "@/components/ui/Button";
import { confirmPush, enablePush, pushStatus, setPushKey } from "@/lib/push-client";

type State = "asking" | "on" | "off" | "never";
function useMornings(pushKey: string | null): { state: State; line: string | null; busy: boolean; turnOn: () => Promise<void> } {
  const [state, setState] = useState<State>("asking");
  const [line, setLine] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    if (pushKey) setPushKey(pushKey);
    void (async () => {
      const r = await pushStatus();
      const sure = r.state === "on" ? await confirmPush() : r;
      if (sure.state === "on") forgetNo();
      if (alive) setState(sure.state === "on" ? "on" : sure.state === "unsupported" || sure.state === "not-configured" ? "never" : "off");
    })();
    return () => { alive = false; };
  }, [pushKey]);
  async function turnOn() {
    setBusy(true);
    setLine(null);
    const r = await enablePush();
    if (r.state !== "on") setLine(r.line);
    else {
      const sent = await sendYearNow().catch(() => null);
      forgetNo();
      setState("on");
      setLine(sent?.ok && sent.value.sent > 0 ? "Your year is on its way to this device." : "It comes tomorrow morning.");
    }
    setBusy(false);
  }
  return { state, line, busy, turnOn };
}

/** `muted`: the goal it stands under has its sending turned off, under Change; `none`: every goal has. */
export function Mornings({ pushKey, muted, none }: { pushKey: string | null; muted: boolean; none: boolean }) {
  const { state, line, busy, turnOn } = useMornings(pushKey);
  if (state === "asking" || state === "never" || (none && state === "off")) return null;
  return (
    <section className="gl-part" aria-label="Each morning">
      {state === "off" && (
        <>
          <p className="gl-text">Get the day&apos;s step each morning at 7, with why it matters. Each month and quarter comes the day it starts.</p>
          <div className="gl-acts"><Button variant="primary" disabled={busy} onClick={() => void turnOn()}>{busy ? "Turning on" : "Send it to this device"}</Button></div>
        </>
      )}
      {state === "on" && !line && <p className="gl-meta">{none ? "Nothing is sent: it is turned off under Change." : muted ? "This goal isn't sent: that is turned off under Change." : "It comes to this device each morning."}</p>}
      {line && <p className="gl-meta" role="status">{line}</p>}
    </section>
  );
}

const NO_KEY = "xtnl-year-mornings-no";
const saidNo = (): boolean => { try { return window.localStorage.getItem(NO_KEY) !== null; } catch { return false; } };
/** The no was to being asked while they were off. Once they have been on, it is over: that they stopped is said again. */
const forgetNo = (): void => { try { window.localStorage.removeItem(NO_KEY); } catch { /* Nothing was kept. */ } };
/** The opening screen's line. Nothing while it comes, when it can't, or after "No thanks". */
export function MorningsLine({ pushKey }: { pushKey: string | null }) {
  return pushKey ? <Line pushKey={pushKey} /> : null;
}
function Line({ pushKey }: { pushKey: string }) {
  const { state, line, busy, turnOn } = useMornings(pushKey);
  const [no, setNo] = useState(false);
  if (line && state === "on") return <p className="nw-note" role="status">{line}</p>;
  if (state !== "off" || no || saidNo()) return null;
  return (
    <p className="nw-note">
      <span role="status">{line ?? "This isn't sent to this device in the mornings."}</span>{" "}
      <button type="button" className="nw-text" disabled={busy} onClick={() => void turnOn()}>Send it</button>{" "}
      <button type="button" className="nw-text" onClick={() => { try { window.localStorage.setItem(NO_KEY, "1"); } catch { /* It is asked again. */ } setNo(true); }}>No thanks</button>
    </p>
  );
}
