import { useEffect } from "react";

/** Names the browser tab after what a page shows, once that is known. */
export function usePageTitle(...parts: (string | undefined)[]) {
  const title = parts.filter(Boolean).join(" | ");
  useEffect(() => {
    if (title) document.title = `${title} | Facilix`;
  }, [title]);
}
