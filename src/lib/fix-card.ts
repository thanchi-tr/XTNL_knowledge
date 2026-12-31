/**
 * "Fix this card": from the card being reviewed to its editor, and back to the review with that card first. Pure.
 *
 *   fixHref(id, from, scope)      /library/<id>?edit=1&from=review&field=<id>
 *   fixFromOf(value)              where it came from, one of two fixed names: never a URL
 *   fixScopeOf(field, domain)     the one Field or topic being reviewed, by its id
 *   backToCards(from, id, scope)  /review?view=run&field=<id>&card=<id>, a page of its own so the card is read again
 *   leadCardOf(value)             the card id a review page was sent back with
 *   withoutLead(search)           the address once that card has led
 */
export type FixFrom = "now" | "review";
/** The one Field or topic (a Domain) a review asks, as its address names it: ?field=<id> or ?domain=<id>. */
export interface FixScope {
  by: "field" | "domain";
  id: string;
}

export const EDIT_PARAM = "edit";
export const LEAD_PARAM = "card";
export const FIX_LABEL = "Fix this card";
export const BACK_LABEL = "Back to your cards";

const scopeText = (scope: FixScope | null): string => (scope ? `&${scope.by}=${encodeURIComponent(scope.id)}` : "");

export const fixHref = (id: string, from: FixFrom, scope: FixScope | null = null): string => `/library/${encodeURIComponent(id)}?${EDIT_PARAM}=1&from=${from}${scopeText(scope)}`;

export function fixFromOf(value: unknown): FixFrom | null {
  return value === "now" || value === "review" ? value : null;
}

/** An address with both is the topic's, as the review reads it. Anything but a plain id is no scope. */
export function fixScopeOf(field: unknown, domain: unknown): FixScope | null {
  const plain = (v: unknown): v is string => typeof v === "string" && /^[\w-]{1,64}$/.test(v);
  return plain(domain) ? { by: "domain", id: domain } : plain(field) ? { by: "field", id: field } : null;
}

/** Without an id (the card is gone) the review simply goes on. A review of one Field or topic stays one. */
export function backToCards(from: FixFrom, id: string | null, scope: FixScope | null = null): string {
  const lead = id ? `${LEAD_PARAM}=${encodeURIComponent(id)}` : "";
  if (from === "now") return lead ? `/now?${lead}` : "/now";
  return `/review?view=run${scopeText(scope)}${lead && `&${lead}`}`;
}

export function leadCardOf(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 && value.length <= 64 ? value : null;
}

/** An address's query without the card that led; every other parameter stays. */
export function withoutLead(search: string): string {
  const params = new URLSearchParams(search);
  if (!params.has(LEAD_PARAM)) return search;
  params.delete(LEAD_PARAM);
  const rest = params.toString();
  return rest && `?${rest}`;
}
