import type { ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";

/** The hub's last line: what changes a review's pay right now (the loadout, boons, penalties, fatigue), closed until asked for. */
export function HubMore({ children }: { children: ReactNode }) {
  return (
    <details className="rv-more">
      <summary>
        What changes a review now
        <Icon name="chev" size={16} />
      </summary>
      <div className="rv-col">{children}</div>
    </details>
  );
}
