import {
  readListing,
  applySourceRules,
  hiddenLocation,
  sourceHold,
  isSingleListing,
  dateOnly,
} from "../sourceChecks";
import { cleanAddress } from "../verifiedLocations";
import { prisma } from "@/lib/prisma";
import { geocodeEvent } from "@/lib/geocode";
import { resolveVenueId } from "@/lib/venueLink";
import { categorizeEvent } from "@/lib/categorize";
import { BaseScraper, type ScrapedEvent } from "./base";
import { tokenize, isFuzzyMatch, areLikelyDifferentEvents, isVenueFuzzyMatch, MIN_TOKENS } from "@/lib/fuzzy";
import { tagRecurringEvents } from "@/lib/recurring";
import { sfHourOf, sfDayKey, sfDayStart, sfDayEnd } from "@/lib/sfDate";
import { isTooFarFromSf } from "@/lib/geo";
import { parseMeta, pickStoredDescription } from "@/lib/enrichDescription";
import { isPlaceholderVenue, isServiceAreaTBA } from "@/lib/venues";
import { isSpecificSourceUrl, isGenericVenue, isTimeUnknown } from "@/lib/merge/signals";
import { SCRAPE_RUN_HISTORY } from "./health";
import {
  isVirtualEvent,
  isBabyOrSeniorLibraryEvent,
  isCanceledEvent,
  isOutOfAreaVenue,
  isSpamEvent,
} from "@/lib/ingestFilters";
import { implausibleDateReason } from "@/lib/eventDateGuard";

// Name-only music sources that scrape the whole Bay Area. Their out-of-area
// venues carry no street address (just "Venue, City"), so they never geocode and
// the coordinate distance filter can't drop them — apply the venue-city deny-list
// (isOutOfAreaVenue) at ingest instead. Scoped to these sources because their
// venue strings reliably carry the city as a token; broader sources provide real
// addresses that the distance filter already handles (issue #157).
const OUT_OF_AREA_VENUE_FILTER_SOURCES = new Set(["foopee", "bandsintown", "19hz", "folkyeah"]);

// Dedup signals (isSpecificSourceUrl / isGenericVenue / isTimeUnknown) live in
// lib/merge/signals.ts so the nightly merge pre-pass uses the exact same rules.

