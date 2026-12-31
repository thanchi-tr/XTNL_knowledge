/**
 * The Places routes' loading blocks, each at its own page's geometry at 344 so nothing jumps when the page lands: the
 * list (the search with Check in, a row of filters, two photo cards), the form (Check in and Edit: the photo, the kind
 * and the name, the stars, the comment, Save) and a visit (a 4:3 photo, its name, stars and day, the comment, the map).
 * Static blocks, no shimmer; aria-busy with one sr-only line. No hooks, no state, nothing read.
 */
import { Skeleton } from "@/components/ui/Tabs";

const COLUMN = { display: "flex", flexDirection: "column", gap: 24, paddingTop: 12 } as const;
const GROUP = { display: "flex", flexDirection: "column", gap: 10 } as const;
const ROW = { display: "flex", gap: 8 } as const;

/** Where a photo will be. */
function PhotoBlock() {
  return <span aria-hidden="true" className="skel" style={{ display: "block", width: "100%", aspectRatio: "4 / 3", borderRadius: 24 }} />;
}

export function ListSkeleton() {
  return (
    <div className="page" style={{ maxWidth: 920 }} aria-busy="true">
      <span className="sr-only">Loading your places</span>
      <div style={COLUMN}>
        <div style={ROW}>
          <Skeleton h={52} r={26} />
          <span style={{ flex: "none", width: 126 }}>
            <Skeleton h={52} r={26} />
          </span>
        </div>
        <Skeleton h={44} r={22} />
        {[0, 1].map((n) => (
          <div key={n} style={GROUP}>
            <PhotoBlock />
            <Skeleton w="55%" h={24} r={8} />
            <Skeleton w="70%" h={16} />
          </div>
        ))}
      </div>
    </div>
  );
}

export function FormSkeleton({ label }: { label: string }) {
  return (
    <div className="page narrow" aria-busy="true">
      <span className="sr-only">{label}</span>
      <div style={{ ...COLUMN, gap: 28 }}>
        <div style={GROUP}>
          <Skeleton h={128} r={24} />
          <Skeleton w={150} h={44} r={22} />
        </div>
        <div style={GROUP}>
          <Skeleton h={48} r={24} />
          <Skeleton h={70} r={22} />
        </div>
        <Skeleton w={260} h={96} r={24} />
        <Skeleton h={98} r={22} />
        <Skeleton h={52} r={26} />
      </div>
    </div>
  );
}

export function VisitSkeleton() {
  return (
    <div className="page narrow" aria-busy="true">
      <span className="sr-only">Loading the visit</span>
      <div style={COLUMN}>
        <PhotoBlock />
        <div style={GROUP}>
          <Skeleton w="60%" h={30} r={8} />
          <Skeleton w={150} h={22} />
          <Skeleton w="70%" h={16} />
        </div>
        <Skeleton h={62} r={8} />
        <div style={ROW}>
          <Skeleton w={150} h={44} r={22} />
          <Skeleton w={124} h={44} r={22} />
        </div>
      </div>
    </div>
  );
}
