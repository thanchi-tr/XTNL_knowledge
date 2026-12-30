import { LOW_CARD_CONTACTS } from "@/lib/mind";

/** The people to talk to, each a tap to call or text (mind.ts holds the numbers and the day they were checked). */
export function Contacts() {
  return (
    <ul className="mind-contacts">
      {LOW_CARD_CONTACTS.map((c) => (
        <li key={c.label}>
          <a
            className="mind-tel"
            href={`${c.text ? "sms" : "tel"}:${c.contact.tel}`}
            aria-label={c.text ? `Text ${c.contact.name.replace(/ text$/, "")} on ${c.contact.number}` : `Call ${c.contact.name} on ${c.contact.number}`}
          >
            {c.label}
          </a>
        </li>
      ))}
    </ul>
  );
}
