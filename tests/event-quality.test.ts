import { test } from "node:test";
import assert from "node:assert/strict";
import { sfDayStart, sfDayEnd, sfDayKey, sfDateFromLocal } from "../lib/sfDate";
import { eventTime, formatPrice } from "../lib/eventDisplay";
import { blurbMatchesDate, qualityIssues } from "../lib/eventQuality";
import { cleanAddress, streetMatch } from "../lib/verifiedLocations";
import { geocodeEvent } from "../lib/geocode";
import { parseDate } from "../lib/createEvent";
import { prisma } from "../lib/prisma";
import { GET } from "../app/api/events/route";
import { GET as calendar } from "../app/api/events/[id]/ics/route";
import { NextRequest } from "next/server";

function stub(t: import("node:test").TestContext, key: "findMany" | "findUnique", fn: unknown) {
  const previous = prisma.event[key];
  Reflect.set(prisma.event, key, fn);
  t.after(() => {
    Reflect.set(prisma.event, key, previous);
  });
}
test("Pacific boundaries handle both 2027 clock changes and New Year", () => {
  for (const [day, hours] of [
    ["2027-03-14", 23],
    ["2027-11-07", 25],
    ["2027-01-01", 24],
  ] as const) {
    assert.equal(sfDayKey(sfDayStart(day)), day);
    assert.equal(+sfDayEnd(day) + 1 - +sfDayStart(day), hours * 3600000);
  }
  assert.equal(sfDateFromLocal(2026, 12, 31, 22, 0).toISOString(), "2027-01-01T06:00:00.000Z");
  assert.equal(parseDate("2026-12-31", "10:00 PM")?.toISOString(), "2027-01-01T06:00:00.000Z");
  assert.equal(parseDate("2027-01-02", "garbage"), null);
});
test("Unknown times and free labels", () => {
  assert.equal(
    eventTime({ startDate: new Date(), allDay: true, tags: [], source: { slug: "jambase" } }),
    "Time TBA",
  );
  assert.equal(formatPrice("free with RSVP"), "free with RSVP");
  assert.equal(formatPrice("$16.0"), "$16");
});
test("Street fixes, privacy and shared pins", async () => {
  const venueAddress = "798 Brannan St, San Francisco, CA 94103, USA, San Francisco, CA";
  const e = {
    startDate: new Date(),
    title: "Laugh on Mars",
    venueName: "Mars Bar & Restaurant",
    venueAddress,
    latitude: 37.7879363,
    longitude: -122.4075201,
    sourceUrl: "https://openmicx.com",
  };
  assert.equal(cleanAddress(venueAddress), "798 Brannan St, San Francisco, CA 94103");
  assert.equal((await geocodeEvent(e)).latitude, 37.773132);
  assert.equal((await geocodeEvent({ ...e, venueName: "Private location" })).latitude, null);
  assert.equal(streetMatch("The Independent", "Other Street, Oakland"), undefined);
  const issues = qualityIssues({
    ...e,
    endDate: new Date(0),
    allDay: false,
    tags: [],
    source: { slug: "openmicx" },
  });
  assert.ok(issues.includes("Reversed range") && issues.includes("Generic pin"));
});
test("Evening filter uses all matching rows before pagination", async (t) => {
  const fixture = Array.from({ length: 510 }, (_, i) => ({
    id: String(i),
    startDate: sfDateFromLocal(2027, 1, 8, i < 200 ? 9 : 19, 0),
    allDay: false,
    _count: { interests: 0 },
    externalInterest: 0,
  }));
  stub(t, "findMany", (args: { skip?: number; take: number; where: { id: { in: string[] } } }) =>
    args.skip == null
      ? fixture
      : fixture.filter((e) => args.where.id.in.includes(e.id)).slice(args.skip, args.skip + args.take),
  );
  const result = await (
    await GET(new NextRequest("https://happeningsf.now/api/events?timeOfDay=evening&page=3&limit=150"))
  ).json();
  assert.equal(result.total, 310);
  assert.equal(result.totalPages, 3);
  assert.equal(result.events.length, 10);
});
test("ICS omits reversed ends and refuses unconfirmed times", async (t) => {
  const row = {
    id: "a",
    title: "Test",
    status: "PUBLISHED",
    tags: [] as string[],
    sourceUrl: "https://example.org",
    startDate: new Date("2027-01-03T03:00:00Z"),
    endDate: new Date("2027-01-03T00:00:00Z"),
    allDay: false,
  };
  stub(t, "findUnique", () => row);
  const run = () =>
    calendar(new NextRequest("https://happeningsf.now/api/events/a/ics"), {
      params: Promise.resolve({ id: "a" }),
    });
  assert.doesNotMatch(await (await run()).text(), /DTEND/);
  row.tags = ["time-tba"];
  row.allDay = true;
  assert.equal((await run()).status, 422);
});

test("Featured copy uses Pacific calendar dates", () => {
  assert.equal(blurbMatchesDate("New Year's Eve show", new Date("2026-12-31T04:00:00Z")), false);
  assert.equal(blurbMatchesDate("NYE", new Date("2027-01-01T04:00:00Z")), true);
});

test("Flyer preview validates time and location without publishing", async (t) => {
  const { POST } = await import("../app/api/submit/route");
  const create = t.mock.fn(() => {
    throw new Error("Preview attempted to create an event");
  });
  const prev = prisma.event.create;
  Reflect.set(prisma.event, "create", create);
  t.after(() => {
    Reflect.set(prisma.event, "create", prev);
  });
  const response = await POST(
    new NextRequest("https://example.org/api/submit", {
      method: "POST",
      body: JSON.stringify({
        title: "Laugh on Mars",
        dateRaw: "2027-01-06",
        timeRaw: "7:00 PM",
        venueName: "Mars Bar & Restaurant",
        venueAddress: "798 Brannan St, San Francisco, CA",
        previewOnly: true,
      }),
    }),
  );
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.match(data.when, /7:00 PM Pacific/);
  assert.equal(data.location, "37.773132,-122.403205");
  assert.equal(create.mock.callCount(), 0);
});
test("Tonight never includes starts from earlier dates", async (t) => {
  const now = sfDayStart(sfDayKey(new Date()));
  stub(t, "findMany", (args: { where: { startDate: { gte: Date } } }) => {
    assert.equal(+args.where.startDate.gte, +now);
    return [];
  });
  const { browse } = await import("../lib/browse");
  await browse(new URLSearchParams({ timeOfDay: "tonight" }));
});
