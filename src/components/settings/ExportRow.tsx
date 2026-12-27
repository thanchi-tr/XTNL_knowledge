"use client";

/**
 * Settings › Ideas and data › Download a copy: reads the export a page at a time (actions/brain.ts exportPage), counting
 * as it goes, then hands the browser two files, one to read and one to keep (brain-export.ts builds both). Nothing is
 * saved unless every page arrived. A browser may hold back the second of two downloads made from one tap, so both stay
 * offered as links once they are ready.
 */
import { useEffect, useRef, useState } from "react";
import { exportPage } from "@/app/actions/brain";
import { EXPORT_SECTIONS, exportFileNames, exportJson, exportMarkdown, type ExportData, type ExportRow as Row } from "@/lib/brain-export";
import { todayKey } from "@/lib/life-day";
import { Button } from "@/components/ui/Button";

export const EXPORT_COPY = {
  name: "Download a copy",
  note: "Everything you wrote: ideas, notes, tasks, goals and places, as one readable file and one data file.",
  saved: "Saved. Left out: photos, customers and work tabs, health records, points history, daily ticks, push keys.",
  again: "Only got one file? Tap to save it again:",
  stopped: (rows: number) => `Stopped after ${rows.toLocaleString("en-GB")} rows. Nothing was saved. Try again.`,
} as const;

interface SavedFile {
  label: string;
  name: string;
  url: string;
}

const fileOf = (label: string, name: string, type: string, text: string): SavedFile => ({ label, name, url: URL.createObjectURL(new Blob([text], { type })) });

function save(file: SavedFile) {
  const a = document.createElement("a");
  a.href = file.url;
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
}

type State = { kind: "idle" } | { kind: "reading"; rows: number } | { kind: "saved"; files: SavedFile[] } | { kind: "stopped"; rows: number };

export function ExportRow() {
  const [state, setState] = useState<State>({ kind: "idle" });
  const reading = state.kind === "reading";
  // The files live in memory until the row leaves the page or another copy replaces them.
  const urls = useRef<string[]>([]);
  const free = () => {
    for (const u of urls.current) URL.revokeObjectURL(u);
    urls.current = [];
  };
  useEffect(() => free, []);

  async function download() {
    if (reading) return;
    let rows = 0;
    free();
    setState({ kind: "reading", rows });
    const data = Object.fromEntries(EXPORT_SECTIONS.map((s) => [s, [] as Row[]])) as ExportData;
    try {
      for (const section of EXPORT_SECTIONS) {
        let cursor: string | null = null;
        do {
          const page: Awaited<ReturnType<typeof exportPage>> = await exportPage(section, cursor);
          if (!page.ok) throw new Error(section);
          data[section].push(...(page.rows as Row[]));
          rows += page.rows.length;
          cursor = page.next;
          setState({ kind: "reading", rows });
        } while (cursor);
      }
      const at = new Date();
      const names = exportFileNames(todayKey(at));
      const files = [
        fileOf("Readable file", names.markdown, "text/markdown;charset=utf-8", exportMarkdown(data, at)),
        fileOf("Data file", names.json, "application/json", exportJson(data, at)),
      ];
      urls.current = files.map((f) => f.url);
      for (const f of files) {
        save(f);
        // A breath between the two: a browser may drop a second save made in the same moment.
        await new Promise((done) => window.setTimeout(done, 400));
      }
      setState({ kind: "saved", files });
    } catch {
      setState({ kind: "stopped", rows });
    }
  }

  return (
    <div className="set-row">
      <div className="n">
        <b>{EXPORT_COPY.name}</b>
        <span>{EXPORT_COPY.note}</span>
        {state.kind === "saved" && (
          <>
            <span role="status">{EXPORT_COPY.saved}</span>
            <span>
              {EXPORT_COPY.again}{" "}
              {state.files.map((f) => (
                <a key={f.name} className="link" href={f.url} download={f.name} style={{ marginRight: 16, minHeight: 44 }}>
                  {f.label}
                </a>
              ))}
            </span>
          </>
        )}
        {state.kind === "stopped" && (
          <p className="st-error" role="alert">
            {EXPORT_COPY.stopped(state.rows)}
          </p>
        )}
      </div>
      <Button variant="secondary" onClick={() => void download()} aria-disabled={reading || undefined}>
        {reading ? `${state.rows.toLocaleString("en-GB")} rows…` : "Download"}
      </Button>
    </div>
  );
}
