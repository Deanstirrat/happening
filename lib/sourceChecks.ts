import { decodeHtmlEntities } from "./decodeEntities";
import { sfDateFromLocal, sfDayKey } from "./sfDate";
import type { ScrapedEvent } from "./types";

// The List prints doors/show in that order. Never use the price or age as a time.
export function foopeeTime(text: string) {
  text = text.replace(/\bnoon\b/gi, "12pm").split(/(?:\btil\b|\buntil\b|\s+and\s+|(?<=pm|am)\s*[-–])/i)[0];
  const times = [...text.matchAll(/\b(1[0-2]|[1-9])(?::([0-5]\d))?\s*([ap])m\b/gi)];
  if (!times.length || times.length > 2) return;
  if (times.length === 2 && text.slice(times[0].index! + times[0][0].length, times[1].index).trim() !== "/")
    return;
  const [, h, m, period] = times.at(-1)!;
  return [(+h % 12) + (period.toLowerCase() === "p" ? 12 : 0), Number(m || 0)] as const;
}

export function dateOnly(date: Date) {
  const [y, m, d] = sfDayKey(date).split("-").map(Number);
  return sfDateFromLocal(y, m, d, 12, 0);
}

export function readListing(event: ScrapedEvent, html: string) {
  const host = new URL(event.sourceUrl).hostname;
  const funcheap = host === "sf.funcheap.com";
  const eb = host === "www.eventbrite.com" || host === "www.eventbrite.ca";
  const social = ["partiful.com", "lu.ma", "luma.com"].includes(host);
  if (
    !social &&
    !eb &&
    !funcheap &&
    !["themidwaysf.com", "www.themidwaysf.com", "1015.com", "www.1015.com"].includes(host)
  )
    return false;
  const candidates = [];
  for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const parsed = JSON.parse(m[1]);
      for (const node of parsed["@graph"] ?? [parsed].flat()) {
        if (/Event$/.test(node?.["@type"]) && typeof node.startDate === "string") candidates.push(node);
      }
    } catch {
      continue;
    }
  }
  if (candidates.length !== 1) return false;
  const item = candidates[0];
  if (!/T\d\d:\d\d.*(?:Z|[+-]\d\d:?\d\d)$/.test(item.startDate)) return false;
  const start = new Date(item.startDate);
  if (!Number.isFinite(+start) || /Cancelled|Postponed/i.test(item.eventStatus)) return false;
  const normalize = (s: string) =>
    decodeHtmlEntities(s)
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "");
  const a = normalize(event.title),
    b = normalize(String(item.name || ""));
  if (!a || !b || (a !== b && !(Math.min(a.length, b.length) >= 6 && (a.startsWith(b) || b.startsWith(a)))))
    return false;
  if (social) {
    const name = item.location?.name;
    if (
      typeof name === "string" &&
      /^Across the Street from Flywheel Coffee/i.test(name) &&
      item.location?.address?.streetAddress === "672 Stanyan St"
    ) {
      event.venueName = name;
      event.latitude = event.longitude = undefined;
    }
    if (typeof name === "string" && hiddenLocation(name)) {
      event.venueName = "To Be Announced";
      event.venueAddress = undefined;
      event.latitude = event.longitude = undefined;
    } else if (typeof name === "string" && /^Frontier Tower.*995 Market Street, San Francisco/i.test(name)) {
      event.venueName = name.split(" 995")[0];
      event.venueAddress = "995 Market St, San Francisco, CA";
    }
    return true;
  }
  if (eb && sfDayKey(start) !== sfDayKey(event.startDate)) return false;
  if (funcheap) {
    if (sfDayKey(start) !== sfDayKey(event.startDate)) return false;
    const place = item.location;
    if (typeof place?.name === "string") {
      event.venueName = decodeHtmlEntities(place.name).trim();
      if (typeof place.address === "string" && !hiddenLocation(event.venueName))
        event.venueAddress = decodeHtmlEntities(place.address).trim();
    }
  }
  event.startDate = start;
  event.allDay = false;
  const end = new Date(item.endDate);
  event.endDate = +end > +start && +end - +start <= 86400000 ? end : undefined;
  return true;
}

