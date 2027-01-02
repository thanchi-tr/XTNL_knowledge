/**
 * A stand-in for Gemini in the year goals' tests: it answers every call in the shape asked for, with words that pass the
 * readers and can be told apart, slowly and badly when told to. It is given what the app would send and nothing else.
 */
import type { YearRequest } from "../src/lib/year-goal-plan";
import type { YearReply } from "../src/lib/year-goal-model";

export interface Fake {
  ask: (r: YearRequest, note: string, seed: number) => Promise<YearReply>;
  calls: { call: string; prompt: string; note?: string; tokensIn: number; tokensOut: number }[];
  /** The next answers of a call, in place of the usual: each used once. */
  next: { call?: string; give: "REFUSE" | "TIMEOUT" | "THROW" | "GARBAGE" | "CUT" }[];
  delay: () => number;
  during: null | ((call: string) => Promise<void>);
}
const OUT: Record<string, number> = { SIZE: 900, FRAME: 560, YEAR: 7600, QUARTER: 6000, PLAN: 2500, MONTH: 1950, FACTS: 700, STEPS: 4800, CHECK: 500, CARDS: 6000 };
/** What the goal takes, for an answer recorded before the list was asked for. */
export const NEEDS = [["The start", 30], ["The middle", 30], ["The end", 25], ["Showing it", 15]].map(([name, weight]) => ({ name, weight, have: "NO", out: "" }));
/** A goal that fits any year: twenty to forty hours in all. `times` makes it bigger, with its stages in front of it. */
export const sizeAnswer = (times = 1, uses = "the whole thing"): Record<string, unknown> => ({
  status: "OK", questions: [], why: "", end: "You can do the whole thing on your own.", like: "SKILL", by: "HOURS", weeks: { low: 0, high: 0 }, limit: "", soon: "", day: "", month: 0, date: 0,
  parts: NEEDS.map((n) => ({ name: n.name, low: 5 * times, high: 10 * times })), total: { low: 20 * times, high: 40 * times },
  stages: times === 1 ? [] : [[30, 50, [1]], [80, 130, [1, 2]], [200, 320, [1, 2, 3]]].map(([low, high, parts], k) => ({ result: `You can do piece ${k + 1} of it in front of someone.`, uses, low, high, weeks: { low: 0, high: 0 }, parts })),
});
/** The needs as a model gives them that was told of parts counted before: each part in one of them. */
export const needsFor = (prompt: string): object[] => {
  const told = prompt.match(/counted before by number: (.*)/)?.[1];
  const numbers = told ? [...told.matchAll(/(?:^|; )(\d+)\. /g)].map((m) => Number(m[1])) : null;
  return NEEDS.map((n, k) => (numbers ? { ...n, from: numbers.filter((_, i) => i % NEEDS.length === k) } : n));
};
export const COVERS = NEEDS.map((_, i) => ({ need: i + 1, share: 25 }));
const count = (schema: unknown, key: string): number => Number((schema as { properties: Record<string, { minItems?: unknown }> }).properties[key]?.minItems ?? 0);
const WORDS = ["amber", "birch", "cedar", "delta", "ember", "fjord", "grove", "heath", "inlet", "jetty", "knoll", "lagoon", "marsh", "north", "orchard", "prairie", "quarry", "ridge", "summit", "tundra", "upland", "valley", "willow", "yonder", "zephyr", "anchor", "beacon", "copper", "drift", "echo"];
/** Words of its own for every number, so nothing is taken for the same work. */
const own = (n: number): string => Array.from({ length: 5 }, (_, i) => WORDS[(n * 7 + i * (n % 11) + i) % WORDS.length] + String.fromCharCode(97 + ((n >> (i * 2)) % 26))).join(" ");

