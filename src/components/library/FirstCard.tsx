/**
 * What a Brain with nothing in it shows, on its home and on Review: why one sentence is worth writing down, and the one
 * button that starts it. The card makes its own place (field-create.ts), so nothing has to be set up first.
 */
import { Button } from "@/components/ui/Button";
import "./first-card.css";

export function FirstCard() {
  return (
    <section className="fc" aria-labelledby="fc-h">
      <h2 id="fc-h">Remember one thing</h2>
      <p>Write one sentence, and it comes back just before you&apos;d forget it.</p>
      <Button variant="primary" size="lg" href="/add">
        Write your first card
      </Button>
    </section>
  );
}
