import { test } from "node:test";
import assert from "node:assert/strict";
import { applySourceRules, foopeeTime, isSingleListing, readListing, sourceHold } from "../lib/sourceChecks";
import { parseDate } from "../lib/createEvent";
import { sfDayKey, sfHourOf } from "../lib/sfDate";
import { streetKey, streetMatch } from "../lib/verifiedLocations";
import { parseEbLocal, parseEbSeparateDateTime } from "../lib/scrapers/eventbrite";
import type { ScrapedEvent } from "../lib/types";

function event(title: string, url: string): ScrapedEvent {
  return { title, sourceUrl: url, startDate: new Date("2027-01-09T05:00:00Z") };
}
const page = (name: string, startDate: string, extra = {}) =>
  '<script type="application/ld+json">' +
  JSON.stringify({ "@type": "MusicEvent", name, startDate, ...extra }) +
  "</script>";
test("Relocated trivia venue and equivalent street labels", () => {
  const x = event("Trivia", "https://badslava.com/san-francisco-trivia-nights.php");
  x.venueName = "Mad Dog In The Fog";
  x.venueAddress = "530 Haight St, San Francisco, CA";
  applySourceRules("badslava", x);
  assert.equal(streetMatch(x.venueName, x.venueAddress)?.[2], -122.448059);
  assert.equal(
    streetKey("301 Van Ness Avenue 301 Van Ness Avenue"),
    streetKey("301 Van Ness Ave San Francisco, CA"),
  );
  assert.equal(streetKey("2 Waverly Place"), streetKey("2 Waverly Pl"));
  assert.equal(
    streetMatch("AMC Metreon 16", "135 4th St, Unit 3000, San Francisco, CA 94103")?.[1],
    37.784044,
  );
  assert.equal(streetMatch("Other", "135 4th St, San Francisco, CA 94130"), undefined);
});
test("Foopee distinguishes doors, shows, price, unknown and ranges", () => {
  assert.deepEqual(foopeeTime("21+ $20 7:30pm/8pm"), [20, 0]);
  assert.deepEqual(foopeeTime("noon/1pm til 7pm"), [13, 0]);
  assert.deepEqual(foopeeTime("2pm-5pm"), [14, 0]);
  assert.equal(foopeeTime("21+ $19"), undefined);
});
test("Venue date takes precedence on a single Midway event page", () => {
  const x = event("Kream", "https://themidwaysf.com/events/kream-123");
  assert.equal(
    readListing(x, page("Kream", "2027-02-28T05:00:00.000Z", { endDate: "2027-02-28T10:00:00Z" })),
    true,
  );
  assert.equal(sfDayKey(x.startDate), "2027-02-27");
  assert.equal(x.endDate?.toISOString(), "2027-02-28T10:00:00.000Z");
  assert.equal(readListing(x, page("Different band", "2027-01-01T20:00:00-08:00")), false);
  assert.equal(readListing(x, page("Kream", "2027-01-01")), false);
});
test("Funcheap uses a matching occurrence only", () => {
  const x = event("Party", "https://sf.funcheap.com/party/");
  const location = { name: "Madrone Art Bar", address: "500 Divisadero Street, San Francisco, CA" };
  assert.equal(readListing(x, page("Party", "2026-01-08T20:00:00-08:00", { location })), false);
  assert.equal(readListing(x, page("Party", "2027-01-08T20:00:00-08:00", { location })), true);
  assert.equal(x.venueName, location.name);
  assert.ok(streetMatch(x.venueName, x.venueAddress));
  assert.equal(streetMatch(x.venueName, "500 Divisadero Street, Oakland, CA"), undefined);
});
test("Preserve private locations and distinguish reschedules from series", () => {
  const x = event("Party", "https://partiful.com/e/test");
  x.latitude = 37.77;
  x.longitude = -122.4;
  x.venueAddress = "123 Sample Street";
  x.venueName = "Exact location will be sent to registered guests";
  applySourceRules("partiful", x);
  assert.equal(x.latitude, undefined);
  assert.equal(x.venueAddress, undefined);
  assert.ok(isSingleListing("partiful", x.sourceUrl));
  assert.equal(isSingleListing("sflive", "https://example.com/calendar"), false);
});
test("Hold expired recurring links and calendar placeholders", () => {
  assert.ok(sourceHold("sflive", event("Halloween", "https://www.beauxsf.com/events/2026/10/30/party")));
  assert.ok(sourceHold("sflive", event("Every Monday", "https://example.com")));
  assert.ok(sourceHold("luma", event("Venue Placeholder – Spaceship", "https://lu.ma/abc")));
  assert.equal(streetKey("636 Jackson St., San Francisco"), streetKey("636 Jackson Street"));
});
test("Pacific date-only input, explicit years and Eventbrite offsets", () => {
  for (const day of ["2027-01-02", "2027-03-14", "2027-11-07", "2031-12-25"]) {
    const d = parseDate(day)!;
    assert.equal(sfDayKey(d), day);
    assert.equal(sfHourOf(d), 12);
  }
  assert.equal(parseEbSeparateDateTime("2027-01-01", "7:30 PM")?.toISOString(), "2027-01-02T03:30:00.000Z");
  assert.equal(parseEbSeparateDateTime("2027-01-01", "unknown"), null);
  assert.equal(parseEbLocal("2027-01-02T03:30:00Z")?.toISOString(), "2027-01-02T03:30:00.000Z");
});

import { parseDateFromTitle } from "../lib/scrapers/reddit";
test("An archived Reddit post cannot roll into a new year on each scrape", () => {
  const post = Date.parse("2026-01-02T18:00:00Z") / 1000;
  assert.equal(sfDayKey(parseDateFromTitle("[1/23] Show", post)!.date), "2026-01-23");
  assert.equal(
    sfDayKey(parseDateFromTitle("[1/2] Show", Date.parse("2026-12-20T18:00:00Z") / 1000)!.date),
    "2027-01-02",
  );
});
test("DoTheBay Oakland mismatch is corrected without moving Santa Rosa", () => {
  const x = event("Standup Showcase", "https://dothebay.com/events/show");
  x.venueName = "Lost Church";
  x.venueAddress = "2270 Broadway, Oakland, CA";
  x.description = "Standup at Lost Church in Oakland";
  applySourceRules("dothebay", x);
  assert.match(x.venueAddress, /988 Columbus/);
  assert.doesNotMatch(x.description, /Oakland/);
  x.venueName = "The Lost Church Santa Rosa";
  x.venueAddress = "545 Mendocino Avenue, Santa Rosa";
  applySourceRules("dothebay", x);
  assert.match(x.venueAddress, /Santa Rosa/);
});
