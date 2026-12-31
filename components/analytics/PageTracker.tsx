"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { getSessionId } from "@/lib/sessionId";

export default function PageTracker() {
  const pathname = usePathname();

  useEffect(() => {
    try {
      const sessionId = getSessionId();
      fetch("/api/track/visit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, path: pathname }),
        keepalive: true,
      });
    } catch {
      // ignore
    }
  }, [pathname]);

  useEffect(() => {
    // Use the same anonymous session and hourly deduplication as page views.
    // Neither precise location nor outbound URL is sent.
    function record(action: string) {
      try {
        void fetch("/api/track/visit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionId: getSessionId(), path: "/actions/" + action + pathname }),
          keepalive: true,
        }).catch(() => {});
      } catch {}
    }
    function click(event: MouseEvent) {
      if (!(event.target instanceof Element)) return;
      const action = event.target.closest("a")?.dataset.discoveryAction;
      if (action) record(action);
    }

    document.addEventListener("click", click);
    return () => document.removeEventListener("click", click);
  }, [pathname]);
  return null;
}
