import { useEffect, useState } from "react";

/**
 * Delays unmount briefly on close so CSS enter/exit transitions complete cleanly.
 */
export function useAnimatedPresence(open, durationMs = 200) {
  const [rendered, setRendered] = useState(Boolean(open));
  const [visible, setVisible] = useState(Boolean(open));

  if (open && !rendered) {
    setRendered(true);
  }

  useEffect(() => {
    if (open) {
      let raf2 = 0;
      const raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => setVisible(true));
      });
      return () => {
        cancelAnimationFrame(raf1);
        cancelAnimationFrame(raf2);
      };
    }

    const raf = requestAnimationFrame(() => setVisible(false));
    const timer = setTimeout(() => setRendered(false), durationMs);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
    };
  }, [open, durationMs]);

  return { rendered, visible };
}
