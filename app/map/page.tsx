export const dynamic = "force-dynamic";

import { Suspense } from "react";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import FilterSidebar from "@/components/layout/FilterSidebar";
import MapViewWrapper from "@/components/map/MapViewWrapper";
import { cookies } from "next/headers";
import { getEditorUser } from "@/lib/auth";
import {
  browse,
  toQuery,
  getSpotifyArtists,
  type SearchParams,
  EVENT_CARD_SELECT,
  withInterestCount,
} from "@/lib/browse";
import { sfDayKey } from "@/lib/sfDate";
import type { EventSummary } from "@/lib/types";
import Link from "next/link";

async function getSources() {
  return prisma.source.findMany({
    where: { enabled: true },
    select: { slug: true, name: true },
    orderBy: { name: "asc" },
  });
}

export default async function MapPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;

  // Default to today when no date is specified
  if (!params.startDate && !params.endDate && !params.search) {
    const today = sfDayKey(new Date());
    const qs = new URLSearchParams({ startDate: today, endDate: today });
    // Preserve any other filters the user may have set
    for (const [k, v] of Object.entries(params)) {
      if (k !== "startDate" && k !== "endDate") {
        if (Array.isArray(v)) v.forEach((val) => qs.append(k, val));
        else if (v) qs.set(k, v);
      }
    }
    redirect(`/map?${qs.toString()}`);
  }

  const sid = (await cookies()).get("spotify_sid")?.value;
  const artists =
    sid && params.forYou === "true" && (await getEditorUser()) ? await getSpotifyArtists(sid) : null;
  const p = toQuery(params);
  p.delete("unmapped");
  p.delete("locate");
  const [sources, { matches }] = await Promise.all([getSources(), browse(p, artists)]);
  const rows = await prisma.event.findMany({
    where: {
      status: "PUBLISHED",
      id: { in: matches.map((e) => e.id) },
      latitude: { not: null },
      longitude: { not: null },
    },
    orderBy: { startDate: "asc" },
    select: EVENT_CARD_SELECT,
  });
  const events = rows.map((row) => ({
    ...withInterestCount(row),
    startDate: row.startDate.toISOString(),
    endDate: row.endDate?.toISOString() ?? null,
    featuredAt: row.featuredAt?.toISOString() ?? null,
  })) as EventSummary[];

  return (
    <div className="flex flex-col lg:flex-row h-auto lg:h-[calc(100vh-52px)]">
      {/* Filter sidebar */}
      <div className="relative w-full lg:w-52 lg:shrink-0 bg-surface-container-low overflow-y-auto py-4 lg:py-6 px-4 max-h-[75vh] lg:max-h-none z-10">
        <Suspense>
          <FilterSidebar key={p.toString()} sources={sources} />
        </Suspense>
      </div>

      {/* Map */}
      <div className="shrink-0 h-[60vh] lg:flex-1 lg:h-auto relative isolate">
        <div className="flex gap-3 px-4 items-center text-sm h-12">
          <Link className="underline" href={"/?" + p}>
            {events.length} mapped of {matches.length} · List
          </Link>
          {matches.length > events.length && (
            <Link className="underline" href={"/?" + p + "&unmapped=true"}>
              Without pins ({matches.length - events.length})
            </Link>
          )}
        </div>
        <div className="h-[calc(100%-3rem)]">
          <MapViewWrapper key={toQuery(params).toString()} events={events} />
        </div>
      </div>
    </div>
  );
}
