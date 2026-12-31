import { prisma } from "@/lib/prisma";
import { addDays } from "date-fns";
import { Prisma, EventCategory } from "@prisma/client";
import { NON_MUSIC_CATEGORIES } from "@/lib/types";
import { sfDateFromLocal, sfDayKey, sfDayStart, sfDayEnd, matchesTimeOfDay } from "@/lib/sfDate";
import { matchesArtists } from "./artistMatch";

// Card-shaped projection shared by the list query and the by-ids lookup so both
// return the same EventSummary fields.
export const EVENT_CARD_SELECT = {
  id: true,
  title: true,
  startDate: true,
  endDate: true,
  allDay: true,
  venueName: true,
  venueAddress: true,
  neighborhood: true,
  category: true,
  price: true,
  isFree: true,
  imageUrl: true,
  sourceUrl: true,
  tags: true,
  performers: true,
  latitude: true,
  longitude: true,
  featured: true,
  featuredAt: true,
  featuredBlurb: true,
  source: { select: { slug: true, name: true } },
  externalInterest: true,
  _count: { select: { interests: true } },
} satisfies Prisma.EventSelect;

// Same flattening the list path uses: blend in-app votes with the source's
// external interest signal into a single top-level count.
export function withInterestCount<T extends { _count: { interests: number }; externalInterest: number }>(
  e: T,
) {
  const { _count, externalInterest, ...rest } = e;
  return { ...rest, interestCount: _count.interests + externalInterest };
}

export interface SearchParams {
  startDate?: string;
  endDate?: string;
  category?: string | string[];
  excludeCategory?: string | string[];
  neighborhood?: string | string[];
  source?: string | string[];
  excludeSource?: string | string[];
  isFree?: string;
  search?: string;
  page?: string;
  hideMusic?: string;
  hideRecurring?: string;
  timeOfDay?: string;
  forYou?: string;
  unmapped?: string;
  sort?: string;
}

export async function getSpotifyArtists(sid: string): Promise<Set<string> | null> {
  try {
    const session = await prisma.spotifySession.findUnique({
      where: { id: sid },
      select: { artists: true },
    });
    if (!session) return null;
    return new Set(session.artists);
  } catch {
    return null;
  }
}

export function toQuery(params: SearchParams) {
  const result = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    for (const item of Array.isArray(value) ? value : [value]) if (item) result.append(key, item);
  }
  return result;
}

// Apply every predicate before pagination. Only fetch IDs and fields needed
// by non-SQL predicates until we know which days or page to hydrate.
export async function browse(p: URLSearchParams, artists?: Set<string> | null) {
  const now = new Date();
  const sfMidnightToday = sfDayStart(sfDayKey(now));

  // Extract search early so it can influence the date window
  const search = p.get("search") ?? "";

  // Default lower bound: today in SF timezone.
  const windowStart =
    p.get("timeOfDay") === "tonight"
      ? sfMidnightToday
      : p.get("startDate")
        ? sfDayStart(p.get("startDate")!)
        : sfMidnightToday;
  const windowEnd = p.get("endDate")
    ? sfDayEnd(p.get("endDate")!)
    : search
      ? undefined
      : sfDayEnd(sfDayKey(addDays(now, 30)));

  const categories = p.getAll("category");
  const excludedCategories = p.getAll("excludeCategory");
  const neighborhoods = p.getAll("neighborhood");
  const sources = p.getAll("source");
  const excludedSources = p.getAll("excludeSource");
  const isFree = p.get("isFree") === "true";
  const hideMusic = p.get("hideMusic") === "true";
  const hideRecurring = p.get("hideRecurring") === "true";
  const timeOfDay = p.get("timeOfDay") ?? "";
  const effectiveCategories =
    hideMusic && categories.length === 0
      ? NON_MUSIC_CATEGORIES
      : hideMusic
        ? categories.filter((c) => !c.startsWith("MUSIC_"))
        : categories;

  // Always exclude events that are completely in the past (SF timezone).
  // - Multi-day events: include if endDate >= today (SF)
  // - Single-day events: include if startDate >= today (SF)
  const notEndedCondition: Prisma.EventWhereInput = {
    OR: [{ endDate: { gte: sfMidnightToday } }, { endDate: null, startDate: { gte: sfMidnightToday } }],
  };

  const searchCondition: Prisma.EventWhereInput | null = search
    ? {
        OR: [
          { title: { contains: search, mode: "insensitive" } },
          { description: { contains: search, mode: "insensitive" } },
          { venueName: { contains: search, mode: "insensitive" } },
        ],
      }
    : null;

  const tonight = timeOfDay === "tonight";
  const evening = sfDateFromLocal(
    ...(sfDayKey(now).split("-").map(Number) as [number, number, number]),
    18,
    0,
  );
  const from = new Date(Math.max(now.getTime(), evening.getTime()));
  const where: Prisma.EventWhereInput = {
    status: "PUBLISHED",
    AND: [
      notEndedCondition,
      ...(p.get("upcoming") === "true"
        ? [{ OR: [{ allDay: true }, { endDate: { gte: now } }, { endDate: null, startDate: { gte: now } }] }]
        : []),
      ...(tonight
        ? [
            {
              allDay: false,
              startDate: { lte: sfDayEnd(sfDayKey(now)) },
              OR: [{ startDate: { gte: from } }, { endDate: { gt: from } }],
            },
          ]
        : []),
      ...(searchCondition ? [searchCondition] : []),
      ...(hideRecurring ? [{ NOT: { tags: { has: "recurring" } } }] : []),
      ...(excludedCategories.length > 0
        ? [{ NOT: { category: { in: excludedCategories as EventCategory[] } } }]
        : []),
      ...(excludedSources.length > 0 ? [{ NOT: { source: { slug: { in: excludedSources } } } }] : []),
    ],
    startDate: {
      ...(windowStart ? { gte: windowStart } : {}),
      lte: windowEnd,
    },
    ...((hideMusic || effectiveCategories.length > 0) && {
      category: { in: effectiveCategories as EventCategory[] },
    }),
    ...(neighborhoods.length > 0 && { neighborhood: { in: neighborhoods } }),
    ...(sources.length > 0 && { source: { slug: { in: sources } } }),
    ...(isFree && { isFree: true }),
    ...(p.get("unmapped") === "true"
      ? { OR: [{ latitude: null }, { longitude: null }] }
      : p.get("view") === "map" && {
          latitude: { not: null },
          longitude: { not: null },
        }),
  };

  const forYou = p.get("forYou") === "true" && artists?.size;
  const candidates = await prisma.event.findMany({
    where,
    orderBy: [{ startDate: "asc" }, { id: "asc" }],
    select: {
      id: true,
      startDate: true,
      allDay: true,
      ...(forYou ? { title: true, performers: true, category: true } : {}),
    },
  });
  const matches = candidates.filter(
    (e) =>
      (!timeOfDay || (!e.allDay && matchesTimeOfDay(e.startDate, timeOfDay))) &&
      (!forYou ||
        matchesArtists(
          { title: e.title!, performers: e.performers!, category: e.category ?? null },
          artists!,
        )),
  );
  return { where, matches };
}
