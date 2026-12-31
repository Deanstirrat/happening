import { blurbMatchesDate } from "@/lib/eventQuality";
export const dynamic = "force-dynamic";

import { Suspense } from "react";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import FilterSidebar from "@/components/layout/FilterSidebar";
import { EventCardGrid } from "@/components/events/EventCard";
import DateGroup from "@/components/events/DateGroup";
import FeaturedCarousel from "@/components/events/FeaturedCarousel";
import TrendingRow from "@/components/events/TrendingRow";
import TimeFilterTabs from "@/components/events/TimeFilterTabs";
import Hero from "@/components/events/Hero";
import EmptyState from "@/components/ui/EmptyState";
import { proxiedImage } from "@/lib/eventImage";
import type { EventSummary } from "@/lib/types";
import { NON_MUSIC_CATEGORIES } from "@/lib/types";
import { addDays } from "date-fns";
import { sfDayKey, sfDayStart, sfDayEnd, matchesTimeOfDay } from "@/lib/sfDate";
import { curationInterest, makeFeedComparator, type PreferenceVector } from "@/lib/ranking";
import { buildSessionPreferences } from "@/lib/preferences";
import { matchesArtists } from "@/lib/artistMatch";
import { getEditorUser } from "@/lib/auth";
import { browse, toQuery, getSpotifyArtists, EVENT_CARD_SELECT, type SearchParams } from "@/lib/browse";
import Link from "next/link";

async function getWeeklyFeaturedEvents(
  params: Pick<SearchParams, "hideMusic" | "hideRecurring" | "timeOfDay" | "startDate" | "endDate">,
): Promise<EventSummary[]> {
  const now = new Date();
  const todayKey = sfDayKey(now);
  const todayStart = sfDayStart(todayKey);
  const weekEnd = addDays(sfDayEnd(todayKey), 6);
  const queryStart = params.startDate ? sfDayStart(params.startDate) : todayStart;
  const queryEnd = params.endDate ? sfDayEnd(params.endDate) : weekEnd;
  const events = await prisma.event.findMany({
    where: {
      status: "PUBLISHED",
      featured: true,
      OR: [{ endDate: { gte: todayStart } }, { endDate: null, startDate: { gte: todayStart } }],
      startDate: { gte: queryStart, lte: queryEnd },
      ...(params.hideMusic === "true" && { category: { in: NON_MUSIC_CATEGORIES as any } }),
      ...(params.hideRecurring === "true" && { NOT: { tags: { has: "recurring" } } }),
    },
    orderBy: [{ startDate: "asc" }],
    // Show the full week of featured events. The weekly curation budget is 24
    // (see auto-feature route), so a low LIMIT here would silently drop picks —
    // and with start-time ties + no tiebreaker, *which* ones got dropped varied
    // between requests, making the featured set look random on each visit.
    take: 50,
    select: {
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
    },
  });
  const filtered = params.timeOfDay
    ? events.filter((e) => matchesTimeOfDay(e.startDate, params.timeOfDay!))
    : events;
  return filtered.map(({ _count, externalInterest, ...e }) => ({
    ...e,
    featuredBlurb: e.featuredBlurb && blurbMatchesDate(e.featuredBlurb, e.startDate) ? e.featuredBlurb : null,
    startDate: e.startDate.toISOString(),
    endDate: e.endDate?.toISOString() ?? null,
    featuredAt: e.featuredAt?.toISOString() ?? null,
    interestCount: _count.interests + externalInterest,
  })) as EventSummary[];
}

async function getSources() {
  return prisma.source.findMany({
    where: { enabled: true },
    select: { slug: true, name: true },
    orderBy: { name: "asc" },
  });
}

const MAX_DAYS = 10;
const INITIAL_PER_OTHER_DAY = 10;

// "Trending this week" row config. Interest already tiebreaks the per-day feed
// (see lib/ranking.ts); this surfaces the very top of that signal separately.
const TRENDING_WINDOW_DAYS = 7;
// A floor so the row reads as genuine social proof, not "2 people clicked".
const MIN_TRENDING_INTEREST = 5;
// Shown count, and the minimum below which the section is hidden entirely so it
// never renders a lonely one- or two-card row.
const TRENDING_TAKE = 5;
const MIN_TRENDING_EVENTS = 3;

