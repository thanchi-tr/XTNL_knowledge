/**
 * A request from this site only: a browser's Sec-Fetch-Site (when sent) is same-origin (or none: the user's own
 * navigation), and an Origin (when sent) names this host.
 */
export function sameSite(request: Request, allowNavigation: boolean): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (site !== null && site !== "same-origin" && !(allowNavigation && site === "none")) return false;
  const origin = request.headers.get("origin");
  if (origin === null) return true;
  let host: string;
  try {
    host = new URL(origin).host;
  } catch {
    return false;
  }
  const hosts = new Set<string>();
  try {
    hosts.add(new URL(request.url).host);
  } catch {
    /* no URL host to compare */
  }
  for (const h of [request.headers.get("host"), request.headers.get("x-forwarded-host")]) if (h) hosts.add(h.split(",")[0].trim());
  return hosts.has(host);
}