export function fakeModel(o: { kind: string; unit?: string; start?: number; end?: number; asks?: boolean; /** SIZE's answer, in place of one that fits. */ size?: () => unknown; /** What CHECK says of the i-th step of its n-th call, over a clean row. */ judge?: (i: number, n: number, of: number) => object; /** FRAME's and MONTH's extras, from what they were asked. */ early?: (prompt: string) => object; cannot?: (prompt: string) => object; /** Tokens an answer takes, as the real one's do. */ out?: Partial<Record<string, number>> }): Fake {
  let judged = 0;
  let n = 0;
  let asked = false;
  // As a model that reads what it is told: the month as first planned, no further than the prompt says is safe.
  const within = (prompt: string): number | null => {
    const no = Number(prompt.match(/The month: \d{4}-(\d\d)/)?.[1] ?? 1);
    const most = Number(prompt.match(/safely reach by this proof[^\d]*([\d.]+)/)?.[1] ?? Infinity);
    const own = fig(Math.min(1, no / 12));
    return own === null ? null : Math.min(own, most);
  };
  const fig = (share: number): number | null => (o.unit && o.start !== undefined && o.end !== undefined ? Math.round((o.start + (o.end - o.start) * share) * 10) / 10 : null);
  const aim = (i: number, of: number, what: string) => { const x = own(++n); return { title: `Reach ${what} ${i + 1}`, result: `You can do the ${x} of ${what} ${i + 1} on your own.`, proof: `Do the ${x} once from start to end, nothing looked up, for ${what} ${i + 1}.`, because: `Without the ${x} the next proof falls apart at its second half.`, figure: fig((i + 1) / of) }; };
  const step = () => { const x = own(++n); return { because: `In the proof you stop at the ${x} and lose the thread there.`, do: `Take the ${x} slowly, then ${own(n + 5000)} at full speed.`, rightWhen: `The ${x} came out whole twice in a row.`, tip: "", title: `Work the ${x.split(" ").slice(0, 3).join(" ")}` }; };
  const answer = (r: YearRequest): unknown => {
    switch (r.call) {
      case "SIZE": return o.size ? o.size() : sizeAnswer();
      case "FRAME":
        if (o.asks && !asked) { asked = true; return { status: "ASK", questions: [{ text: "Which piece do you start with?", options: ["One", "Two"] }] }; }
        return { status: "OK", why: "", questions: [], kind: o.kind, theme: "Other", name: "Test goal", activity: o.kind === "BODY" ? "Run" : "", hardPart: "You stop when it gets hard, at the same place each time.", result: "You can do the whole thing alone on 31 December.", because: "You can then show it to the people you care about.", proof: "Do the whole thing once from start to end, alone, with nothing looked up.", unit: o.unit ?? "", startFigure: o.start ?? null, yearFigure: o.end ?? null, changed: "", material: [{ name: "The first piece", toChoose: false }], watch: [], limits: [], weigh: "", asked: [{ mine: "the whole thing", shown: "Do the whole thing once from start to end" }], needs: needsFor(r.prompt), ...(o.early ? { early: o.early(r.prompt) } : {}) };
      case "YEAR":
      case "QUARTER": {
        const [q, m] = [count(r.schema, "quarters"), count(r.schema, "months")];
        return { quarters: Array.from({ length: q }, (_, i) => aim(i, q, "quarter")), months: Array.from({ length: m }, (_, i) => ({ ...aim(i, m * 1.34, "month"), covers: COVERS })) };
      }
      case "MONTH": {
        const a = aim(0, 40, "this month");
        const x = own(++n);
        return { ...a, covers: COVERS, trains: ["1, 2", "3", "4"], pushed: "", figure: within(r.prompt), bottleneck: `You stop at the ${x} because your eyes leave it too early.`, method: `Slow work on the ${x}, then whole runs, then cold runs with someone watching.`, parts: [`Hold the ${x.split(" ")[0]} start`, `Cross the ${x.split(" ")[1]} middle`, `Close the ${x.split(" ")[2]} end`], cannot: o.cannot?.(r.prompt) ?? { words: "", instead: "", said: "", why: "NONE" }, ...(r.prompt.includes("\nbeside: one topic more") ? { beside: { name: `Later ${x.split(" ")[3]}`, kind: "TERM", items: [0, 1, 2, 3].map((i) => ({ name: `Part ${i + 1} of ${x.split(" ")[3]}`, fact: `It is said before the ${x.split(" ")[i]}.` })) } } : {}), measure: "How many came out whole?", topics: [{ name: `The ${x}`, kind: "TERM", items: [0, 1, 2, 3].map((i) => ({ name: `Part ${i + 1} of ${x.split(" ")[i]}`, fact: `It comes right after the ${x.split(" ")[(i + 1) % 5]}.` })) }], spare: step() };
      }
      case "PLAN": return { months: [], whole: [], changes: [] };
      case "FACTS": return { wrong: [] };
      case "STEPS": return { attack: "x", steps: Array.from({ length: count(r.schema, "steps") }, (_, i) => ({ ...step(), minutes: Number(r.prompt.match(new RegExp(`^${i + 1}\\. \\w{3} \\d+ \\w{3}, (\\d+) minutes`, "m"))?.[1] ?? 30) })) };
      case "CHECK": judged++; return { steps: Array.from({ length: count(r.schema, "steps") }, (_, i) => ({ objection: "", serious: false, falseIn: "NONE", proofWords: "from start to end", mine: "the place I stop at", mend: "", mendRight: "", mendWhy: "", needs: 0, canStill: false, already: 0, ...o.judge?.(i, judged, count(r.schema, "steps")) })) };
      default: return fakeCards(r);
    }
  };
  const f: Fake = {
    calls: [], next: [], delay: () => 0, during: null,
    async ask(r, note = "") {
      const tokensIn = Math.ceil((r.prompt.length + 3000) / 4);
      const tokensOut = o.out?.[r.call] ?? OUT[r.call] ?? 1000;
      const k = f.next.findIndex((x) => !x.call || x.call === r.call);
      const give = k >= 0 ? f.next.splice(k, 1)[0].give : null;
      f.calls.push({ call: r.call, prompt: r.prompt, note, tokensIn, tokensOut });
      const ms = f.delay();
      if (ms) await new Promise((ok) => setTimeout(ok, ms));
      if (f.during) await f.during(r.call);
      const used = { tokensIn, tokensOut };
      if (give === "THROW") throw new Error("the line dropped");
      if (give === "TIMEOUT") return { ok: false, raw: null, error: "timed out", used: null };
      if (give === "GARBAGE") return { ok: true, raw: { steps: "none", quarters: 3, wrong: [{ number: 99 }] }, error: "", used };
      if (give === "CUT") return { ok: true, raw: null, error: "", used };
      if (give === "REFUSE") return { ok: true, raw: { status: "OK", steps: [], quarters: [], months: [] }, error: "", used };
      return { ok: true, raw: answer(r), error: "", used };
    },
  };
  return f;
}
/** One card for each item the prompt lists, topic by topic. */
function fakeCards(r: YearRequest): unknown {
  let k = 900;
  return { topics: [...r.prompt.matchAll(/^(T\d+) .*$/gm)].map(([row, id]) => ({ id, itemCards: [...new Set([...row.matchAll(/Part \d of \w+/g)].map((m) => m[0]))].map((name) => ({ tag: name, q: `What comes right after ${name.toLowerCase()}?`, a: `The ${own(k++).split(" ").slice(0, 2).join(" ")} bend` })), extraCards: [] })) };
}