// Import all scrapers
import { FoopeeScraper } from "./foopee";
import { NineteenHzScraper } from "./19hz";
import { FuncheapScraper } from "./funcheap";
import { ResidentAdvisorScraper } from "./residentadvisor";
import { LumaScraper } from "./luma";
import { PartifulScraper } from "./partiful";
import { SfliveScraper } from "./sflive";
import { PoshScraper } from "./posh";
import { EventbriteScraper } from "./eventbrite";
import { BandsintownScraper } from "./bandsintown";
import { KqedScraper } from "./kqed";
import { DothebayScraper } from "./dothebay";
import { RedditSFEventsScraper } from "./reddit";
import { BadslavaTriviaScraper } from "./badslava";
import { SfplScraper } from "./sfpl";
import { SfrecparkScraper } from "./sfrecpark";
import { InstagramScraper } from "./instagram";
import { DecenteredScraper } from "./decentered";
import { MedicineForNightmaresScraper } from "./medicinefornightmares";
import { OmnivoreBooksScraper } from "./omnivorebooks";
import { NoeValleyTownSquareScraper } from "./noevalleytownsquare";
import { CityLightsScraper } from "./citylights";
import { SFJazzScraper } from "./sfjazz";
import { SfSpcaScraper } from "./sfspca";
import { FortMasonScraper } from "./fortmason";
import { AssemblePuzzleryScraper } from "./assemblepuzzlery";
import { UcTheatreScraper } from "./uctheatre";
import { GreatStarTheaterScraper } from "./greatstartheater";
import { UsfcaScraper } from "./usfca";
import { TixrScraper } from "./tixr";
import { CityBoxOfficeScraper } from "./cityboxoffice";
import { CivicKitchenScraper } from "./civickitchen";
import { ChurchOfClownScraper } from "./churchofclown";
import { ExploratoriumScraper } from "./exploratorium";
import { BrokeAssStuartScraper } from "./brokeassstuart";
import { StorkClubScraper } from "./storkclub";
import { SpotlightComedyScraper } from "./spotlightcomedy";
import { BestMedicineComedyScraper } from "./bestmedicinecomedy";
// BorderlandsBooksScraper omitted — disabled, event program on hold
import { GreenAppleBooksScraper } from "./greenapplebooks";
import { DiceScraper } from "./dice";
import { SfDesignWeekScraper } from "./sfdesignweek";
import { FolkYeahScraper } from "./folkyeah";
import { RoxieScraper } from "./roxie";
import { AlamoSfScraper } from "./alamosf";
import { PresidioTheatreScraper } from "./presidio";
import { FerryBuildingScraper } from "./ferrybuilding";
import { ParksConservancyScraper } from "./parksconservancy";
import { MinnesotaStreetScraper } from "./minnesotastreet";
import { JamBaseScraper } from "./jambase";
import { DnaLoungeScraper } from "./dnalounge";
import { ComedyCalendarScraper } from "./comedycalendar";
import { OpenMicXScraper } from "./openmicx";
import { SfStationScraper } from "./sfstation";
import { KillingMyLobsterScraper } from "./killingmylobster";
import { EndgamesScraper } from "./endgames";
import { WnpScraper } from "./wnp";
import { SternGroveScraper } from "./sterngrove";
import { GoldenGateJamsScraper } from "./goldengatejams";
import { BalboaScraper, VogueScraper, FourStarScraper } from "./cinemasf";
export const SCRAPERS: Record<string, BaseScraper> = {
  // ── High-quality aggregators first — populate events with rich data so
  //    low-quality sources (foopee, 19hz) only fill gaps ──────────────────
  dice: new DiceScraper(),
  "19hz": new NineteenHzScraper(),
  funcheap: new FuncheapScraper(),
  residentadvisor: new ResidentAdvisorScraper(),
  luma: new LumaScraper(),
  partiful: new PartifulScraper(),
  sflive: new SfliveScraper(),
  posh: new PoshScraper(),
  eventbrite: new EventbriteScraper(),
  bandsintown: new BandsintownScraper(),
  jambase: new JamBaseScraper(),
  kqed: new KqedScraper(),
  dothebay: new DothebayScraper(),
  // reddit-sfevents: disabled — Reddit now requires OAuth for JSON API (403 without auth)
  badslava: new BadslavaTriviaScraper(),
  sfpl: new SfplScraper(),
  // sfrecpark: disabled — low-quality events
  instagram: new InstagramScraper(),
  decentered: new DecenteredScraper(),
  "medicine-for-nightmares": new MedicineForNightmaresScraper(),
  omnivorebooks: new OmnivoreBooksScraper(),
  "noe-valley-town-square": new NoeValleyTownSquareScraper(),
  citylights: new CityLightsScraper(),
  sfjazz: new SFJazzScraper(),
  sfdesignweek: new SfDesignWeekScraper(),
  foopee: new FoopeeScraper(),
  // meetup: paid API only — skipped for now
  sfspca: new SfSpcaScraper(),
  fortmason: new FortMasonScraper(),
  assemblepuzzlery: new AssemblePuzzleryScraper(),
  uctheatre: new UcTheatreScraper(),
  greatstartheater: new GreatStarTheaterScraper(),
  usfca: new UsfcaScraper(),
  // tixr: disabled — DataDome bot protection blocks automated access, causing timeouts
  cityboxoffice: new CityBoxOfficeScraper(),
  civickitchen: new CivicKitchenScraper(),
  churchofclown: new ChurchOfClownScraper(),
  exploratorium: new ExploratoriumScraper(),
  brokeassstuart: new BrokeAssStuartScraper(),
  storkclub: new StorkClubScraper(),
  dnalounge: new DnaLoungeScraper(),
  // borderlandsbooks: disabled — event program is currently on hold per their website
  greenapplebooks: new GreenAppleBooksScraper(),
  spotlightcomedy: new SpotlightComedyScraper(),
  bestmedicinecomedy: new BestMedicineComedyScraper(),
  comedycalendar: new ComedyCalendarScraper(),
  openmicx: new OpenMicXScraper(),
  sfstation: new SfStationScraper(),
  killingmylobster: new KillingMyLobsterScraper(),
  folkyeah: new FolkYeahScraper(),
  endgames: new EndgamesScraper(),
  // ── Thin-category venue sources (film, food & drink, galleries, outdoor) ──
  roxie: new RoxieScraper(),
  alamosf: new AlamoSfScraper(),
  presidio: new PresidioTheatreScraper(),
  balboa: new BalboaScraper(),
  vogue: new VogueScraper(),
  fourstar: new FourStarScraper(),
  ferrybuilding: new FerryBuildingScraper(),
  parksconservancy: new ParksConservancyScraper(),
  minnesotastreet: new MinnesotaStreetScraper(),
  sterngrove: new SternGroveScraper(),
  goldengatejams: new GoldenGateJamsScraper(),
  wnp: new WnpScraper(),
};

const IMAGE_BACKFILL_CONCURRENCY = 5;

