import { deleteCheck, dismissLowPattern } from "@/app/actions/mind";
import { checkUp, markQuote } from "@/app/actions/quotes";
import { CheckInStrip } from "./CheckInStrip";

/**
 * Today's check-in row, wired (a server component): the strip with the server actions it needs (log one and
 * get its answer, Undo, and the taps on the answer). The Today page renders it into TodayBoard's `checkIn` slot only while check-ins are open, ready and not
 * paused, so the page itself imports no action and the board nothing of Mind.
 */
export function CheckInSlot() {
  return <CheckInStrip actions={{ logCheck: checkUp, deleteCheck, markQuote, dismissLowPattern }} />;
}
