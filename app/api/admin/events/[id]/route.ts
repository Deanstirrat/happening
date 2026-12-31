import { detectNeighborhood } from "@/lib/neighborhoods";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAdminUser } from "@/lib/auth";
import { logAdminAction } from "@/lib/adminAudit";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const admin = await getAdminUser(req);
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const body = await req.json();

  const {
    title,
    description,
    startDate,
    endDate,
    allDay,
    venueName,
    venueAddress,
    neighborhood,
    category,
    price,
    isFree,
    tags,
    sourceUrl,
    imageUrl,
    status,
    recurringType,
  } = body;

  if (startDate !== undefined || endDate !== undefined) {
    const current = await prisma.event.findUniqueOrThrow({
      where: { id },
      select: { startDate: true, endDate: true },
    });
    const start = startDate === undefined ? current.startDate : new Date(startDate);
    const end = endDate === undefined ? current.endDate : endDate ? new Date(endDate) : null;
    if (!Number.isFinite(+start) || (end && !(end > start)))
      return NextResponse.json(
        { error: "End must be after start. Include the next day for overnight events." },
        { status: 400 },
      );
  }
  const { latitude, longitude } = body;
  const pin = latitude !== undefined || longitude !== undefined;
  if (
    pin &&
    !(latitude === null && longitude === null) &&
    !(
      Number.isFinite(latitude) &&
      Number.isFinite(longitude) &&
      Math.abs(latitude) <= 90 &&
      Math.abs(longitude) <= 180
    )
  ) {
    return NextResponse.json({ error: "Provide both coordinates or clear both." }, { status: 400 });
  }
  await prisma.event.update({
    where: { id },
    data: {
      reviewed: true,
      ...(title !== undefined && { title }),
      ...(description !== undefined && { description }),
      ...(startDate !== undefined && { startDate: new Date(startDate) }),
      ...(endDate !== undefined && { endDate: endDate ? new Date(endDate) : null }),
      ...(allDay !== undefined && { allDay }),
      ...(venueName !== undefined && { venueName }),
      ...(venueAddress !== undefined && { venueAddress }),
      ...(neighborhood !== undefined && { neighborhood }),
      ...(pin && {
        latitude,
        longitude,
        geocoded: latitude != null,
        neighborhood:
          latitude == null ? neighborhood : (detectNeighborhood(latitude, longitude) ?? neighborhood),
      }),
      ...(category !== undefined && { category }),
      ...(price !== undefined && { price }),
      ...(isFree !== undefined && { isFree }),
      ...(tags !== undefined && { tags }),
      ...(sourceUrl !== undefined && { sourceUrl }),
      ...(imageUrl !== undefined && { imageUrl }),
      ...(status !== undefined && { status }),
      // Keep deletedAt consistent with status: stamp it when an event is trashed,
      // clear it when restored to any other status (the undo / restore actions).
      ...(status !== undefined && { deletedAt: status === "TRASHED" ? new Date() : null }),
      ...(recurringType !== undefined && { recurringType: recurringType || null }),
    },
  });

  await logAdminAction(admin, {
    action: "event.edit",
    targetType: "event",
    targetId: id,
    metadata: { fields: Object.keys(body), ...(status !== undefined && { status }) },
  });

  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const admin = await getAdminUser(req);
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  // `?hard=1` permanently removes the row ("delete forever" in the trash UI).
  // The default is a soft delete (issue #103): status → TRASHED + deletedAt stamp,
  // so a mis-click is recoverable. We return the prior status so the client can
  // offer an immediate one-click undo that restores it exactly.
  const hard = new URL(req.url).searchParams.get("hard") === "1";
  if (hard) {
    const event = await prisma.event.findUnique({
      where: { id },
      select: { title: true },
    });
    await prisma.event.delete({ where: { id } });
    await logAdminAction(admin, {
      action: "event.delete",
      targetType: "event",
      targetId: id,
      metadata: { title: event?.title, hard: true },
    });
    return NextResponse.json({ ok: true, hard: true });
  }

  const existing = await prisma.event.findUnique({
    where: { id },
    select: { status: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  await prisma.event.update({
    where: { id },
    data: { status: "TRASHED", deletedAt: new Date() },
  });

  await logAdminAction(admin, {
    action: "event.trash",
    targetType: "event",
    targetId: id,
    metadata: { previousStatus: existing.status },
  });

  return NextResponse.json({ ok: true, previousStatus: existing.status });
}
