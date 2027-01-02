/**
 * Google's side of the year's goals on this computer, for a look at the screens and for tests over HTTP: it answers what the
 * app asks with real answers that were paid for once (docs/life-plan/year-goal-runs), and made-up ones where there is none.
 * Free, and nothing leaves the computer. The app is pointed at it by GOOGLE_GEMINI_BASE_URL (dev-rehearsal.mjs XTNL_STUB=1).
 *   npx tsx scripts/_year-stub.ts [port] [ms]
 */
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { COVERS, fakeModel, NEEDS } from "./_year-fake";
import type { YearRequest } from "../src/lib/year-goal-plan";

interface Recorded { input: { words: string }; calls: { call: string; error: string; raw: unknown }[] }
const RUNS = ["father", "run", "guitar", "hedge"].map((id) => JSON.parse(readFileSync(`docs/life-plan/year-goal-runs/r3-${id}.json`, "utf8")) as Recorded);
const fakes = new Map<string, ReturnType<typeof fakeModel>>();
type Shape = { properties?: Record<string, { minItems?: number | string; items?: { properties?: Record<string, unknown> } }> };

function callOf(s: Shape): YearRequest["call"] {
  const p = s.properties ?? {};
  if (p.status) return "FRAME";
  if (p.quarters) return "YEAR";
  if (p.bottleneck) return "MONTH";
  if (p.whole) return "PLAN";
  if (p.wrong) return "FACTS";
  if (p.attack) return "STEPS";
  return p.steps ? "CHECK" : "CARDS";
}
/** The recorded answers are from before a goal had its list of needs: they get a plain one. */
function asNow(call: YearRequest["call"], raw: Record<string, unknown>): unknown {
  if (call === "FRAME" && raw.status !== "ASK" && !raw.needs) return { ...raw, needs: NEEDS, asked: [{ mine: "all of it", shown: raw.proof }] };
  if (call === "YEAR" && Array.isArray(raw.months)) return { ...raw, months: (raw.months as object[]).map((m) => ({ covers: COVERS, ...m })) };
  return call === "MONTH" && !raw.covers ? { ...raw, covers: COVERS, trains: ["1, 2, 3, 4"], pushed: "" } : raw;
}
export function stubYear(port: number, ms = 300) {
  const seen: string[] = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => void (async () => {
      const b = JSON.parse(body) as { contents: { parts: { text: string }[] }[]; generationConfig: { responseSchema: Shape } };
      const prompt = b.contents[0].parts[0].text;
      const schema = b.generationConfig.responseSchema;
      const call = callOf(schema);
      const run = RUNS.find((r) => prompt.includes(r.input.words.slice(0, 40)));
      const nth = seen.filter((s) => s === `${run?.input.words}:${call}`).length;
      seen.push(`${run?.input.words}:${call}`);
      const real = run?.calls.filter((c) => c.call === call && c.raw && !c.error) ?? [];
      // FRAME first asks, then says; the rest is taken from its last paid answer, once.
      let raw: unknown = call === "FRAME" ? real[Math.min(nth, real.length - 1)]?.raw : nth === 0 ? real[real.length - 1]?.raw : undefined;
      const want = Number(schema.properties?.steps?.minItems ?? 0);
      if (raw && (call === "STEPS" || call === "CHECK")) {
        const had = (raw as { steps: unknown[] }).steps;
        raw = had.length >= want ? { ...(raw as object), steps: had.slice(0, want) } : undefined;
      }
      if (!raw) {
        const key = run?.input.words ?? "";
        if (!fakes.has(key)) fakes.set(key, fakeModel((run === RUNS[1] ? { kind: "BODY", unit: "km", start: 5, end: 21 } : { kind: "SKILL" }) as never));
        raw = (await fakes.get(key)!.ask({ call, prompt, schema, maxTokens: 8000 } as unknown as YearRequest, "", 1)).raw;
      }
      raw = asNow(call, raw as Record<string, unknown>);
      console.log(`${call} ${run?.input.words.slice(0, 30) ?? "?"}`);
      setTimeout(() => {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ candidates: [{ content: { role: "model", parts: [{ text: JSON.stringify(raw) }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 2000, candidatesTokenCount: 1500 } }));
      }, ms);
    })().catch((err) => { console.error(err); res.writeHead(500).end("{}"); }));
  });
  return new Promise<{ close: () => void; seen: string[] }>((ok) => server.listen(port, "127.0.0.1", () => ok({ close: () => server.close(), seen })));
}
if (process.argv[1]?.endsWith("_year-stub.ts")) void stubYear(Number(process.argv[2] ?? 3199), Number(process.argv[3] ?? 800)).then(() => console.log("stub up"));
