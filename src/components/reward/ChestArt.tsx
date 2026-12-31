/**
 * The chest: dark wood and metal, drawn once, with a lid that opens. Closed, the lid sits on the body; open, it stands
 * up behind it and what is inside shows. ChestStage moves the parts by their classes; at rest `open` says which way it is.
 * `trim` is the look the user has (a COSMETICS trim id): its metal and its wood, in reward.css.
 */
import { useId, type Ref } from "react";

const BANDS = [29, 90] as const;

export function ChestArt({ open = false, trim = null, size, dim = false, className, ref }: { open?: boolean; trim?: string | null; size?: number; /** Not to be opened yet. */ dim?: boolean; className?: string; ref?: Ref<SVGSVGElement> }) {
  const id = useId();
  const [metal, wood, top, inside, gold, clip] = ["m", "w", "t", "i", "g", "c"].map((k) => `${id}${k}`);
  const url = (x: string) => `url(#${x})`;
  const stops = (a: string, m: string, b: string) => (
    <>
      <stop offset="0" stopColor={a} />
      <stop offset=".5" stopColor={m} />
      <stop offset="1" stopColor={b} />
    </>
  );
  const lid = "M18 60V49C18 33 30 25 46 25H82C98 25 110 33 110 49V60Z";
  return (
    <svg ref={ref} className={["rw-chest", className].filter(Boolean).join(" ")} data-trim={trim ?? "plain"} data-open={open ? "" : undefined} data-dim={dim ? "" : undefined} viewBox="0 0 128 120" width={size} height={size && Math.round((size * 120) / 128)} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={metal} x1="0" y1="0" x2="0" y2="1">
          {stops("var(--ch-a)", "var(--ch-m)", "var(--ch-b)")}
        </linearGradient>
        <linearGradient id={wood} x1="0" y1="0" x2="0" y2="1">
          {stops("var(--ch-w1)", "var(--ch-w2)", "var(--ch-w3)")}
        </linearGradient>
        <linearGradient id={top} x1="0" y1="0" x2="0" y2="1">
          {stops("var(--ch-w0)", "var(--ch-w1)", "var(--ch-w2)")}
        </linearGradient>
        <linearGradient id={inside} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--ch-w3)" />
          <stop offset=".62" stopColor="var(--ch-w3)" />
          <stop offset="1" stopColor="var(--ch-glow)" />
        </linearGradient>
        <linearGradient id={gold} x1="0" y1="0" x2="0" y2="1">
          {stops("#fff0bd", "#f0c75e", "#c9901f")}
        </linearGradient>
        <clipPath id={clip}>
          <path d={lid} />
        </clipPath>
      </defs>

      <ellipse className="rw-ch-ground" cx="64" cy="110" rx="48" ry="5" />

      {/* The lid, standing up behind: its inside, lit from below. */}
      <g className="rw-ch-up">
        <path d="M17 60 21 27C23 15 33 9 46 9H82C95 9 105 15 107 27L111 60Z" fill={url(metal)} />
        <path d="M23.5 60 26.6 29C28 19.5 35.6 14.5 46.4 14.5H81.6C92.4 14.5 100 19.5 101.4 29L104.5 60Z" fill={url(inside)} />
        <path d="M38 16.6 35 60M90 16.6 93 60" stroke="var(--ch-m)" strokeOpacity=".32" strokeWidth="5" />
      </g>

      {/* What is in it: a low heap that catches the light. */}
      <g className="rw-ch-in">
        <path d="M22 62C30 51 46 45 64 45S98 51 106 62Z" fill="var(--ch-w3)" />
        <path d="M27 62C35 53 48 48.5 64 48.5S93 53 101 62Z" fill={url(gold)} fillOpacity=".5" />
        {[
          [40, 57, 6.4],
          [88, 57, 6.4],
          [53, 52.5, 6.8],
          [76, 52.5, 6.8],
          [64.5, 49.5, 7.4],
        ].map(([x, y, r]) => (
          <g key={x}>
            <circle cx={x} cy={y} r={r} fill={url(gold)} stroke="#8a5f12" strokeOpacity=".7" strokeWidth=".9" />
            <circle cx={x} cy={y} r={r - 2.6} fill="none" stroke="#8a5f12" strokeOpacity=".45" strokeWidth=".9" />
          </g>
        ))}
      </g>

      <g className="rw-ch-body">
        <path d="M18 62H110V99A9 9 0 0 1 101 108H27A9 9 0 0 1 18 99Z" fill={url(wood)} />
        <path d="M18 78H110M18 93H110" stroke="var(--ch-w3)" strokeWidth="1.4" />
        {BANDS.map((x) => (
          <g key={x}>
            <path d={`M${x} 62h9v46h-9z`} fill={url(metal)} />
            <circle cx={x + 4.5} cy="74" r="1.5" fill="var(--ch-b)" />
            <circle cx={x + 4.5} cy="101" r="1.5" fill="var(--ch-b)" />
          </g>
        ))}
        <rect x="16" y="60" width="96" height="6.5" rx="2" fill={url(metal)} />
        <path d="M55 62H73V74C73 79 69 82.5 64 82.5S55 79 55 74Z" fill={url(metal)} stroke="var(--ch-w3)" strokeWidth="1.2" />
        <path d="M64 68.2a2.7 2.7 0 0 1 1.5 4.95l.8 4.05h-4.6l.8-4.05A2.7 2.7 0 0 1 64 68.2Z" fill="var(--ch-w3)" />
      </g>

      <g className="rw-ch-lid">
        <path d={lid} fill={url(top)} />
        <g clipPath={url(clip)}>
          <path d="M18 42H110" stroke="var(--ch-w3)" strokeOpacity=".7" strokeWidth="1.4" />
          {BANDS.map((x) => (
            <path key={x} d={`M${x} 20h9v42h-9z`} fill={url(metal)} />
          ))}
          <path d="M22 46C23 35 32 29.5 46 29.5H82C96 29.5 105 35 106 46" fill="none" stroke="var(--ch-a)" strokeOpacity=".22" strokeWidth="1.6" />
        </g>
        <rect x="16" y="54" width="96" height="6" rx="2" fill={url(metal)} />
        <path d="M58.5 50.5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2V66a5.5 5.5 0 0 1-11 0Z" fill={url(metal)} stroke="var(--ch-w3)" strokeWidth="1.2" />
      </g>
    </svg>
  );
}