async function fetchMetaFromSourceUrl(
  url: string,
  listing?: ScrapedEvent,
): Promise<{ imageUrl?: string; description?: string }> {
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml",
      },
      signal: AbortSignal.timeout(10000),
    });
    const html = await res.text();
    if (listing && res.ok) readListing(listing, html);

    // Best storable description from page metadata (JSON-LD Event copy → og: →
    // meta description). No AI here — the page-body + Haiku fallback runs later,
    // scoped to upcoming candidates (scripts/enrich-descriptions.ts).
    const description = pickStoredDescription(parseMeta(html));

    // OG image meta tag (try both attribute orderings)
    const match =
      html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ??
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
    let ogImage = match?.[1];

    if (!ogImage) {
      // Funcheap detail pages often lack og:image; the featured image is in a
      // <noscript> tag (SPAI pattern). Strip the SPAI proxy and WordPress resize
      // suffix to get the full-res original.
      if (url.includes("funcheap.com")) {
        const noscriptMatches = [...html.matchAll(/<noscript[^>]*>([\s\S]*?)<\/noscript>/gi)];
        for (const m of noscriptMatches) {
          const imgMatch = m[1].match(/src=["']([^"']+)["']/i);
          if (!imgMatch?.[1]) continue;
          const src = imgMatch[1];
          if (!src.includes("wp-content/uploads")) continue;
          let imgUrl = src;
          const spaiMatch = imgUrl.match(/cdn\.shortpixel\.ai\/spai\/[^/]+\/(.+)/);
          if (spaiMatch) imgUrl = `https://${spaiMatch[1]}`;
          imgUrl = imgUrl.replace(/-\d+x\d+(\.[a-z]+)$/i, "$1");
          return { imageUrl: imgUrl, description };
        }
      }
      return { description };
    }

    // Unescape HTML entities
    ogImage = ogImage.replace(/&amp;/g, "&");

    // If it's a Next.js image proxy (/_next/image?url=...) extract the real URL
    const nextImageMatch = ogImage.match(/[?&]url=([^&]+)/);
    if (nextImageMatch) {
      let inner = decodeURIComponent(nextImageMatch[1]);
      // img.evbuc.com uses path-based proxying: https://img.evbuc.com/<encoded-cdn-url>
      if (inner.includes("img.evbuc.com/")) {
        const pathPart = inner.replace(/^https?:\/\/img\.evbuc\.com\//, "");
        return { imageUrl: decodeURIComponent(pathPart).split("?")[0], description };
      }
      return { imageUrl: inner.split("?")[0], description };
    }

    return { imageUrl: ogImage, description };
  } catch {
    return {};
  }
}

// Persist a scrape outcome, then prune older rows so each source keeps at most
// SCRAPE_RUN_HISTORY runs. Best-effort: logging must never break a scrape, so a
// failure here is swallowed after being surfaced to the server console.
async function recordScrapeRun(
  sourceId: string,
  run: { ok: boolean; scraped?: number; inserted?: number; error?: string },
) {
  try {
    await prisma.scrapeRun.create({
      data: {
        sourceId,
        ok: run.ok,
        scraped: run.scraped ?? 0,
        inserted: run.inserted ?? 0,
        error: run.error ?? null,
      },
    });
    const stale = await prisma.scrapeRun.findMany({
      where: { sourceId },
      orderBy: { createdAt: "desc" },
      skip: SCRAPE_RUN_HISTORY,
      select: { id: true },
    });
    if (stale.length > 0) {
      await prisma.scrapeRun.deleteMany({
        where: { id: { in: stale.map((r) => r.id) } },
      });
    }
  } catch (err) {
    console.error(`[${sourceId}] Failed to record scrape run`, err);
  }
}

