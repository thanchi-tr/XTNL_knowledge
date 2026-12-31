// The sky at the end of the day (components/reward/SkyBand.tsx): the fifteen skies are imported by the segments that draw them, never globally.
import "../skies.css";

export default function NowLayout({ children }: { children: React.ReactNode }) {
  return children;
}
