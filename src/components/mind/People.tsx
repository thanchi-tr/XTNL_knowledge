import { LOW_CARD_GP } from "@/lib/mind";
import { PEOPLE_TITLE } from "@/lib/mind-support";
import { Contacts } from "./Contacts";

/** Said under them where the words are typed. */
export const PEOPLE_KEPT = "Nothing is saved or sent. Your words stay here.";

/**
 * People to talk to, wherever a line about wanting to die or self-harm is typed (mind-support.ts needsPeople), in the
 * words of Now's own box. The place that shows it saves nothing by itself, and keeps the words. Its look (people.css)
 * comes with the capture sheet, which is on every page.
 */
export function People() {
  return (
    <div className="people">
      <p className="people-t" role="status">
        {PEOPLE_TITLE}
      </p>
      <Contacts />
      <p className="people-m">{LOW_CARD_GP}</p>
    </div>
  );
}
