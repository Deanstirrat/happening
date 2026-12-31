"use client";
export type Preview = { when: string; location: string | null };
export default function Review({
  preview,
  title,
  venue,
  address,
}: {
  preview: Preview;
  title: string;
  venue: string;
  address: string;
}) {
  return (
    <section role="status" className="p-4 rounded-xl bg-surface-container border border-white/20 space-y-1">
      <h3 className="font-bold">Check before publishing</h3>
      <p>{title}</p>
      <p>{preview.when}</p>
      <p>{[venue, address].filter(Boolean).join(" · ") || "Location TBA"}</p>
      {preview.location ? (
        <a
          className="underline"
          href={"https://maps.google.com/?q=" + preview.location}
          target="_blank"
          rel="noreferrer"
        >
          Check map pin ↗
        </a>
      ) : (
        <p>No public map pin</p>
      )}
    </section>
  );
}
