/** The way back at the top of a page that is reached from another one and is no tab of its own (Skills, Loadout). 44 px high. */
import Link from "next/link";
import { Icon } from "@/components/ui/Icon";

export function BackLink({ href, children }: { href: string; children: string }) {
  return (
    <Link className="back-link" href={href}>
      <Icon name="chev" size={18} />
      {children}
    </Link>
  );
}
