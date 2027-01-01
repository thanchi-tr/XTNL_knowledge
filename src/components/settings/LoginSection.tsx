"use client";

/**
 * Settings › Login (src/lib/login.ts): the password, the Android app's key, and signing out. A new key is shown once, in
 * the sheet that made it: closing the sheet is the last of it. Signing out everywhere asks a second time.
 */
import { useEffect, useState } from "react";
import { currentSubscription, disablePush } from "@/lib/push-client";
import { dropPhoneKey, newPhoneKey, setNewPassword, signOut } from "@/app/actions/login";
import { PASSWORD_MAX, PASSWORD_MIN } from "@/lib/login-words";
import { formatExpiry } from "@/lib/format-date";
import { reach } from "@/lib/reach";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { SectionHeader } from "@/components/ui/Tabs";

export interface LoginFacts {
  /** When the Android app's key was made; null: there is none. */
  phoneAt: string | null;
  /** The phone's key is one set on the server itself, so none is made here. */
  ownToken: boolean;
}

export function LoginSection({ facts }: { facts: LoginFacts }) {
  const [phoneAt, setPhoneAt] = useState(facts.phoneAt);
  const [sheet, setSheet] = useState<"password" | "phone" | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!sure) return;
    const t = window.setTimeout(() => setSure(false), 6000);
    return () => window.clearTimeout(t);
  }, [sure]);

  async function leave(everywhere: boolean) {
    if (busy) return;
    if (everywhere && !sure) {
      setSure(true);
      return;
    }
    setBusy(true);
    setError(null);
    // Its messages say what the goals are: a device that is out gets none.
    await disablePush().catch(() => null);
    const res = await reach(() => signOut(everywhere));
    if (res.ok) {
      window.location.assign("/login");
      return;
    }
    setBusy(false);
    setSure(false);
    setError(res.error);
  }

  return (
    <section aria-labelledby="set-login" id="login">
      <SectionHeader id="set-login" title="Login" />
      <div className="card set">
        <div className="set-row">
          <div className="n">
            <b>Password</b>
            <span role="status">{said ?? "Changing it signs out every other browser."}</span>
          </div>
          <Button variant="secondary" aria-haspopup="dialog" onClick={() => setSheet("password")}>
            Change
          </Button>
        </div>
        <div className="set-row">
          <div className="n">
            <b>Android app</b>
            <span>
              {facts.ownToken
                ? "It uses the token set on the server."
                : phoneAt
                  ? `Connected with a key made ${formatExpiry(new Date(phoneAt))}.`
                  : "It needs a key to read your data. Make one, then paste it in the app's settings."}
            </span>
          </div>
          {!facts.ownToken && (
            <Button variant="secondary" aria-haspopup="dialog" onClick={() => setSheet("phone")}>
              {phoneAt ? "Key" : "Make a key"}
            </Button>
          )}
        </div>
        <div className="set-row">
          <div className="n">
            <b>Sign out</b>
            <span>{sure ? "Every browser, and the Android app. You'll need your password again." : "Here, or everywhere if you lost a device."}</span>
            {error && (
              <span role="alert" className="st-error">
                {error}
              </span>
            )}
          </div>
          <div className="set-sub">
            <Button variant="secondary" disabled={busy} onClick={() => leave(false)}>
              Sign out here
            </Button>
            <Button variant={sure ? "danger" : "quiet"} disabled={busy} onClick={() => leave(true)}>
              {sure ? "Sure? Sign out everywhere" : "Everywhere"}
            </Button>
          </div>
        </div>
      </div>
      <PasswordSheet
        open={sheet === "password"}
        onClose={() => setSheet(null)}
        onDone={() => {
          setSheet(null);
          setSaid("Changed. Every other browser is signed out.");
        }}
      />
      <PhoneSheet open={sheet === "phone"} onClose={() => setSheet(null)} phoneAt={phoneAt} setPhoneAt={setPhoneAt} />
    </section>
  );
}

function PasswordSheet({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Change password" description={`At least ${PASSWORD_MIN} characters. A few words together work well.`}>
      <PasswordForm onDone={onDone} />
    </Sheet>
  );
}

/** Mounted with the sheet, so nothing typed outlives it. */
function PasswordForm({ onDone }: { onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = new FormData(e.currentTarget);
    const text = (k: string) => String(form.get(k) ?? "");
    setBusy(true);
    setError(null);
    const device = (await currentSubscription())?.endpoint ?? null;
    const res = await reach(() => setNewPassword({ device, current: text("current"), password: text("password"), again: text("again") }));
    setBusy(false);
    if (res.ok) onDone();
    else setError(res.error);
  }
  return (
    <form className="set-pass" onSubmit={submit}>
      <input type="text" name="username" defaultValue="XTNL" autoComplete="username" hidden readOnly />
      {(
        [
          ["current", "Current password", "current-password"],
          ["password", "New password", "new-password"],
          ["again", "New password again", "new-password"],
        ] as const
      ).map(([name, label, auto]) => (
        <div key={name}>
          <label className="st-label" htmlFor={`set-pass-${name}`}>
            {label}
          </label>
          <input id={`set-pass-${name}`} name={name} className="st-input" type="password" required maxLength={PASSWORD_MAX} autoComplete={auto} />
        </div>
      ))}
      {error && (
        <p className="st-error" role="alert">
          {error}
        </p>
      )}
      <Button type="submit" variant="primary" disabled={busy}>
        {busy ? "Changing" : "Change password"}
      </Button>
    </form>
  );
}

function PhoneSheet({ open, onClose, phoneAt, setPhoneAt }: { open: boolean; onClose: () => void; phoneAt: string | null; setPhoneAt: (at: string | null) => void }) {
  const [key, setKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function close() {
    setKey(null);
    setCopied(false);
    setError(null);
    onClose();
  }
  async function make() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const res = await reach(() => newPhoneKey());
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setKey(res.value.key);
    setCopied(false);
    setPhoneAt(res.value.at);
  }
  async function drop() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const res = await reach(() => dropPhoneKey());
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setPhoneAt(null);
    close();
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(key ?? "");
      setCopied(true);
    } catch {
      setError("Couldn't copy it. Press and hold the key to copy it yourself.");
    }
  }

  return (
    <Sheet open={open} onClose={close} title="Android app">
      <div className="set-pass">
        {key ? (
          <>
            <p className="set-one-line">Copy this key now. It isn&apos;t shown again.</p>
            <p className="set-key">{key}</p>
            <Button variant="primary" onClick={copy}>
              {copied ? "Copied" : "Copy the key"}
            </Button>
            <p className="t-meta">In the app: More, Settings, API token. Paste it and tap Save token.</p>
          </>
        ) : (
          <>
            <p className="set-one-line">{phoneAt ? "Lost the key, or changed phones? A new one replaces it." : "The app reads and saves with this key. It works for the app only, and you can remove it here."}</p>
            <Button variant="primary" disabled={busy} onClick={make}>
              {phoneAt ? "Make a new key" : "Make a key"}
            </Button>
            {phoneAt && (
              <Button variant="quiet" disabled={busy} onClick={drop}>
                Remove the key
              </Button>
            )}
          </>
        )}
        {error && (
          <p className="st-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </Sheet>
  );
}
