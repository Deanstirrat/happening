import { formatTimeSF, formatDateShortSF } from "./sfDate";

type Listing = { startDate: string | Date; allDay: boolean; tags: string[]; source?: { slug: string } };
export function unknownTime(e: Listing) {
  return (
    (e.allDay && e.tags?.includes("time-tba")) ||
    (e.allDay && ["jambase", "instagram"].includes(e.source?.slug ?? ""))
  );
}
export function eventTime(e: Listing, day = false) {
  const date = new Date(e.startDate);
  const label = unknownTime(e) ? "Time TBA" : e.allDay ? "All day" : formatTimeSF(date);
  return (day ? formatDateShortSF(date) + " · " : "") + label;
}
export function formatPrice(raw: string) {
  const price = raw
    .trim()
    .replace(/^\$(?=free)/i, "")
    .replace(/(\d+)\.0{1,2}\b/g, "$1");
  if (/^free$/i.test(price) || /^\$?0$/.test(price)) return "Free";
  return /^\d/.test(price) ? "$" + price : price;
}
