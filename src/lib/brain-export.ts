/**
 * Keep a copy (Settings › Ideas and data › Download a copy): what each section of the export reads, and the two files
 * it becomes. Pure and client-safe; actions/brain.ts exportPage reads the rows, ExportRow.tsx saves the files.
 *
 *   EXPORT_SECTIONS · EXPORT_FIELDS     the sections in order, and every column each one reads (nothing else is read)
 *   toPlain(value)                      a row as JSON holds it: dates ISO, decimals and bigints numbers
 *   exportJson(data, at)                the data file: { schemaVersion, exportedAt, counts, excluded, data }
 *   exportMarkdown(data, at)            the readable file: ideas by Field and Domain, notes, tasks and goals, places
 */
import type { QuestionType } from "@prisma/client";
import { displayAnswer, displayQuestion } from "./idea-display";
import { noteTextOf } from "./note-card";
import { RATING_KEYS, RATING_LABELS } from "./places";

export const EXPORT_SCHEMA_VERSION = 1;

export const EXPORT_SECTIONS = ["ideas", "notes", "tasks", "goals", "roadmap", "places"] as const;
export type ExportSection = (typeof EXPORT_SECTIONS)[number];
/**
 * Off on the live site. It was kept off while the app had no login, since anyone with its address could take a full copy
 * in one tap; the login (src/lib/login.ts) came on 2027-01-02, so it can be turned on when the user says so.
 */
export const EXPORT_LIVE: boolean = process.env.NODE_ENV !== "production";

export type ExportRow = Record<string, unknown>;
export type ExportData = Record<ExportSection, ExportRow[]>;

/** Rows per page. A note carries its words twice (as typed, and as kept), so its page is smaller. */
export const EXPORT_PAGE: Readonly<Record<ExportSection, number>> = { ideas: 500, notes: 250, tasks: 500, goals: 500, roadmap: 500, places: 500 };

const TASK_FIELDS = [
  "id", "title", "normTitle", "rawText", "note", "kind", "inbox", "recurrence", "startDay", "dueDay", "dueKind", "planDay", "horizon", "parentId",
  "krMetric", "krTarget", "krUnit", "goalMp", "closedScore", "compulsory", "compulsoryOnRest", "intrinsic", "mvv", "mvvMinutes",
  "track", "category", "band", "estMinutes", "deferUntil", "proof", "competencyId", "completedAt", "archivedAt", "createdAt", "updatedAt",
] as const;

/** Every column the export reads. The embedding, the work tabs, customers, health and the ledger are never among them. */
export const EXPORT_FIELDS = {
  idea: [
    "id", "title", "question", "questionType", "answer", "answerCaseSensitive", "corePremise", "atomicPrompt", "tags", "collectionLabel", "attribute",
    "difficulty", "level", "cleanStreak", "ease", "cycleMissed", "lapseDay", "dueDate", "graceEndsAt", "failedAttempts", "endorsements",
    "basePoints", "yieldPoints", "fragments", "isArchived", "linkedIdeaIds", "createdAt", "updatedAt",
  ],
  enrichment: ["id", "payload", "sourceText", "similarity", "createdAt"],
  wording: ["ideaId", "ord", "prompt"],
  task: TASK_FIELDS,
  subtask: ["id", "templateId", "ord", "title", "createdAt", "archivedAt"],
  decision: ["id", "templateId", "kind", "scope", "reason", "reasonTag", "day", "untilAt", "compulsory", "undoneAt", "createdAt"],
  aim: [
    "id", "aim", "fieldId", "domainIds", "track", "startDay", "targetDay", "hoursPerWeek", "newCardsPerWeek", "startPoint", "intensity", "constraints",
    "examLabel", "depth", "examDay", "status", "slot", "label", "pausedAt", "pauseReason", "planKind", "version", "firstAcceptedDay", "reachedDay",
    "doneAt", "doneReason", "archivedAt", "archiveReason", "createdAt", "updatedAt",
  ],
  milestone: ["id", "version", "lineageId", "ord", "title", "titleOrigin", "titleDecision", "windowStart", "dueDay", "status", "goalId", "startedDay", "reachedDay", "stage", "layer", "createdAt"],
  item: [
    "id", "lineageId", "kind", "ord", "label", "origin", "decision", "domainId", "method", "sessionsPerWeek", "durationBand", "rule",
    "checkpointKind", "outOf", "bar", "addToToday", "templateId", "notes", "createdAt",
  ],
  topic: ["id", "version", "key", "layer", "name", "nameOrigin", "scope", "decision", "chosen", "role", "domainId", "heldDay", "skippedDay", "notes", "createdAt"],
  place: ["id", "placeName", "address", "lat", "lng", "visitedAt", "day", "kind", "tags", "favourite", "service", "food", "premises", "parking", "view", "calm", "access", "worth", "summary", "createdAt", "updatedAt"],
} as const satisfies Record<string, readonly string[]>;

/** What the files leave out, in the file's own words. */
export const EXPORT_EXCLUDED = ["photos", "customers and work tabs", "health records", "points history", "daily ticks", "push keys", "embeddings"] as const;

/** Prisma's select for a field list. */
export function selectOf<K extends string>(fields: readonly K[]): Record<K, true> {
  return Object.fromEntries(fields.map((f) => [f, true])) as Record<K, true>;
}

export function toPlain(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (typeof value === "bigint") return Number(value);
  if (typeof value !== "object") return value;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(toPlain);
  if ("toNumber" in value && typeof value.toNumber === "function") return (value.toNumber as () => number)();
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, toPlain(v)]));
}

