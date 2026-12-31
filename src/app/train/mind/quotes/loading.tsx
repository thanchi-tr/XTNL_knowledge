import { Skeleton } from "@/components/ui/Tabs";

/** Static blocks where the page's will be: the last one, what is kept, the form and the list; no shimmer. */
export default function Loading() {
  return (
    <div className="page narrow" aria-busy="true">
      <span className="sr-only">Loading</span>
      <div style={{ display: "flex", flexDirection: "column", gap: 40, paddingTop: 12 }}>
        {[80, 48, 104, 208].map((h) => (
          <div key={h} style={{ display: "grid", gap: 8 }}>
            <Skeleton w={120} h={20} />
            <Skeleton h={h} r={20} />
          </div>
        ))}
      </div>
    </div>
  );
}
