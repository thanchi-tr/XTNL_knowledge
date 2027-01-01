import "@/components/now/now.css";
import "@/components/reward/reward.css";
import { LevelBarFrame } from "@/components/reward/LevelBar";
import { FocusMode } from "@/components/shell/FocusMode";
import { Skeleton } from "@/components/ui/Tabs";

/** The opening screen before its first thing is known: the same frame, so nothing jumps when it comes. */
export default function NowLoading() {
  return (
    <div className="nw" aria-busy="true">
      <FocusMode />
      <p className="sr-only" role="status">
        Loading today
      </p>
      <div className="nw-main" aria-hidden="true">
        <div className="nw-top">
          <LevelBarFrame />
          <Skeleton w={150} h={14} />
          <Skeleton w={200} h={14} />
        </div>
        <div className="nw-scroll">
          <div className="nw-item">
            <Skeleton w={110} h={14} />
            <Skeleton w="85%" h={30} />
          </div>
        </div>
      </div>
    </div>
  );
}