export function exportJson(data: ExportData, at: Date): string {
  const counts = Object.fromEntries(EXPORT_SECTIONS.map((s) => [s, data[s].length]));
  return JSON.stringify({ schemaVersion: EXPORT_SCHEMA_VERSION, exportedAt: at.toISOString(), counts, excluded: EXPORT_EXCLUDED, data }, null, 2);
}

// ─── The readable file ──────────────────────────────────────────────────────

const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const day = (v: unknown): string => str(v).slice(0, 10);
const rowsOf = (v: unknown): ExportRow[] => (Array.isArray(v) ? (v as ExportRow[]) : []);
/** A heading stays on one line. */
const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
/** Text under a list item keeps its lines, indented. */
const under = (s: string) => s.replace(/\n/g, "\n  ");
const named = (v: unknown): string => (v && typeof v === "object" ? str((v as ExportRow).name) : "");

function ideaLines(i: ExportRow): string[] {
  const type = i.questionType as QuestionType;
  const question = displayQuestion(type, str(i.question));
  const out = [`#### ${oneLine(question)}${i.isArchived ? " (archived)" : ""}`, "", displayAnswer(type, str(i.answer))];
  const why = str(i.corePremise);
  if (why) out.push("", `Why: ${why}`);
  const notes = rowsOf(i.enrichments);
  if (notes.length > 0) out.push("", "Notes:", ...notes.map((n) => `- ${day(n.createdAt)}: ${under(str(n.payload))}`));
  return [...out, ""];
}

function taskLine(t: ExportRow): string {
  const state = t.completedAt ? "x" : " ";
  const facts = [t.kind === "HABIT" ? "habit" : "", t.dueDay ? `due ${day(t.dueDay)}` : "", t.archivedAt ? "archived" : ""].filter(Boolean).join(", ");
  const note = str(t.note);
  const steps = rowsOf(t.subtasks).map((s) => `  - ${oneLine(str(s.title))}`);
  return [`- [${state}] ${oneLine(str(t.title))}${facts ? ` (${facts})` : ""}`, ...(note ? [`  ${under(note)}`] : []), ...steps].join("\n");
}

function placeLines(p: ExportRow): string {
  const stars = RATING_KEYS.filter((k) => typeof p[k] === "number").map((k) => `${RATING_LABELS[k].toLowerCase()} ${String(p[k])}/5`);
  const tags = Array.isArray(p.tags) ? p.tags.map((t) => `#${str(t)}`).join(" ") : "";
  return [`- ${day(p.day)}: ${oneLine(str(p.placeName))}`, ...[str(p.address), [str(p.kind), p.favourite === true && "favourite"].filter(Boolean).join(", "), stars.join(", "), tags, str(p.summary)].filter(Boolean).map((l) => `  ${under(l)}`)].join("\n");
}

export function exportMarkdown(data: ExportData, at: Date): string {
  const out: string[] = ["# Everything I wrote in XTNL", "", `Saved ${at.toISOString().slice(0, 10)}.`, "", `# Ideas (${data.ideas.length})`, ""];
  const fields = new Map<string, Map<string, ExportRow[]>>();
  for (const i of data.ideas) {
    const field = str(i.field) || "No topic";
    const domain = named(i.domain) || "Other";
    const domains = fields.get(field) ?? new Map<string, ExportRow[]>();
    fields.set(field, domains);
    domains.set(domain, [...(domains.get(domain) ?? []), i]);
  }
  const byName = <T,>(m: Map<string, T>) => [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  for (const [field, domains] of byName(fields)) {
    out.push(`## ${field}`, "");
    for (const [domain, ideas] of byName(domains)) out.push(`### ${domain}`, "", ...ideas.flatMap(ideaLines));
  }
  out.push(`# Notes (${data.notes.length})`, "");
  for (const n of data.notes) {
    const text = noteTextOf({ title: str(n.title), normTitle: str(n.normTitle) || null, note: str(n.note) || null, rawText: str(n.rawText) || null });
    out.push(`- ${day(n.createdAt)}${n.archivedAt ? " (filed or let go)" : ""}: ${under(text)}`);
  }
  out.push("", `# Goals (${data.goals.length})`, "", ...data.goals.map(taskLine), "", `# Tasks (${data.tasks.length})`, "", ...data.tasks.map(taskLine));
  if (data.roadmap.length > 0) {
    out.push("", `# Roadmap (${data.roadmap.length})`, "");
    for (const r of data.roadmap) {
      out.push(`## ${oneLine(str(r.aim))}`, "", `${day(r.startDay)} to ${day(r.targetDay)}, ${str(r.status).toLowerCase()}`, "");
      const version = r.version;
      for (const m of rowsOf(r.milestones).filter((x) => x.version === version)) {
        out.push(`- ${oneLine(str(m.title))}${m.dueDay ? ` (by ${day(m.dueDay)})` : ""}`, ...rowsOf(m.items).filter((x) => x.decision !== "REMOVED").map((x) => `  - ${oneLine(str(x.label))}`));
      }
      out.push("");
    }
  }
  out.push("", `# Places (${data.places.length})`, "", ...data.places.map(placeLines), "");
  return out.join("\n");
}

/** xtnl-2026-12-27.md and .json. `today` is the day it was saved, YYYY-MM-DD. */
export function exportFileNames(today: string): { markdown: string; json: string } {
  return { markdown: `xtnl-${today}.md`, json: `xtnl-${today}.json` };
}
