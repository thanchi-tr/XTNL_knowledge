"use client";

import { openCapture } from "@/components/capture/events";
import { Button } from "@/components/ui/Button";

/** Opens the add sheet for a habit in the person's own words. Nothing is saved by the tap. */
export function AddHabit() {
  return (
    <Button variant="primary" className="hh-add" aria-haspopup="dialog" onClick={() => openCapture()}>
      Add one
    </Button>
  );
}
