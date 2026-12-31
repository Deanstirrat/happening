import { sfDayKey } from "@/lib/sfDate";
import { unknownTime } from "@/lib/eventDisplay";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

function icalDate(date: Date): string {
  return date
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
}

function icalEscape(str: string): string {
  return str.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const event = await prisma.event.findUnique({
    where: { id },
    select: {
      id: true,
      title: true,
      startDate: true,
      endDate: true,
      allDay: true,
      tags: true,
      source: { select: { slug: true } },
      status: true,
      mergedIntoId: true,
      venueName: true,
      venueAddress: true,
      description: true,
      sourceUrl: true,
    },
  });

  if (event?.mergedIntoId)
    return NextResponse.redirect(new URL("/api/events/" + event.mergedIntoId + "/ics", _req.url));
  if (!event || event.status !== "PUBLISHED") {
    return new NextResponse("Not found", { status: 404 });
  }

  if (unknownTime(event)) return new NextResponse("Start time not confirmed", { status: 422 });
  const dtStamp = icalDate(new Date());
  const location = event.venueAddress ?? event.venueName ?? "";
  const description = event.description
    ? `${icalEscape(event.description)}\\n\\n${event.sourceUrl}`
    : event.sourceUrl;

  // For all-day events, use DATE format (YYYYMMDD) per RFC 5545
  function icalDateOnly(date: Date): string {
    return sfDayKey(date).replace(/-/g, "");
  }

  const dtStartLine = event.allDay
    ? `DTSTART;VALUE=DATE:${icalDateOnly(event.startDate)}`
    : `DTSTART:${icalDate(event.startDate)}`;

  const end = event.endDate && event.endDate > event.startDate ? event.endDate : null;
  // RFC 5545 allows an omitted end. Never invent a two-hour duration.
  const dtEndLine = event.allDay
    ? end && sfDayKey(end) > sfDayKey(event.startDate)
      ? "DTEND;VALUE=DATE:" + icalDateOnly(end)
      : null
    : end
      ? "DTEND:" + icalDate(end)
      : null;

  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//happening//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${event.id}@happening`,
    `DTSTAMP:${dtStamp}`,
    dtStartLine,
    ...(dtEndLine ? [dtEndLine] : []),
    `SUMMARY:${icalEscape(event.title)}`,
    `DESCRIPTION:${description}`,
    ...(location ? [`LOCATION:${icalEscape(location)}`] : []),
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");

  const filename = event.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);

  return new NextResponse(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}.ics"`,
    },
  });
}
