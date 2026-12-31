/** Date utilities for San Francisco (America/Los_Angeles) timezone. */

const TZ = "America/Los_Angeles";

/**
 * Create a Date from SF local time components (handles DST automatically).
 * Use this instead of `new Date(year, month-1, day, hours, minutes)` which
 * creates a date in server local time (UTC on production) rather than SF time.
 *
 * @param month 1-based (January = 1)
 */
export function sfDateFromLocal(
  year: number,
  month: number,
  day: number,
  hours: number,
  minutes: number,
): Date {
  // Try the earlier occurrence of a repeated hour. Spring gaps move forward.
  const wall = Date.UTC(year, month - 1, day, hours, minutes);
  const early = new Date(wall + 7 * 3600000);
  return sfHourOf(early) === new Date(wall).getUTCHours() ? early : new Date(wall + 8 * 3600000);
}

/**
 * Format a Date as "yyyy-MM-dd'T'HH:mm" in SF timezone.
 * Use for populating <input type="datetime-local"> fields so admins see SF time.
 */
export function formatDatetimeLocalSF(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  const hour = get("hour") === "24" ? "00" : get("hour");
  return `${get("year")}-${get("month")}-${get("day")}T${hour}:${get("minute")}`;
}

/** Returns the UTC timestamp for midnight (start of day) in SF timezone for a YYYY-MM-DD string */
export function sfDayStart(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  return sfDateFromLocal(y, m, d, 0, 0);
}

/** Returns the UTC timestamp for 23:59:59.999 (end of day) in SF timezone for a YYYY-MM-DD string */
export function sfDayEnd(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(sfDateFromLocal(y, m, d + 1, 0, 0).getTime() - 1);
}

/** Returns YYYY-MM-DD in SF timezone */
const dayFormatter = new Intl.DateTimeFormat("sv-SE", { timeZone: TZ });
export function sfDayKey(date: Date): string {
  return dayFormatter.format(date);
}

export function isTodaySF(date: Date): boolean {
  return sfDayKey(date) === sfDayKey(new Date());
}

export function isTomorrowSF(date: Date): boolean {
  const todayKey = sfDayKey(new Date());
  const [y, m, d] = todayKey.split("-").map(Number);
  const tom = new Date(y, m - 1, d + 1); // JS handles month/year overflow
  const tomorrowKey = [
    tom.getFullYear(),
    String(tom.getMonth() + 1).padStart(2, "0"),
    String(tom.getDate()).padStart(2, "0"),
  ].join("-");
  return sfDayKey(date) === tomorrowKey;
}

/** "6:00 PM" */
export function formatTimeSF(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: TZ,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}

/** "Wednesday, March 25, 2026" */
export function formatDateLongSF(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: TZ,
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

/** "wednesday, mar 25" (lowercased for DateGroup header) */
export function formatDateMediumSF(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: TZ,
    weekday: "long",
    month: "short",
    day: "numeric",
  })
    .format(date)
    .toLowerCase();
}

/** "Mar 25" */
export function formatDateShortSF(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: TZ,
    month: "short",
    day: "numeric",
  }).format(date);
}

/** "Mar 25 · 6:00 PM" */
export function formatDateTimeSF(date: Date): string {
  return `${formatDateShortSF(date)} · ${formatTimeSF(date)}`;
}

/** "MON, OCT 21 • 10:00 PM" — for featured carousel overlay */
export function formatCarouselDateSF(date: Date): string {
  const datePart = new Intl.DateTimeFormat("en-US", {
    timeZone: TZ,
    weekday: "short",
    month: "short",
    day: "numeric",
  })
    .format(date)
    .toUpperCase();
  return `${datePart} • ${formatTimeSF(date)}`;
}

/** "MON, OCT 21" — for featured carousel overlay when event is all-day */
export function formatCarouselDateOnlySF(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: TZ,
    weekday: "short",
    month: "short",
    day: "numeric",
  })
    .format(date)
    .toUpperCase();
}

/** Returns the SF local hour (0-23) for a given Date */
const hourFormatter = new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", hourCycle: "h23" });
export function sfHourOf(date: Date): number {
  const h = Number(hourFormatter.format(date));
  return h === 24 ? 0 : h;
}

/** Returns the SF local minute (0-59) for a given Date */
export function sfMinuteOf(date: Date): number {
  return Number(new Intl.DateTimeFormat("en-US", { timeZone: TZ, minute: "numeric" }).format(date));
}

/** Returns true if the SF local hour falls within the named time-of-day bucket */
export function matchesTimeOfDay(date: Date, bucket: string): boolean {
  const h = sfHourOf(date);
  switch (bucket) {
    case "morning":
      return h >= 6 && h < 12;
    case "afternoon":
      return h >= 12 && h < 18;
    case "evening":
      return h >= 18 && h < 22;
    case "night":
      return h >= 22 || h < 6;
    default:
      return true;
  }
}

/** "20260325T180000" for Google Calendar links */
export function formatGCalSF(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  // hour12: false can return "24" for midnight; normalize to "00"
  const hour = get("hour") === "24" ? "00" : get("hour");
  return `${get("year")}${get("month")}${get("day")}T${hour}${get("minute")}${get("second")}`;
}
