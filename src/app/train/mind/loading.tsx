import { Skeleton } from "@/components/ui/Tabs";
import "@/components/mind/mind.css";

/** Static blocks where the page's will be: Check in, the sentence, the picture and the day; no shimmer. */
export default function Loading() {
  return (
    <div className="page narrow cq-main mind-page" aria-busy="true">
      <span className="sr-only">Loading</span>
      <div style={{ display: "flex", flexDirection: "column", gap: 14, paddingTop: 21, maxWidth: 600 }}>
        <Skeleton h={48} r={24} />
        <Skeleton w={180} h={20} />
        <Skeleton w="80%" h={28} />
        <Skeleton h={200} r={12} />
        <Skeleton h={44} r={22} />
        <Skeleton w="60%" h={20} />
      </div>
    </div>
  );
}