export async function runScraper(slug: string): Promise<{ scraped: number; inserted: number }> {
  const scraper = SCRAPERS[slug];
  if (!scraper) throw new Error(`Unknown scraper: ${slug}`);

  // Get source record
  const source = await prisma.source.findUnique({ where: { slug } });
  if (!source) throw new Error(`Source not found in DB: ${slug}`);
  if (!source.enabled) {
    console.log(`[${slug}] Skipping disabled source`);
    return { scraped: 0, inserted: 0 };
  }

  // Record the outcome (success or failure) as a ScrapeRun so the admin panel
  // can surface *why* a source went dark instead of needing shell access (#101).
  try {
    const result = await scrapeSource(slug, source.id, scraper);
    await recordScrapeRun(source.id, { ok: true, ...result });
    return result;
  } catch (err) {
    await recordScrapeRun(source.id, {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
    throw err;
  }
}

async function scrapeSource(
  slug: string,
  sourceId: string,
  scraper: BaseScraper,
): Promise<{ scraped: number; inserted: number }> {
  console.log(`[${slug}] Scraping...`);
  const events = await scraper.scrape();
  console.log(`[${slug}] Got ${events.length} events`);

  // Backfill images and descriptions for events the scraper didn't provide them for
  const needsMeta = events.filter(
    (e) =>
      !e.imageUrl ||
      !e.description ||
      (slug === "luma" && !e.venueAddress) ||
      (slug === "eventbrite" && !sfHourOf(e.startDate)),
  );
  if (needsMeta.length > 0) {
    console.log(`[${slug}] Backfilling meta for ${needsMeta.length} events...`);
    for (let i = 0; i < needsMeta.length; i += IMAGE_BACKFILL_CONCURRENCY) {
      const batch = needsMeta.slice(i, i + IMAGE_BACKFILL_CONCURRENCY);
      await Promise.all(
        batch.map(async (event) => {
          const { imageUrl, description } = await fetchMetaFromSourceUrl(
            event.sourceUrl,
            ["funcheap", "eventbrite", "luma", "partiful"].includes(slug) ? event : undefined,
          );
          if (imageUrl && !event.imageUrl) event.imageUrl = imageUrl;
          if (description && !event.description) event.description = description;
        }),
      );
    }
  }

  type DayEvent = {
    id: string;
    title: string;
    sourceUrl: string;
    imageUrl: string | null;
    venueName: string | null;
    description: string | null;
    startDate: Date;
    endDate: Date | null;
    allDay: boolean;
  };

  // Pre-build per-SF-day cache to avoid O(n²) DB queries in the dedup loop.
  const dayEventsCache = new Map<string, DayEvent[]>();
  for (const event of events) {
    applySourceRules(slug, event);
    event.venueAddress = cleanAddress(event.venueAddress);
    if (event.endDate && !(event.endDate > event.startDate)) {
      if (+event.endDate !== +event.startDate) event.tags = [...(event.tags ?? []), "check-end"];
      event.endDate = undefined;
    }
    if (
      slug === "sflive" &&
      (!event.endDate ||
        (sfHourOf(event.endDate) === 23 && event.endDate.getUTCMinutes() === 59) ||
        sfHourOf(event.endDate) === 0) &&
      sfHourOf(event.startDate) === 0 &&
      !event.startDate.getUTCMinutes() &&
      !/midnight|after.?hours/i.test(event.title)
    ) {
      event.startDate = dateOnly(event.startDate);
      if (event.endDate && event.endDate <= event.startDate) event.endDate = undefined;
      event.allDay = true;
    }
    const incomingTokens = tokenize(event.title);
    const needsDayCheck = incomingTokens.size >= MIN_TOKENS || Boolean(event.venueName);
    if (!needsDayCheck) continue;
    const key = sfDayKey(event.startDate);
    if (dayEventsCache.has(key)) continue;
    const dayStart = sfDayStart(key);
    const dayEnd = new Date(+sfDayEnd(sfDayKey(dayStart)) + 1);
    const rows = await prisma.event.findMany({
      where: { startDate: { gte: dayStart, lt: dayEnd } },
      select: {
        id: true,
        title: true,
        sourceUrl: true,
        imageUrl: true,
        venueName: true,
        description: true,
        startDate: true,
        endDate: true,
        allDay: true,
      },
    });
    dayEventsCache.set(key, rows);
  }

  // Load blocklist once for this run
  const blocklist = await prisma.eventBlocklist.findMany({
    select: { dedupeHash: true, sourceUrl: true, title: true },
  });
  const blockedHashes = new Set(blocklist.map((b) => b.dedupeHash).filter(Boolean) as string[]);
  const blockedUrls = new Set(blocklist.map((b) => b.sourceUrl).filter(Boolean) as string[]);
  const blockedTitles = new Set(blocklist.map((b) => b.title.toLowerCase().trim()));

  let inserted = 0;

  for (const event of events) {
    if (/insert band name|weekday template/i.test(event.title)) continue;
    const dedupeHash = scraper.computeDedupeHash(event);
    if (sourceHold(slug, event)) event.tags = [...new Set([...(event.tags ?? []), "source-conflict"])];

    // Skip blocklisted events (by hash, URL, or title)
    if (
      blockedHashes.has(dedupeHash) ||
      blockedUrls.has(event.sourceUrl) ||
      blockedTitles.has(event.title.toLowerCase().trim())
    ) {
      console.log(`[${slug}] Blocked: "${event.title}"`);
      continue;
    }

    // Skip spam (e.g. posh.vip SEO bait with a phone number in the title)
    if (isSpamEvent(event)) {
      console.log(`[${slug}] Spam (skipped): "${event.title}"`);
      continue;
    }

    // Skip virtual/online-only events
    if (isVirtualEvent(event)) {
      console.log(`[${slug}] Virtual (skipped): "${event.title}"`);
      continue;
    }

    // Skip library programming aimed at babies/toddlers or seniors
    if (isBabyOrSeniorLibraryEvent(event)) {
      console.log(`[${slug}] Library baby/senior (skipped): "${event.title}"`);
      continue;
    }

    // Skip events the source has marked cancelled/postponed
    if (isCanceledEvent(event)) {
      console.log(`[${slug}] Canceled (skipped): "${event.title}"`);
      continue;
    }

    // Skip clearly out-of-area venues from the name-only music sources, which
    // arrive without a street address and so escape the coordinate distance filter.
    // We check both the venue name and any locality string the source carries —
    // folkyeah, a statewide touring promoter, puts the city in venueAddress.
    if (
      OUT_OF_AREA_VENUE_FILTER_SOURCES.has(slug) &&
      (isOutOfAreaVenue(event.venueName) || isOutOfAreaVenue(event.venueAddress))
    ) {
      console.log(
        `[${slug}] Out-of-area venue (skipped): "${event.title}" @ ${event.venueName ?? event.venueAddress}`,
      );
      continue;
    }

    // Skip if already exists, but enrich with better data if available
    const LOW_QUALITY_DOMAINS = ["foopee.com", "19hz.info"];

    // The existing-row fields enrichExisting reads. A full Event row, a DayEvent
    // cache entry, and the urlMatch select all satisfy this shape.
    type ExistingRow = {
      id: string;
      sourceUrl: string;
      imageUrl: string | null;
      description: string | null;
      title: string;
      venueName: string | null;
      startDate: Date;
      endDate: Date | null;
      allDay: boolean;
    };

    async function enrichExisting(existing: ExistingRow) {
      if (event.tags?.includes("source-conflict")) return;
      const enrichments: Record<string, unknown> = {};
      if (!existing.imageUrl && event.imageUrl) {
        enrichments.imageUrl = event.imageUrl;
      }
      if (!existing.description && event.description) {
        enrichments.description = event.description;
      }
      // Backfill a closing date when the source now provides one and the stored
      // row lacks it. Multi-day events (e.g. gallery exhibitions) stay visible
      // while endDate is in the future; a row first seen before the source
      // exposed a range would otherwise age out on its opening day. endDate isn't
      // part of the dedupe hash, so this never risks a key collision.
      if (!existing.endDate && event.endDate && event.endDate > existing.startDate) {
        enrichments.endDate = event.endDate;
      }
      // Refresh the external popularity signal (e.g. RA "interested" count).
      // Only sources that provide it set event.externalInterest, so this never
      // clobbers an existing signal with 0 from a source that doesn't track it.
      if (event.externalInterest != null && event.externalInterest > 0) {
        enrichments.externalInterest = event.externalInterest;
      }
      const existingIsLowQuality = LOW_QUALITY_DOMAINS.some((d) => existing.sourceUrl.includes(d));
      const incomingIsHighQuality = !LOW_QUALITY_DOMAINS.some((d) => event.sourceUrl.includes(d));
      if (existingIsLowQuality && incomingIsHighQuality) {
        enrichments.sourceUrl = event.sourceUrl;
        enrichments.sourceId = sourceId;
      }

      // Promote a date-only placeholder to a real start time. Date-only sources
      // (e.g. JamBase) store events at the noon-SF placeholder with allDay=true;
      // when a later source matches the same event with an actual showtime,
      // upgrade startDate and clear allDay so the real time wins. Only ever in
      // this direction — a placeholder incoming never overwrites a real time.
      //
      // The dedupe hash keys on SF *day*, not time (see computeDedupeHash), and
      // every matcher that reaches here constrains the existing row to the
      // incoming event's SF day, so the promotion stays within the same day and
      // leaves the hash unchanged — there's no recompute and no unique-constraint
      // collision to guard against.
      const promoteTime =
        isTimeUnknown(existing.startDate, existing.allDay) &&
        !isTimeUnknown(event.startDate, event.allDay ?? false);
      if (promoteTime) {
        enrichments.startDate = event.startDate;
        enrichments.allDay = false;
        if (existing.endDate && existing.endDate <= event.startDate) enrichments.endDate = null;
      }

      if (Object.keys(enrichments).length === 0) return;
      const changed = await prisma.event.updateMany({
        where: { id: existing.id, reviewed: false, mergedIntoId: null },
        data: enrichments,
      });
      if (!changed.count) return;

      if (promoteTime) {
        // Keep the in-run day cache consistent so later events in this batch
        // compare against the promoted time, not the stale placeholder.
        const cached = dayEventsCache.get(sfDayKey(existing.startDate))?.find((e) => e.id === existing.id);
        if (cached) {
          cached.startDate = event.startDate;
          cached.allDay = false;
        }
      }
    }

    if (isSingleListing(slug, event.sourceUrl) && hiddenLocation(event.venueName)) {
      await prisma.event.updateMany({
        where: { sourceId, sourceUrl: event.sourceUrl, status: "PUBLISHED", mergedIntoId: null },
        data: {
          venueName: event.venueName,
          venueAddress: null,
          venueId: null,
          latitude: null,
          longitude: null,
          neighborhood: null,
          geocoded: false,
        },
      });
    }
    const exactMatch = await prisma.event.findUnique({ where: { dedupeHash } });
    if (exactMatch) {
      await enrichExisting(exactMatch);
      continue;
    }

    if (isSingleListing(slug, event.sourceUrl)) {
      const prior = await prisma.event.findFirst({
        where: { sourceId, sourceUrl: event.sourceUrl },
        orderBy: { updatedAt: "desc" },
        select: { id: true, startDate: true, reviewed: true, mergedIntoId: true, status: true },
      });
      if (prior?.mergedIntoId || prior?.reviewed) continue;
      if (prior && prior.status === "PUBLISHED" && sfDayKey(prior.startDate) !== sfDayKey(event.startDate)) {
        // Keep the ID and saves for rescheduled events. Guard concurrent edits
        // and leave collisions for review if another show occupies this slot.
        const collision = await prisma.event.findFirst({ where: { id: { not: prior.id }, dedupeHash } });
        if (!collision && !implausibleDateReason(event.startDate) && !sourceHold(slug, event)) {
          await prisma.event.updateMany({
            where: {
              id: prior.id,
              reviewed: false,
              mergedIntoId: null,
              startDate: prior.startDate,
              status: "PUBLISHED",
            },
            data: {
              startDate: event.startDate,
              endDate: event.endDate ?? null,
              allDay: event.allDay ?? false,
              dedupeHash,
            },
          });
        }
        continue;
      }
    }

    // Source URL dedup: two events on the same SF day sharing a specific (non-list-page) URL
    // are the same event, even if their titles differ (e.g. one source has the wrong year).
    // Same-day constraint prevents merging different occurrences of recurring events.
    if (isSpecificSourceUrl(event.sourceUrl)) {
      const sfDay = sfDayKey(event.startDate);
      const sfDayStartDate = sfDayStart(sfDay);
      const sfDayEndDate = new Date(+sfDayEnd(sfDay) + 1);
      const urlMatch = await prisma.event.findFirst({
        where: {
          sourceUrl: event.sourceUrl,
          startDate: { gte: sfDayStartDate, lt: sfDayEndDate },
        },
        select: {
          id: true,
          sourceUrl: true,
          imageUrl: true,
          description: true,
          title: true,
          venueName: true,
          startDate: true,
          endDate: true,
          allDay: true,
        },
      });
      if (urlMatch) {
        console.log(`[${slug}] Source URL duplicate: "${event.title}" (${event.sourceUrl})`);
        await enrichExisting(urlMatch);
        continue;
      }
    }

    // Day-scoped duplicate checks: fuzzy title match + venue-as-title match.
    // Fetch dayEvents whenever either check might apply.
    const incomingTokens = tokenize(event.title);
    const needsDayCheck = incomingTokens.size >= MIN_TOKENS || Boolean(event.venueName);

    if (needsDayCheck) {
      // Use SF-local day boundaries so evening events (stored as next UTC day) are
      // compared against the correct SF calendar day's events.

      const dayEvents = dayEventsCache.get(sfDayKey(event.startDate)) ?? [];

      // Fuzzy title match
      if (incomingTokens.size >= MIN_TOKENS) {
        const fuzzyMatch = dayEvents.find((e) => {
          const existingTokens = tokenize(e.title);
          return (
            existingTokens.size >= MIN_TOKENS &&
            isFuzzyMatch(incomingTokens, existingTokens) &&
            !areLikelyDifferentEvents(incomingTokens, existingTokens)
          );
        });

        if (fuzzyMatch) {
          console.log(`[${slug}] Fuzzy duplicate: "${event.title}" ≈ "${fuzzyMatch.title}"`);
          await enrichExisting(fuzzyMatch);
          continue;
        }
      }

      // Same-time + fuzzy-venue + title containment: catches cases where different sources
      // describe the same event with different title prefixes/suffixes (e.g. a promoter name
      // prepended: "Curiosity Guild: Fool's Errand" vs "Fool's Errand") at the same venue.
      // Uses start time + venue as primary signals; title containment as a light guard.
      // This fires even when incomingTokens.size < MIN_TOKENS (short titles like "Fool's Errand").
      if (event.venueName && !isGenericVenue(event.venueName)) {
        const incomingTime = event.startDate.getTime();
        const TIME_WINDOW_MS = 15 * 60 * 1000; // ±15 minutes
        // When a source has no real start time it gets a placeholder (noon SF),
        // which is 9+ hours off any real time and would block this match. If
        // either side's time is unknown, drop the time window and lean on the
        // venue + title containment guards alone.
        const incomingTimeUnknown = isTimeUnknown(event.startDate, event.allDay ?? false);
        const sameTimeVenueMatch = dayEvents.find((e) => {
          if (!e.venueName || isGenericVenue(e.venueName)) return false;
          const timeUnknown = incomingTimeUnknown || isTimeUnknown(e.startDate, e.allDay);
          if (!timeUnknown && Math.abs(e.startDate.getTime() - incomingTime) > TIME_WINDOW_MS) return false;
          if (!isVenueFuzzyMatch(event.venueName!, e.venueName)) return false;
          const existingTokens = tokenize(e.title);
          const minSize = Math.min(incomingTokens.size, existingTokens.size);
          if (minSize === 0) return false;
          let shared = 0;
          for (const t of incomingTokens) {
            if (existingTokens.has(t)) shared++;
          }
          return shared / minSize >= 0.5 && !areLikelyDifferentEvents(incomingTokens, existingTokens);
        });
        if (sameTimeVenueMatch) {
          console.log(
            `[${slug}] Same-time+venue duplicate: "${event.title}" ≈ "${sameTimeVenueMatch.title}" at ${event.venueName}`,
          );
          await enrichExisting(sameTimeVenueMatch);
          continue;
        }
      }

      // Venue + partial-title match: same venue on the same SF day with ≥2 shared tokens.
      // Catches cases where titles diverge (e.g. one source adds an opening act) but the
      // event is clearly the same based on venue + key artist/name tokens.
      if (event.venueName && !isGenericVenue(event.venueName) && incomingTokens.size >= 2) {
        const normalizeVenue = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
        const incomingVenueNorm = normalizeVenue(event.venueName);
        const incomingTitleNorm = normalizeVenue(event.title);
        // Only when incoming has a real title (not a venue-as-title placeholder)
        if (incomingTitleNorm !== incomingVenueNorm) {
          const venuePartialMatch = dayEvents.find((e) => {
            if (!e.venueName) return false;
            if (normalizeVenue(e.venueName) !== incomingVenueNorm) return false;
            const existingTokens = tokenize(e.title);
            let shared = 0;
            for (const t of incomingTokens) {
              if (existingTokens.has(t)) shared++;
            }
            return shared >= 2 && !areLikelyDifferentEvents(incomingTokens, existingTokens);
          });
          if (venuePartialMatch) {
            console.log(
              `[${slug}] Venue+title duplicate: "${event.title}" ≈ "${venuePartialMatch.title}" at ${event.venueName}`,
            );
            await enrichExisting(venuePartialMatch);
            continue;
          }
        }
      }

      // Venue-as-title dedup: catches cases where a scraper uses the venue name as
      // the event title (e.g. Bandsintown listing "Phonobar" at Phonobar venue).
      if (event.venueName) {
        const normalizeStr = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
        const incomingTitleNorm = normalizeStr(event.title);
        const incomingVenueNorm = normalizeStr(event.venueName);

        if (incomingTitleNorm === incomingVenueNorm) {
          // Case 1: incoming is a venue-as-title placeholder — find the real event at the same venue
          const venueMatch = dayEvents.find(
            (e) => e.venueName && normalizeStr(e.venueName) === incomingVenueNorm,
          );
          if (venueMatch) {
            console.log(
              `[${slug}] Venue-as-title duplicate: "${event.title}" skipped, existing: "${venueMatch.title}"`,
            );
            await enrichExisting(venueMatch);
            continue;
          }
        } else {
          // Case 2: incoming has a real title — check if a venue-as-title placeholder already exists at the same venue
          const placeholderMatch = dayEvents.find((e) => {
            if (!e.venueName) return false;
            const existingTitleNorm = normalizeStr(e.title);
            const existingVenueNorm = normalizeStr(e.venueName);
            return existingTitleNorm === existingVenueNorm && existingVenueNorm === incomingVenueNorm;
          });
          if (placeholderMatch) {
            console.log(
              `[${slug}] Replacing venue-as-title placeholder "${placeholderMatch.title}" → "${event.title}"`,
            );
            await prisma.event.updateMany({
              where: { id: placeholderMatch.id, reviewed: false },
              data: {
                title: event.title,
                dedupeHash: scraper.computeDedupeHash(event),
                sourceUrl: event.sourceUrl,
                sourceId: sourceId,
                ...(event.imageUrl && !placeholderMatch.imageUrl ? { imageUrl: event.imageUrl } : {}),
              },
            });
            continue;
          }
        }
      }
    }

    // Geocode
    const geo = await geocodeEvent(event, slug);

    // Skip events outside the SF service area (too far to be worth listing).
    // Only filters when coordinates confidently place the event out of range —
    // missing/placeholder coords are kept (see isTooFarFromSf). Dropping at
    // ingest retires the scripts/cleanup-far-events archive sweep for new events.
    if (isTooFarFromSf(geo.latitude, geo.longitude)) {
      console.log(`[${slug}] Out of area (skipped): "${event.title}"`);
      continue;
    }

    // Scraped events always publish — we don't human-gate ingest. geocodeEvent
    // already tries scraper-provided coords, the static known-venue table
    // (lib/venues.ts), and Nominatim; if all three fail the event still goes
    // live (it just won't appear on the map or match a neighborhood filter
    // until coords are filled in). It's flagged via geocoded=false; the admin
    // "Ungeocoded" tab surfaces these so reliable venue mappings can be added to
    // lib/venues.ts, then `npm run backfill-geocode` fills the existing rows in.
    const geocodeFailed = geo.latitude == null || geo.longitude == null;
    if (geocodeFailed) {
      console.log(`[${slug}] Ungeocoded — publishing, flagged for backfill: "${event.title}"`);
    }

    // Non-venue placeholders (19hz "TBA (San Francisco)", funcheap bare-city
    // strings) have no real location. Those we can confirm are local —
    // "TBA (San Francisco)", "TBA (Oakland)", "SF" — publish as location-TBA
    // events: visible in the feed, off the map (no coords), badged in the UI.
    // Placeholders we can't place (generic "Bay Area", out-of-area cities, bare
    // "TBA") stay held PENDING and surface only in the admin submissions tab.
    const isPlaceholder = isPlaceholderVenue(event.venueName);
    const placeholderHold = isPlaceholder && !isServiceAreaTBA(event.venueName);
    if (placeholderHold) {
      console.log(
        `[${slug}] Unplaceable placeholder — holding PENDING: "${event.title}" (${event.venueName})`,
      );
    } else if (isPlaceholder) {
      console.log(
        `[${slug}] Location-TBA (local) — publishing off-map: "${event.title}" (${event.venueName})`,
      );
    }

    // Date plausibility guard (#215): a scraper that mis-parses a date (most
    // often the wrong year) would otherwise publish a live, wrong listing. Hold
    // such events PENDING for admin review rather than publishing them wrong —
    // they surface in the admin Submissions tab, same as placeholder holds.
    const dateHoldReason = implausibleDateReason(event.startDate);
    if (dateHoldReason) {
      console.log(
        `[${slug}] Implausible date (${dateHoldReason}) — holding PENDING: "${event.title}" (${event.startDate.toISOString()})`,
      );
    }

    const holdPending = placeholderHold || dateHoldReason != null || sourceHold(slug, event);

    // Link to the normalized Venue table when the venue is known. Same matching
    // as geocodeEvent (pass slug so SFPL branch labels resolve for sfpl only).
    const venueId = await resolveVenueId(event.venueName, slug);

    // Categorize — use pre-assigned category if the scraper provided one
    const category = event.category
      ? (event.category as import("@prisma/client").EventCategory)
      : await categorizeEvent(event);

    // Upsert
    try {
      const created = await prisma.event.create({
        data: {
          dedupeHash,
          externalId: event.externalId,
          title: event.title,
          description: event.description,
          startDate: event.startDate,
          endDate: event.endDate,
          allDay: event.allDay ?? false,
          venueName: event.venueName,
          venueAddress: event.venueAddress,
          venueId,
          neighborhood: geo.neighborhood,
          latitude: geo.latitude,
          longitude: geo.longitude,
          category,
          price: event.price,
          isFree: event.isFree ?? scraper.parseFree(event.price),
          imageUrl: event.imageUrl,
          sourceUrl: event.sourceUrl,
          tags: event.tags ?? [],
          performers: event.performers ?? [],
          externalInterest: event.externalInterest ?? 0,
          geocoded: geo.latitude != null,
          status: holdPending ? "PENDING" : "PUBLISHED",
          categorized: true,
          sourceId,
        },
      });
      inserted++;
      const newDayKey = sfDayKey(event.startDate);
      const cacheEntry = dayEventsCache.get(newDayKey);
      if (cacheEntry) {
        cacheEntry.push({
          id: created.id,
          title: event.title,
          sourceUrl: event.sourceUrl,
          imageUrl: event.imageUrl ?? null,
          venueName: event.venueName ?? null,
          description: event.description ?? null,
          startDate: event.startDate,
          endDate: event.endDate ?? null,
          allDay: event.allDay ?? false,
        });
      }
    } catch (err: any) {
      // Unique constraint violation — another process inserted it concurrently
      if (err.code !== "P2002") {
        console.error(`[${slug}] Error inserting event "${event.title}":`, err.message);
      }
    }
  }

  // Update lastScrapedAt
  await prisma.source.update({
    where: { slug },
    data: { lastScrapedAt: new Date() },
  });

  // Tag recurring events based on titles seen in this batch
  const recurringTagged = await tagRecurringEvents(events.map((e) => e.title));
  if (recurringTagged > 0) {
    console.log(`[${slug}] Tagged ${recurringTagged} events as recurring`);
  }

  console.log(`[${slug}] Done — ${inserted}/${events.length} new events inserted`);
  return { scraped: events.length, inserted };
}
