import { hiddenLocation } from "./sourceChecks";
import { sfDayKey, sfHourOf } from "./sfDate";
import { genericPin, streetMatch } from "./verifiedLocations";

interface RecordToCheck {
  title: string;
  startDate: Date;
  endDate: Date | null;
  allDay: boolean;
  venueName: string | null;
  venueAddress: string | null;
  latitude: number | null;
  longitude: number | null;
  source: { slug: string };
  tags: string[];
}
export function qualityIssues(e: RecordToCheck, now = new Date()) {
  const issues: string[] = [];
  const { startDate: start, endDate: end, latitude: lat, longitude: lon } = e;
  if (e.tags.includes("source-conflict")) issues.push("Source conflict");
  if (end && end < start) issues.push("Reversed range");
  if (end && +end === +start) issues.push("Zero duration");
  if (e.tags.includes("check-end")) issues.push("Invalid end withheld");
  if (!e.allDay && sfHourOf(start) === 0 && start.getUTCMinutes() === 0) issues.push("Midnight start");
  if (e.source.slug === "instagram" && sfHourOf(start) === 16 && !start.getUTCMinutes())
    issues.push("Check flyer date");
  if (+start - +now > 366 * 86400000) issues.push("Far future");
  if (/insert band name|weekday template/i.test(e.title)) issues.push("Template");
  const day = sfDayKey(start);
  if (
    (/halloween|thanksgiving/i.test(e.title) && !["10", "11"].includes(day.slice(5, 7))) ||
    (/imagination mondays/i.test(e.title) && new Date(day).getUTCDay() !== 1)
  )
    issues.push("Schedule conflict");
  if (lat == null || lon == null) {
    if (!hiddenLocation(e.venueName))
      issues.push("Missing pin");
  } else {
    if (genericPin(lat, lon)) issues.push("Generic pin");
    if (+lat.toFixed(2) === lat && +lon.toFixed(2) === lon) issues.push("Rounded pin");
    const expected = streetMatch(e.venueName, e.venueAddress);
    if (expected && Math.hypot((lat - expected[1]) * 111, (lon - expected[2]) * 88) > 0.25)
      issues.push("Venue pin conflict");
    if (/lost church/i.test(e.venueName ?? "") && /oakland/i.test(e.venueAddress ?? ""))
      issues.push("City conflict");
  }
  if (/potrero library/i.test(e.title) && /Van Ness/i.test(e.venueAddress ?? ""))
    issues.push("Venue conflict");
  return issues;
}

export function blurbMatchesDate(blurb: string, date: Date) {
  const day = sfDayKey(date).slice(5);
  if (/new year[’']?s eve|\bnye\b/i.test(blurb)) return day === "12-31";
  if (/new year[’']?s day/i.test(blurb)) return day === "01-01";
  const weekday = blurb.match(
    /\b(?:this|on) (monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i,
  )?.[1];
  return (
    !weekday ||
    weekday.toLowerCase() ===
      date.toLocaleDateString("en-US", { timeZone: "America/Los_Angeles", weekday: "long" }).toLowerCase()
  );
}
