/** The line that shows where a search found something, its words marked (brain-search.ts snippetOf). */
export function Snippet({ parts }: { parts: { text: string; hit: boolean }[] }) {
  return <span className="br-snip">{parts.map((p, i) => (p.hit ? <mark key={i}>{p.text}</mark> : p.text))}</span>;
}
