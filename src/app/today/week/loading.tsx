import { WeekLoadingShape } from "@/components/home/YourWeek";

/** Your week's places while it loads, static. */
export default function WeekLoading() {
  return (
    <div className="page wk-page cq-main">
      <WeekLoadingShape />
    </div>
  );
}
