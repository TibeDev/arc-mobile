import { useEffect, useState } from "react";
import { prefersReducedMotion } from "../lib/motion";

export function usePresence(open: boolean, durationMs = 80) {
  const [mounted, setMounted] = useState(open);

  useEffect(() => {
    const timeout = open
      ? window.setTimeout(() => setMounted(true), 0)
      : mounted
        ? window.setTimeout(
            () => setMounted(false),
            prefersReducedMotion() ? 0 : durationMs,
          )
        : 0;
    return () => window.clearTimeout(timeout);
  }, [durationMs, mounted, open]);

  const reduced = prefersReducedMotion();
  return {
    mounted: reduced ? open : open || mounted,
    closing: !reduced && !open && mounted,
  };
}

export default usePresence;
