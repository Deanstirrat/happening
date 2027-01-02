import streetData from "./venueStreets.json";
// Census street matches for public venues, January 2027.
export function streetKey(text: string) {
  return text
    .toLowerCase()
    .split(",")[0]
    .replace(/[.']/g, "")
    .replace(/\s+san francisco(?:\s+ca.*)?$/, "")
    .replace(/^(.+)\s+\1$/, "$1")
    .replace(/\bplace$/, "pl")
    .replace(/^1015 folsom$/, "1015 folsom st")
    .replace(
      /\b(street|avenue|boulevard|drive|road)\b/g,
      (w) =>
        (
          ({ street: "st", avenue: "ave", boulevard: "blvd", drive: "dr", road: "rd" }) as Record<
            string,
            string
          >
        )[w],
    )
    .replace(/\s+(?:suite|unit|floor|fl|\d+(?:st|nd|rd|th) floor)\b.*$/, "")
    .trim();
}
const byStreet = new Map(
  Object.entries(streetData).map(([address, [lat, lon]]) => [
    streetKey(address),
    [address, lat, lon] as const,
  ]),
);
// SF street matches, US Census Geocoder Public_AR_Current, Dec 30 2026.
// Coordinates identify a street address, not an entrance.
export const streets = [
  ["798 Brannan St", 37.773132, -122.403205],
  ["901 Columbus Ave", 37.802738, -122.413821],
  ["1233 Polk St", 37.788318, -122.420303],
  ["3111 Fillmore St", 37.798186, -122.435785],
  ["1600 Dolores St", 37.743285, -122.424475],
  ["358 Brannan St", 37.780836, -122.393459],
  ["2075 Mission St", 37.76386, -122.419482],
  ["1049 Sutter St", 37.788018, -122.417619],
  ["1326 Grant Ave", 37.799058, -122.40719],
  ["101 Hyde St", 37.781701, -122.415588],
  ["1015 Folsom St", 37.778274, -122.405804],
  ["1425 Folsom St", 37.772519, -122.413093],
  ["988 Columbus Ave", 37.803474, -122.414668],
  ["316 11th St", 37.771595, -122.413792],
  ["406 Clement St", 37.783011, -122.464125],
  ["398 12th St", 37.770028, -122.413144],
  ["312 Harriet St", 37.775393, -122.402888],
  ["628 Divisadero St", 37.7753, -122.437729],
] as const;
const names: Record<string, number> = {
  "1015 folsom": 10,
  "1015 folsom (san francisco)": 10,
  "the foundry (san francisco)": 11,
  "the foundry sf": 11,
  "the lost church san francisco": 12,
  "audio (san francisco)": 13,
  "audio sf": 13,
  "neck of the woods": 14,
  "independent, s.f.": 17,
  "the independent": 17,
};
export function cleanAddress(address?: string | null) {
  return address?.trim().replace(/,?\s*USA,\s*San Francisco,\s*CA$/i, "");
}
export function streetMatch(name?: string | null, address?: string | null) {
  const a = cleanAddress(address)?.toLowerCase() || "";
  // 135 4th also exists on Treasure Island. Require the downtown ZIP.
  if (/^135 4th st(?:reet)?\b.*\b94103\b/.test(a))
    return ["135 4th St, San Francisco, CA 94103", 37.784044, -122.403609] as const;
  if (/^2151 martin luther king jr\.? way, berkeley, ca 94704\b/.test(a))
    return ["2151 Martin Luther King Jr Way, Berkeley, CA 94704", 37.87015, -122.272753] as const;
  const named = streets[names[name?.trim().toLowerCase() ?? ""]];
  if (a && !/san francisco|\bsf\b/.test(a)) return;
  const street = streets.find(
    ([line]) => a.startsWith(line.toLowerCase() + ",") || a.startsWith(line.toLowerCase() + " "),
  );
  return (
    street ??
    byStreet.get(streetKey(a)) ??
    (named && (!/^\d/.test(a) || a.startsWith(named[0].split(" ")[0] + " ")) ? named : undefined)
  );
}
export function genericPin(lat?: number | null, lon?: number | null) {
  return (
    lat != null &&
    lon != null &&
    ((Math.abs(lat - 37.7879363) < 0.00001 && Math.abs(lon + 122.40752) < 0.00001) ||
      (Math.abs(lat - 37.7749295) < 0.00001 && Math.abs(lon + 122.4194155) < 0.00001))
  );
}