export function hiddenLocation(name?: string | null) {
  return /^(?:host tba|location to be announced|exact location will be sent|secret location|private location|to be announced|tba|online|all over san francisco|san francisco bay area|somewhere)\b/i.test(
    name?.trim() ?? "",
  );
}

export function suspectOccurrence(event: ScrapedEvent) {
  const day = sfDayKey(event.startDate);
  const dated = event.sourceUrl.match(
    /^https?:\/\/(?:www\.)?beauxsf\.com\/events\/(\d{4})\/(\d{1,2})\/(\d{1,2})\//i,
  );
  if (dated && day !== [dated[1], dated[2].padStart(2, "0"), dated[3].padStart(2, "0")].join("-"))
    return true;
  if (
    /^https:\/\/sfcm\.edu\/.*\/\d{8}\/?$/.test(event.sourceUrl) &&
    !event.sourceUrl.includes(day.replaceAll("-", ""))
  )
    return true;
  if (/imagination-mondays-union-square-sf\/?$/.test(event.sourceUrl) && day > "2026-09-28") return true;
  if (
    /^https:\/\/sflive\.art\/event\/sfac-grant-info-session-at-potrero-library/i.test(event.sourceUrl) &&
    /Van Ness/i.test(event.venueAddress ?? "")
  )
    return true;
  if (
    /^(?:Event Detail|Gift Certificates?|New Conservatory Theatre Center|SFJAZZ Gala 2023 Highlights)\b/i.test(
      event.title,
    )
  )
    return true;
  if (/^https:\/\/(?:www\.)?audiosf\.com\/event\//.test(event.sourceUrl)) {
    const md = event.sourceUrl.match(/-(\d\d-\d\d)\/?$/)?.[1];
    if (md && md !== day.slice(5)) return true;
  }
  const weekday = event.title.match(
    /\bevery (monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i,
  )?.[1];
  return (
    !!weekday &&
    new Date(day).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" }).toLowerCase() !==
      weekday.toLowerCase()
  );
}

// Only hosted, single-event permalinks can move across calendar days.
// Series and venue calendars can legitimately share the same URL.
export function isSingleListing(slug: string, url: string) {
  return (
    (slug === "partiful" && /^https:\/\/partiful\.com\/e\/[\w-]+\/?$/.test(url)) ||
    (slug === "luma" && /^https:\/\/(?:lu\.ma|luma\.com)\/(?:e\/)?[\w-]+\/?$/.test(url)) ||
    (slug === "instagram" && /^https:\/\/(?:www\.)?instagram\.com\/(?:p|reel)\/[\w-]+\/?$/.test(url))
  );
}

export function applySourceRules(slug: string, event: ScrapedEvent) {
  const name = event.venueName?.trim() ?? "";
  if (
    slug === "badslava" &&
    /^mad dog in the fog$/i.test(name) &&
    /^(530|1568) Haight\b/i.test(event.venueAddress ?? "")
  ) {
    event.venueAddress = "1568 Haight St, San Francisco, CA";
    event.latitude = event.longitude = undefined;
  }
  if (hiddenLocation(name)) {
    event.latitude = event.longitude = undefined;
    event.venueAddress = undefined;
    if (/^exact location/i.test(name)) event.venueName = "Private location";
  }
  if (
    slug === "dothebay" &&
    /^(?:the )?lost church$/i.test(name) &&
    /2270 Broadway.*Oakland/i.test(event.venueAddress ?? "")
  ) {
    event.venueName = "The Lost Church";
    event.venueAddress = "988 Columbus Ave, San Francisco, CA";
    event.latitude = event.longitude = undefined;
    event.description = event.description?.replace(
      /at (?:The )?Lost Church in Oakland/gi,
      "at The Lost Church in San Francisco",
    );
  }
  if (slug === "badslava" && /^spark social sf$/i.test(name))
    event.venueAddress = "601 Mission Bay Blvd North, San Francisco, CA";
  if (slug === "foopee") {
    if (/^thrillhouse (?:reoorcs|records), s\.f\.$/i.test(name)) {
      event.venueName = "Thrillhouse Records";
      event.venueAddress = "3422 Mission St, San Francisco, CA";
    }
    if (name === "Sunset Village, S.F.") event.venueAddress = "4114 Judah St, San Francisco, CA";
    else if (name === "Natural Batting Cage, S.F.") event.venueAddress = "358 Brannan St, San Francisco, CA";
    else if (/^924 gilman street, s\.f\./i.test(name)) {
      event.venueName = "924 Gilman";
      event.venueAddress = "924 Gilman St, Berkeley, CA";
    } else if (/^ivy roomm?, albany?u?$/i.test(name)) {
      event.venueName = "Ivy Room";
      event.venueAddress = "860 San Pablo Ave, Albany, CA";
    } else if (/^sf jazz center, s\.?f\.?$/i.test(name)) {
      event.venueName = "SFJAZZ Center";
      event.venueAddress = "201 Franklin St, San Francisco, CA";
    } else {
      const street = name.match(/,\s*(\d+\s+[^,]+),\s*(S\.F\.|Oakland|Berkeley)$/i);
      if (street && !event.venueAddress)
        event.venueAddress =
          street[1] + ", " + (/^S\./i.test(street[2]) ? "San Francisco" : street[2]) + ", CA";
    }
  }
  if (slug === "cityboxoffice" && event.venueAddress) {
    const address = event.venueAddress;
    const line = address.slice(0, address.length / 2).trim();
    if (line + " " + line === address && /^\d/.test(line)) event.venueAddress = line + ", San Francisco, CA";
  }
  if (slug === "19hz" && name) {
    if (/^city nights \(san francisco\)$/i.test(name))
      event.venueAddress = "715 Harrison St, San Francisco, CA";
    if (/^(?:the midway gods and monsters|envelop at the midway) \(san francisco\)$/i.test(name))
      event.venueAddress = "900 Marin St, San Francisco, CA";
  }
  if (
    slug === "sflive" &&
    /^https?:\/\/(?:www\.)?theluckyhorseshoebar\.com\/#bluegrass-every-sunday/i.test(event.sourceUrl) &&
    new Date(sfDayKey(event.startDate)).getUTCDay() === 0
  ) {
    const [y, m, d] = sfDayKey(event.startDate).split("-").map(Number);
    event.startDate = sfDateFromLocal(y, m, d, 16, 0);
    event.endDate = sfDateFromLocal(y, m, d, 19, 0);
  }
}

export function sourceHold(slug: string, event: ScrapedEvent) {
  if (slug === "dothebay" && /lost church santa rosa/i.test(event.venueName ?? "")) return true;
  if (slug === "luma") return /^(?:venue placeholder|placeholder\s*-|test\s*-)/i.test(event.title);
  if (slug === "instagram")
    return /(?:watch the full show on youtube|thanks for coming out|thanks to everyone who came)/i.test(
      event.description ?? "",
    );
  if (slug !== "sflive") return false;
  if (suspectOccurrence(event) || event.tags?.includes("source-conflict")) return true;
  if (
    /742555221657|\/event\/apocalypse-sunday.*\/2026-11-01|\/ticket\/p\/83079934/.test(event.sourceUrl) &&
    sfDayKey(event.startDate) > "2026-12-31"
  )
    return true;
  if (
    event.title === "Goat Blood" &&
    /therhino.org/.test(event.sourceUrl) &&
    sfDayKey(event.startDate) > "2026-07-19"
  )
    return true;
  return false;
}
