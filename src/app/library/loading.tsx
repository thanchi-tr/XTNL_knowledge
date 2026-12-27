import { Skeleton } from "@/components/ui/Tabs";
import "@/components/library/study.css";

/** Static blocks at the Brain home's geometry (search, what is due, recent rows, topics); no shimmer. */
export default function Loading() {
  return (
    <div className="page br-page" aria-busy="true">
      <span className="sr-only">Loading</span>
      <div className="lib-search">
        <Skeleton h={52} r={26} />
      </div>
      <div className="br-due">
        <Skeleton w={168} h={40} r={12} />
        <Skeleton w={96} h={52} r={26} />
      </div>
      {[6, 5].map((rows) => (
        <div key={rows} className="br-sec">
          <Skeleton w={72} h={14} />
          {Array.from({ length: rows }, (_, i) => (
            <div key={i} style={{ display: "grid", gap: 8, padding: "12px 0" }}>
              <Skeleton w={i % 2 ? "64%" : "88%"} h={18} />
              <Skeleton w="32%" h={12} />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
