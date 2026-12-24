import { useCallback, useEffect, useRef, useState } from "react";
import { MOTION_HOLD_MS } from "../lib/motion";

export function useTransientState(holdMs = MOTION_HOLD_MS) {
  const [active, setActive] = useState(false);
  const timerRef = useRef(0);

  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  const show = useCallback(() => {
    window.clearTimeout(timerRef.current);
    setActive(true);
    timerRef.current = window.setTimeout(() => setActive(false), holdMs);
  }, [holdMs]);

  const reset = useCallback(() => {
    window.clearTimeout(timerRef.current);
    setActive(false);
  }, []);

  return { active, show, reset };
}

export default useTransientState;
