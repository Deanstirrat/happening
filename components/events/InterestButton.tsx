"use client";

import { useEffect, useState } from "react";
import { Heart } from "lucide-react";
import { isEventSaved, setEventSaved, subscribeSavedEvents } from "@/lib/savedEvents";
import { getSessionId } from "@/lib/sessionId";

type Variant = "detail" | "overlay" | "compact";

interface InterestButtonProps {
  eventId: string;
  initialCount: number;
  variant?: Variant;
}

export default function InterestButton({ eventId, initialCount, variant = "detail" }: InterestButtonProps) {
  const [count, setCount] = useState(initialCount);
  const [interested, setInterested] = useState(false);
  const [pending, setPending] = useState(false);
  const [popping, setPopping] = useState(false);

  // Initial vote state is read from localStorage (anonymous, no server round-trip).
  useEffect(() => {
    const sync = () => setInterested(isEventSaved(eventId));
    sync();
    return subscribeSavedEvents(sync);
  }, [eventId]);

  const [message, setMessage] = useState("");
  useEffect(() => {
    if (message) {
      const t = setTimeout(() => setMessage(""), 3200);
      return () => clearTimeout(t);
    }
  }, [message]);
  async function toggle(e: React.MouseEvent) {
    // Cards wrap this button in a <Link>; don't navigate or bubble.
    e.preventDefault();
    e.stopPropagation();
    if (pending) return;

    const next = !interested;
    setMessage("");
    // Optimistic update.
    setInterested(next);
    if (next) setPopping(true);
    setCount((c) => Math.max(0, c + (next ? 1 : -1)));
    setEventSaved(eventId, next);
    setPending(true);

    try {
      const res = await fetch(`/api/events/${eventId}/interest`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: getSessionId(), interested: next }),
      });
      if (!res.ok) throw new Error("request failed");
      const data = await res.json();
      setMessage(
        next
          ? isEventSaved(eventId)
            ? "Saved on this device"
            : "Device storage unavailable"
          : "Removed from saved",
      );
      // Reconcile with authoritative server count.
      if (typeof data.count === "number") setCount(data.count);
      if (typeof data.interested === "boolean") {
        setInterested(data.interested);
        setEventSaved(eventId, data.interested);
      }
    } catch {
      setMessage("Couldn’t save. Try again.");
      // Revert on failure.
      setInterested(!next);
      setCount((c) => Math.max(0, c + (next ? -1 : 1)));
      setEventSaved(eventId, !next);
    } finally {
      setPending(false);
    }
  }

  const label = interested ? "Remove interest" : "I'm interested";
  const countLabel = count > 0 ? count.toLocaleString() : "";

  // Spring-pop wrapper around the heart; cleared when the animation finishes.
  const heartWrap = (size: number) => (
    <span
      className={`inline-flex shrink-0 ${popping ? "heart-pop" : ""}`}
      onAnimationEnd={() => setPopping(false)}
    >
      <Heart
        size={size}
        className={interested ? "text-primary" : ""}
        fill={interested ? "currentColor" : "none"}
      />
    </span>
  );

  if (variant === "detail") {
    return (
      <button
        type="button"
        onClick={toggle}
        aria-pressed={interested}
        aria-label={label}
        title={message || label}
        className={`relative z-20 btn-secondary w-full py-3 text-sm flex items-center justify-center gap-2 ${
          interested ? "!bg-primary/15" : ""
        }`}
      >
        {heartWrap(15)}
        {interested ? "interested" : "i'm interested"}
        {countLabel && <span className="opacity-70">· {countLabel}</span>}
        <span
          role="status"
          className={
            message
              ? "absolute bottom-full right-0 mb-1 bg-black text-white rounded px-2 py-1 text-xs w-max max-w-40"
              : "sr-only"
          }
        >
          {message}
        </span>
      </button>
    );
  }

  // overlay (on card images) + compact (in card text rows): a small pill.
  const pillBase =
    variant === "overlay"
      ? "bg-black/65 text-white hover:bg-black/80"
      : "bg-surface-container-high text-on-surface-variant hover:bg-surface-container-highest";

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={interested}
      aria-label={label}
      title={message || label}
      className={`relative z-20 flex items-center gap-1 rounded-full min-h-[1.75rem] px-2.5 py-1 text-[0.7rem] font-body font-semibold transition-all ${pillBase} ${
        interested ? "ring-1 ring-primary/60" : ""
      }`}
    >
      {heartWrap(12)}
      {countLabel || "interested"}
      <span
        role="status"
        className={
          message
            ? "absolute bottom-full right-0 mb-1 bg-black text-white rounded px-2 py-1 text-xs w-max max-w-40"
            : "sr-only"
        }
      >
        {message}
      </span>
    </button>
  );
}
