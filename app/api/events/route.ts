import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { browse, getSpotifyArtists, EVENT_CARD_SELECT, withInterestCount } from "@/lib/browse";
import { getEditorUser } from "@/lib/auth";
import { QUALITY_ORDER_BY } from "@/lib/ranking";

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;

  // By-ids lookup powers the saved-events view (localStorage-backed). It returns
  // exactly the requested PUBLISHED events with no date window — a saved event
  // can be days out or already underway — and preserves no particular order, so
  // the client sorts. Unknown/unpublished ids are silently dropped.
  const idsParam = p.get("ids");
  if (idsParam !== null) {
    const ids = [
      ...new Set(
        idsParam
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      ),
    ].slice(0, 200);
    if (ids.length === 0) {
      return NextResponse.json({ events: [], total: 0, page: 1, totalPages: 0 });
    }
    const aliases = await prisma.event.findMany({
      where: { id: { in: ids }, mergedIntoId: { not: null } },
      select: { id: true, mergedIntoId: true },
    });
    const rawEvents = await prisma.event.findMany({
      where: { status: "PUBLISHED", id: { in: [...ids, ...aliases.map((a) => a.mergedIntoId!)] } },
      select: EVENT_CARD_SELECT,
    });
    const events = rawEvents.map(withInterestCount);
    return NextResponse.json({ events, aliases, total: events.length, page: 1, totalPages: 1 });
  }

  const sort = p.get("sort") ?? "";

  // Guard against non-numeric input: parseInt(...) yields NaN, which Prisma
  // rejects with a 500. Fall back to defaults and clamp to a sane range.
  const parsedPage = parseInt(p.get("page") ?? "1");
  const page = Number.isFinite(parsedPage) ? Math.max(1, parsedPage) : 1;
  const parsedLimit = parseInt(p.get("limit") ?? "150");
  const limit = Number.isFinite(parsedLimit) ? Math.min(200, Math.max(1, parsedLimit)) : 150;

  const sid = req.cookies.get("spotify_sid")?.value;
  const artists =
    sid && p.get("forYou") === "true" && (await getEditorUser()) ? await getSpotifyArtists(sid) : null;
  const { matches, where } = await browse(p, artists);
  const total = matches.length;
  const raw = await prisma.event.findMany({
    where: { ...where, id: { in: matches.map((e) => e.id) } },
    orderBy:
      sort === "time"
        ? [{ startDate: "asc" }, { id: "asc" }]
        : [{ featured: "desc" }, ...QUALITY_ORDER_BY, { id: "asc" }],
    take: limit,
    skip: (page - 1) * limit,
    select: EVENT_CARD_SELECT,
  });
  return NextResponse.json({
    events: raw.map(withInterestCount),
    total,
    page,
    totalPages: Math.ceil(total / limit),
  });
}
