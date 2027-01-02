/**
 * One call to Gemini for the year's goals, as the app sends it. The paid tests (scripts/year-goal-lab.ts) send theirs
 * through here too, so what was marked is what is used.
 */
import { ThinkingLevel, type GoogleGenAI, type Schema } from "@google/genai";
import { withModelTimeout } from "./gemini";
import { GOAL_PLAN_MODEL, GOAL_PLAN_SYSTEM } from "./goal-plan";
import { YEAR_SYSTEM, type YearCall, type YearRequest } from "./year-goal-plan";

/** Same price as Gemini 3.8 Flash and newer (Google's page, 2027-01-02). The cards stay with the model their prompt was examined on. */
export const YEAR_MODEL = "gemini-helium";
export const modelOf = (call: YearCall): string => (call === "CARDS" ? GOAL_PLAN_MODEL : YEAR_MODEL);
/** What is planned once and lived with for a month or more gets more thought than what is asked while the user waits. */
export const YEAR_THINKING: Record<YearCall, ThinkingLevel> = { SIZE: ThinkingLevel.MEDIUM, FRAME: ThinkingLevel.MEDIUM, YEAR: ThinkingLevel.MEDIUM, QUARTER: ThinkingLevel.MEDIUM, PLAN: ThinkingLevel.MEDIUM, MONTH: ThinkingLevel.MEDIUM, FACTS: ThinkingLevel.MEDIUM, STEPS: ThinkingLevel.MEDIUM, CHECK: ThinkingLevel.MEDIUM, CARDS: ThinkingLevel.LOW };
/** Google took 100 s for three thousand tokens on a bad evening (2027-01-02): an answer already paid for is waited for. */
export const YEAR_TIMEOUT_MS = 150_000;

/** The seed of a first try; every next one is one higher. */
export const FIRST_SEED = 7;

/** `used` is null when the answer doesn't say, or there was none: it then counts at the most it could have cost. */
export type YearReply = { ok: boolean; raw: unknown; error: string; used: { tokensIn: number; tokensOut: number } | null };

export async function askYear(client: GoogleGenAI, r: YearRequest, note: string, seed: number, timeoutMs = YEAR_TIMEOUT_MS): Promise<YearReply> {
  const res = await withModelTimeout(
    client.models.generateContent({
      model: modelOf(r.call),
      contents: [{ role: "user", parts: [{ text: r.prompt + note }] }],
      config: {
        systemInstruction: r.call === "CARDS" ? GOAL_PLAN_SYSTEM : YEAR_SYSTEM,
        responseMimeType: "application/json",
        responseSchema: r.schema as Schema,
        seed,
        maxOutputTokens: r.maxTokens,
        // Asked again, it thinks less: what came back empty had thought its whole answer away (2027-01-02, four times).
        thinkingConfig: { thinkingLevel: seed > FIRST_SEED ? ThinkingLevel.LOW : YEAR_THINKING[r.call] },
      },
    }),
    timeoutMs
  );
  // An error Google answered with isn't billed; one that never answered may have been, so it stays at its most.
  if (!res.ok) return { ok: false, raw: null, error: res.error.slice(0, 200), used: /"code":\s*[45]\d\d\b/.test(res.error) ? { tokensIn: 0, tokensOut: 0 } : null };
  const u = res.value.usageMetadata;
  const used = u?.promptTokenCount && u.candidatesTokenCount !== undefined ? { tokensIn: u.promptTokenCount, tokensOut: u.candidatesTokenCount + (u.thoughtsTokenCount ?? 0) } : null;
  const text = (res.value.candidates?.[0]?.content?.parts ?? []).filter((p) => p.text && !p.thought).map((p) => p.text).join("");
  try {
    return { ok: true, raw: JSON.parse(text), error: "", used };
  } catch {
    // Cut off or not JSON: an empty answer, which the reader refuses and asks for again.
    return { ok: true, raw: null, error: "", used };
  }
}