async function getEvents(
  params: SearchParams,
  artistSet: Set<string> | null,
  preferences: PreferenceVector | null,
): Promise<{
  grouped: Record<string, EventSummary[]>;
  hasMorePerDay: Record<string, boolean>;
  totalPerDay: Record<string, number>;
  total: number;
  trending: EventSummary[];
  nextDay?: string;
  earlier: EventSummary[];
}> {
  const now = new Date();
  const todayKey = sfDayKey(now);
  const forYou = params.forYou === "true" && !!artistSet?.size;
  const { matches } = await browse(toQuery(params), artistSet);
  const days = [...new Set(matches.map((e) => sfDayKey(e.startDate)))];
  const visible = new Set(days.slice(0, MAX_DAYS));
  const ids = matches
    .filter((e) => params.timeOfDay === "tonight" || visible.has(sfDayKey(e.startDate)))
    .map((e) => e.id);
  const filteredEvents = await prisma.event.findMany({
    where: { status: "PUBLISHED", id: { in: ids } },
    orderBy: [{ startDate: "asc" }, { id: "asc" }],
    select: EVENT_CARD_SELECT,
  });

  const earlier: EventSummary[] = [];
  const allGrouped: Record<string, EventSummary[]> = {};
  for (const { _count, externalInterest, ...event } of filteredEvents) {
    const dk = params.timeOfDay === "tonight" ? todayKey : sfDayKey(event.startDate);
    const past =
      dk === todayKey && !event.allDay && !params.timeOfDay && (event.endDate ?? event.startDate) < now;
    if (!past && !allGrouped[dk]) allGrouped[dk] = [];
    const spotifyArtist = artistSet ? matchesArtists(event, artistSet) : null;
    (past ? earlier : allGrouped[dk]).push({
      ...event,
      startDate: event.startDate.toISOString(),
      endDate: event.endDate?.toISOString() ?? null,
      featuredAt: event.featuredAt?.toISOString() ?? null,
      interestCount: _count.interests + externalInterest,
      // In-app votes only — drives the feed's hype boost (lib/ranking.ts),
      // kept apart from the blended interestCount shown on the card.
      localInterestCount: _count.interests,
      ...(spotifyArtist && { spotifyArtist }),
    } as EventSummary);
  }

  // Default ordering favors higher-signal events (flyer, geocoded venue,
  // non-recurring) within each day, so the visible slice surfaces the best
  // events and recurring filler sinks behind the per-day "show more". On top of
  // that, the session's learned tastes (category/neighborhood affinities + any
  // Spotify artist match) boost matching events without filtering anything out
  // (#99). Power users can opt back into pure chronological order with
  // ?sort=time. forYou is already a curated subset, so it stays in time order.
  if (params.sort !== "time" && !forYou) {
    const comparator = makeFeedComparator(preferences);
    for (const dk of Object.keys(allGrouped)) {
      allGrouped[dk].sort(comparator);
    }
  }

  // "Trending this week": the highest-interest events in the next week, ranked
  // by the curation signal (real votes weighted far above the source's external
  // count — see curationInterest) rather than the raw blended count, so the row
  // isn't monopolized by a handful of high-RA electronic shows. Computed from the
  // already-fetched set so it costs no extra query. Returned as candidates —
  // the page dedupes against the featured carousel and applies the display cap.
  const weekEnd = sfDayEnd(sfDayKey(addDays(now, TRENDING_WINDOW_DAYS - 1)));
  const trendingScore = (e: EventSummary) =>
    curationInterest(e.localInterestCount ?? 0, (e.interestCount ?? 0) - (e.localInterestCount ?? 0));
  const trending = Object.values(allGrouped)
    .flat()
    .filter((e) => trendingScore(e) >= MIN_TRENDING_INTEREST && new Date(e.startDate) <= weekEnd)
    .sort(
      (a, b) =>
        trendingScore(b) - trendingScore(a) ||
        new Date(a.startDate).getTime() - new Date(b.startDate).getTime(),
    );

  const allDays = Object.keys(allGrouped).sort();
  const visibleDays = allDays.slice(0, MAX_DAYS);

  const grouped: Record<string, EventSummary[]> = {};
  const hasMorePerDay: Record<string, boolean> = {};
  const totalPerDay: Record<string, number> = {};
  for (const dk of visibleDays) {
    const all = allGrouped[dk];
    totalPerDay[dk] = all.length;
    const limit = dk === todayKey ? 24 : INITIAL_PER_OTHER_DAY;
    grouped[dk] = all.slice(0, limit);
    hasMorePerDay[dk] = all.length > limit;
  }
  const total = matches.length;
  const nextDay = params.timeOfDay === "tonight" ? undefined : days[MAX_DAYS];
  return { grouped, hasMorePerDay, totalPerDay, total, trending, nextDay, earlier };
}

