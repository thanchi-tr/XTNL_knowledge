import "@/components/habits/habits.css";
import { Skeleton } from "@/components/ui/Tabs";

/** Tasks › Habits' skeleton: the head line and three habits' five weeks at their final geometry, static. */
export default function HabitsLoading() {
  return (
    <div className="page hh-page cq-main" aria-busy="true">
      <p className="sr-only" role="status">
        Loading your habits
      </p>
      <div className="hh-day-line" aria-hidden="true">
        <Skeleton w={210} h={20} />
      </div>
      <div className="hh-weeks" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <div key={i} className="hh-week-card">
            <div className="hh-week-head">
              <Skeleton w={30} h={30} r={9} />
              <Skeleton w={150} h={18} />
            </div>
            <Skeleton w={220} h={180} r={8} />
            <Skeleton w={170} h={14} />
          </div>
        ))}
      </div>
    </div>
  );
}
