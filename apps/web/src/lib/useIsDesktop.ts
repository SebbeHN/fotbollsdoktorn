import { useEffect, useState } from "react";

const QUERY = "(min-width: 1024px)";

/** True on wide screens (Tailwind `lg`), where the editor and TV views use their side-by-side layouts. */
export function useIsDesktop() {
  const [matches, setMatches] = useState(() => window.matchMedia(QUERY).matches);
  useEffect(() => {
    const mq = window.matchMedia(QUERY);
    const update = () => setMatches(mq.matches);
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return matches;
}