export default async function Home({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;

  // Load Spotify session if present
  const cookieStore = await cookies();
  const sid = cookieStore.get("spotify_sid")?.value;
  // Anonymous session id, mirrored from localStorage to a cookie client-side so
  // it's readable here (see lib/sessionId.ts). Drives session-level ranking (#99).
  const localSid = cookieStore.get("happeningSessionId")?.value;

  const [artistSet, preferences, elevatedUser] = await Promise.all([
    sid ? getSpotifyArtists(sid) : Promise.resolve(null),
    buildSessionPreferences(localSid),
    // Spotify matching is unreliable for most accounts right now, so the whole
    // integration is hidden behind elevated privileges (admins/editors) until
    // it's stable. Regular visitors never see the connect/“for you” surface.
    getEditorUser(),
  ]);
  // Gate every Spotify surface — and the forYou behavior it drives — on the
  // elevated-privilege flag, so a leftover spotify_sid cookie can't re-expose it.
  const spotifyEnabled = elevatedUser !== null;
  const spotifyConnected = spotifyEnabled && artistSet !== null;
  const spotifyArtistCount = artistSet?.size ?? 0;

  const [
    sources,
    { grouped, hasMorePerDay, totalPerDay, total, trending, nextDay, earlier },
    weeklyFeatured,
    tonight,
  ] = await Promise.all([
    getSources(),
    getEvents(params, spotifyEnabled ? artistSet : null, preferences),
    getWeeklyFeaturedEvents(params),
    browse(new URLSearchParams({ timeOfDay: "tonight" })),
  ]);

  const days = Object.keys(grouped).sort();
  const hasEvents = days.length > 0 || earlier.length > 0;
  const forYouActive = params.forYou === "true" && spotifyConnected;

  const hasActiveFilters = !!(
    params.startDate ||
    params.endDate ||
    params.category ||
    params.neighborhood ||
    params.source ||
    params.isFree ||
    params.search ||
    params.hideMusic ||
    params.hideRecurring ||
    params.timeOfDay ||
    params.forYou ||
    params.sort ||
    params.unmapped ||
    params.excludeSource ||
    params.excludeCategory
  );

  // Full-bleed hero on the default browse view; compact heading once the
  // visitor is actively filtering/searching (they came to scan, not to land).
  const showHero = !hasActiveFilters;

  const heroImages = weeklyFeatured
    .map((e) => proxiedImage(e.imageUrl))
    .filter((src): src is string => !!src)
    .slice(0, 5);

  // Trending row: top community-interest events this week, excluding anything
  // already shown in the featured carousel so the two rows don't duplicate. Only
  // on the default browse view, and only when enough events clear the interest
  // floor to make a credible row.
  const featuredIds = new Set(weeklyFeatured.map((e) => e.id));
  const trendingEvents = trending.filter((e) => !featuredIds.has(e.id)).slice(0, TRENDING_TAKE);
  const showTrending = !hasActiveFilters && !forYouActive && trendingEvents.length >= MIN_TRENDING_EVENTS;

  return (
    <>
      <div className="max-w-screen-xl mx-auto px-4 sm:px-6 pt-4">
        <Suspense>
          <TimeFilterTabs />
        </Suspense>
      </div>
      {showHero && (
        <Hero
          title={forYouActive ? "for you" : "san francisco"}
          subtitle={
            forYouActive
              ? total > 0
                ? `${total} event${total !== 1 ? "s" : ""} matching your Spotify artists`
                : "no matching events — try a wider date range or connect more artists"
              : undefined
          }
          total={total}
          tonightCount={tonight.matches.length}
          images={heroImages}
        />
      )}

      <div
        className={`max-w-screen-xl mx-auto px-4 sm:px-6 ${showHero ? "pb-6 sm:pb-8" : "py-6 sm:py-8"} flex flex-col lg:flex-row gap-6 lg:gap-8`}
      >
        {/* Filter sidebar */}
        <div className="w-full lg:w-52 lg:shrink-0">
          <Suspense>
            <FilterSidebar
              key={toQuery(params).toString()}
              sources={sources}
              spotifyEnabled={spotifyEnabled}
              spotifyConnected={spotifyConnected}
              spotifyArtistCount={spotifyArtistCount}
            />
          </Suspense>
        </div>

        {/* Main content */}
        <div className="flex-1 min-w-0">
          {!showHero && (
            <div className="mb-8">
              <h1 className="font-headline font-black text-4xl sm:text-5xl lg:text-6xl text-on-surface lowercase leading-none">
                san francisco<span className="text-primary">.</span>
              </h1>
              <p className="font-body text-on-surface-variant text-sm mt-2">
                {total > 0
                  ? `${total} event${total !== 1 ? "s" : ""} found`
                  : "No events found — try adjusting your filters"}
              </p>
            </div>
          )}

          {!hasActiveFilters && weeklyFeatured.length > 0 && !forYouActive && (
            <div className="mb-6">
              <h2 className="font-headline font-bold text-xl text-on-surface lowercase mb-3">
                featured events
              </h2>
              <FeaturedCarousel events={weeklyFeatured} />
            </div>
          )}

          {showTrending && <TrendingRow events={trendingEvents} />}

          {params.unmapped && (
            <Link href="/" className="underline">
              Showing listings without pins · Reset
            </Link>
          )}
          {hasEvents ? (
            days.map((dayKey) => (
              <DateGroup
                key={dayKey + toQuery(params).toString()}
                dayKey={dayKey}
                date={new Date(dayKey + "T12:00:00Z")}
                events={grouped[dayKey]}
                initialHasMore={hasMorePerDay[dayKey] ?? false}
                totalCount={totalPerDay[dayKey]}
              />
            ))
          ) : (
            <EmptyState />
          )}
          {earlier.length > 0 && (
            <details className="mb-8">
              <summary className="cursor-pointer py-4">Earlier starts today ({earlier.length})</summary>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                {earlier.map((e) => (
                  <EventCardGrid key={e.id} event={e} />
                ))}
              </div>
            </details>
          )}
          {nextDay && (
            <Link
              className="btn-secondary block text-center p-4"
              href={{ pathname: "/", query: { ...params, startDate: nextDay } }}
            >
              More dates from {nextDay} →
            </Link>
          )}
        </div>
      </div>
    </>
  );
}
