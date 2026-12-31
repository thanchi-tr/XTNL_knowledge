import "@/components/today/today.css";
import "@/components/reward/reward.css";
import "@/components/today/momentum.css";
import { LevelBarFrame } from "@/components/reward/LevelBar";
import { Skeleton } from "@/components/ui/Tabs";

/**
 * The Today board's skeleton (the Tasks section): static cards at the board's final geometry,
 * in the same one-DOM, three-order layout (so nothing jumps when the board
 * streams in), and nothing shimmers or fades.
 */
export default function TodayLoading() {
  return (
    <div className="page today-board cq-main" aria-busy="true">
      <p className="sr-only" role="status">
        Loading today&apos;s board
      </p>
      <div className="board" aria-hidden="true">
        {/* The level, the days, the three things and the chest: their places, and no figure. */}
        <div className="strip o3">
          <div className="mo-strip">
            <div className="mo-bar">
              <LevelBarFrame />
            </div>
            <div className="mo-day">
              <Skeleton w={180} h={14} />
            </div>
            <div className="mo-locks">
              {[0, 1, 2].map((i) => (
                <div key={i} className="mo-lock">
                  <span className="mo-ring" />
                  <Skeleton w={40} h={14} />
                </div>
              ))}
            </div>
            <div className="mo-chest" />
          </div>
        </div>

        <div className="c2">
          {[3, 3].map((rows, lane) => (
            <div key={lane} className={`today-lane o${5 + lane}`}>
              <div className="lane-h">
                <Skeleton w={80} h={12} />
              </div>
              <div className="card lane-body">
                {Array.from({ length: rows }, (_, i) => (
                  <div key={i} className="t-row">
                    <div className="row">
                      <span style={{ display: "grid", placeItems: "center" }}>
                        <Skeleton w={24} h={24} r={12} />
                      </span>
                      <div style={{ display: "grid", gap: 6 }}>
                        <Skeleton w="65%" h={15} />
                        <Skeleton w="45%" h={12} />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="c1b">
          {/* The plan card: capacity and today's XP on one line, Record yesterday under it. */}
          <div className="card today-plan o2 ask-host">
            <div className="plan-cells">
              {[110, 80].map((w) => (
                <div key={w} className="plan-cell">
                  <Skeleton w={w} h={14} />
                </div>
              ))}
            </div>
            <div style={{ minHeight: 44, display: "grid", alignItems: "center" }}>
              <Skeleton w={150} h={14} />
            </div>
          </div>
          {/* Due elsewhere: one slim row (the board draws none when nothing is due in Ideas or Body). */}
          <div className="card today-away o2">
            <div className="away-row">
              <Skeleton w="60%" h={14} />
            </div>
          </div>
        </div>

        <div className="c3">
          <div className="o9">
            <div className="sec-h">
              <Skeleton w={70} h={12} />
            </div>
            <div className="card" style={{ padding: 14, display: "grid", gap: 10 }}>
              <Skeleton w="75%" h={15} />
              <Skeleton w="100%" h={8} />
              <Skeleton w="55%" h={12} />
            </div>
          </div>
          <div className="card o10" style={{ minHeight: 104 }} />
          <div className="card o11" style={{ minHeight: 70 }} />
        </div>
      </div>
    </div>
  );
}
