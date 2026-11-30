import { useEffect, useState } from "react";
import { isTauri } from "../auth/auth.ts";

/** Android always uses touch navigation; narrow web previews use it as well. */
export function useMobileLayout() {
  const [narrow, setNarrow] = useState(() => typeof window.matchMedia === "function" && window.matchMedia("(max-width: 768px)").matches);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const query = window.matchMedia("(max-width: 768px)");
    const changed = () => setNarrow(query.matches);
    changed(); query.addEventListener("change", changed);
    return () => query.removeEventListener("change", changed);
  }, []);
  return /Android/i.test(navigator.userAgent) || (!isTauri() && narrow);
}
