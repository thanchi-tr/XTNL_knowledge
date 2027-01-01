import { Skeleton } from "@/components/ui/Tabs";

/** The collection's geometry while it loads: its heading, one open shelf of eight, four folded ones; no shimmer. */
export function CollectionSkeleton() {
  return (
    <div className="co-page" aria-busy="true">
      <span className="sr-only">Loading your collection</span>
      <header className="co-top">
        <Skeleton w="72%" h={30} />
      </header>
      <div className="co-shelves">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="co-shelf">
            <div className="co-fold">
              {i > 0 && <Skeleton w={56} h={56} r={16} />}
              <span className="co-name">
                <Skeleton w="50%" h={18} />
              </span>
            </div>
            {i === 0 && (
              <div className="co-boards">
                {Array.from({ length: 8 }, (_, n) => (
                  <Skeleton key={n} h={72} r={16} />
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
