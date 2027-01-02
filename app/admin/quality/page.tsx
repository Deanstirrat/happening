import { streetKey } from "@/lib/verifiedLocations";
import { redirect } from "next/navigation";
import Link from "next/link";
import AdminNav from "../_components/AdminNav";
import { getAdminUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { qualityIssues } from "@/lib/eventQuality";
import { formatDatetimeLocalSF, sfDayKey, sfDayStart } from "@/lib/sfDate";
export const dynamic = "force-dynamic";

export default async function Quality({
  searchParams,
}: {
  searchParams: Promise<{ source?: string; issue?: string; page?: string }>;
}) {
  if (!(await getAdminUser())) redirect("/login");
  const p = await searchParams;
  const since = new Date(Date.now() - 7 * 86400000);
  const visits = (prefix: string) =>
    prisma.pageVisit.count({ where: { path: { startsWith: prefix }, createdAt: { gte: since } } });
  const [views, sourceClicks, directions, calendar, emptyMap, saves, reports, corrections] =
    await Promise.all([
      visits("/events/"),
      visits("/actions/source/"),
      visits("/actions/directions/"),
      visits("/actions/calendar/"),
      visits("/actions/empty/"),
      prisma.eventInterest.count({ where: { createdAt: { gte: since } } }),
      prisma.eventReport.count({ where: { createdAt: { gte: since } } }),
      prisma.eventCorrection.count({ where: { createdAt: { gte: since } } }),
    ]);
  const events = await prisma.event.findMany({
    where: { status: { in: ["PUBLISHED", "PENDING"] }, startDate: { gte: sfDayStart(sfDayKey(new Date())) } },
    select: {
      id: true,
      title: true,
      startDate: true,
      endDate: true,
      allDay: true,
      venueName: true,
      venueAddress: true,
      source: { select: { slug: true } },
      tags: true,
      latitude: true,
      longitude: true,
      status: true,
      sourceUrl: true,
    },
    orderBy: [{ startDate: "asc" }, { id: "asc" }],
  });
  const pins = new Map<string, Set<string>>();
  for (const e of events)
    if (e.latitude && e.venueAddress && /^\d/.test(e.venueAddress)) {
      const key = [e.latitude, e.longitude].join(",");
      const streets = pins.get(key) ?? new Set<string>();
      streets.add(streetKey(e.venueAddress));
      pins.set(key, streets);
    }
  const sources = new Map<string, number>(),
    checks = new Map<string, number>();
  const flagged = events.flatMap((e) => {
    const issues = qualityIssues(e);
    if ((pins.get([e.latitude, e.longitude].join(","))?.size ?? 0) > 1) issues.push("Shared street pin");
    if (!issues.length) return [];
    sources.set(e.source.slug, (sources.get(e.source.slug) ?? 0) + 1);
    for (const issue of issues) checks.set(issue, (checks.get(issue) ?? 0) + 1);
    return [{ ...e, issues }];
  });
  const shown = flagged.filter(
    (e) => (!p.source || p.source === e.source.slug) && (!p.issue || e.issues.includes(p.issue)),
  );
  const page = Math.max(1, Number(p.page) || 1);
  const options = (counts: Map<string, number>) =>
    [...counts]
      .sort((a, b) => b[1] - a[1])
      .map(([key, n]) => (
        <option key={key} value={key}>
          {key} ({n})
        </option>
      ));
  return (
    <main className="max-w-6xl mx-auto p-5">
      <AdminNav current="quality" />
      <h1 className="text-3xl font-bold my-5">Event quality</h1>
      <p>
        {flagged.length} of {events.length} upcoming records need review. Includes pending events. Times in
        Pacific. Flags can overlap.
      </p>
      <section className="my-5 bg-surface-container p-4 rounded-lg">
        <strong>Last 7 days · {views} event page visits</strong>
        <p>
          {saves} new saves still active · {sourceClicks} source clicks · {directions} directions · {calendar}{" "}
          calendar clicks · {emptyMap} empty map visits
        </p>
        <p>
          {reports} reports and {corrections} suggested corrections ·{" "}
          {views ? (((reports + corrections) * 1000) / views).toFixed(1) : "—"} per 1,000 event visits
        </p>
        <small>
          Visits and clicks count once per session, path and hour. Click tracking began Dec 30, 2026.
        </small>
      </section>
      <form className="flex gap-3 flex-wrap my-4">
        <select
          aria-label="Source"
          className="bg-surface-container p-2"
          name="source"
          defaultValue={p.source}
        >
          <option value="">All sources</option>
          {options(sources)}
        </select>
        <select aria-label="Check" className="bg-surface-container p-2" name="issue" defaultValue={p.issue}>
          <option value="">All checks</option>
          {options(checks)}
        </select>
        <button className="btn-secondary px-3">Filter</button>
        <Link href="/admin/quality">Reset</Link>
      </form>
      <p>{shown.length} results</p>
      {shown.slice((page - 1) * 50, page * 50).map((e) => (
        <article key={e.id} className="border-t border-white/15 py-4 grid gap-1">
          <strong>{e.title}</strong>
          <small>
            {e.source.slug} · {e.status} · {formatDatetimeLocalSF(e.startDate)}{" "}
            {e.endDate && " → " + formatDatetimeLocalSF(e.endDate)}
          </small>
          <span>
            {e.venueName} {e.venueAddress}
          </span>
          <span className="text-amber-300">{e.issues.join(" · ")}</span>
          <div className="flex gap-4 underline">
            <Link href={"/admin/events/" + e.id + "/edit"}>Edit</Link>
            {/^https?:/.test(e.sourceUrl) && (
              <a href={e.sourceUrl} target="_blank" rel="noreferrer">
                Check source
              </a>
            )}
            {e.latitude != null && (
              <a
                target="_blank"
                rel="noreferrer"
                href={"https://maps.google.com/?q=" + e.latitude + "," + e.longitude}
              >
                Inspect pin
              </a>
            )}
          </div>
        </article>
      ))}
      <div className="flex gap-5">
        {page > 1 && <Link href={{ query: { ...p, page: page - 1 } }}>Previous</Link>}
        {shown.length > page * 50 && <Link href={{ query: { ...p, page: page + 1 } }}>Next 50 →</Link>}
      </div>
    </main>
  );
}
