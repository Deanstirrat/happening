"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useRef, useState } from "react";
import type { EventSummary } from "@/lib/types";
import { CATEGORY_COLORS, CATEGORY_LABELS } from "@/lib/types";

import { Star, Flame } from "lucide-react";
import { categoryIconComponent, categoryIconSvg, glyphSvg } from "./categoryIcons";
import Link from "next/link";
import { getSessionId } from "@/lib/sessionId";
import { streetMatch } from "@/lib/verifiedLocations";
import { eventTime } from "@/lib/eventDisplay";

const MIN_MARKER = 30;
const MAX_MARKER = 58;
const FALLBACK_COLOR = "#9ca3af";

const interestOf = (e: EventSummary) => e.interestCount ?? 0;

/**
 * Marker diameter scales with interest so popular events read as more prominent.
 * A square-root curve keeps the area (roughly) proportional to interest, which
 * stops a single runaway event from dwarfing everything else.
 */
function markerSize(interest: number, maxInterest: number): number {
  if (maxInterest <= 0) return MIN_MARKER;
  const t = Math.sqrt(Math.min(interest, maxInterest) / maxInterest);
  return Math.round(MIN_MARKER + t * (MAX_MARKER - MIN_MARKER));
}

/** "Trending" = meaningfully popular both in absolute terms and relative to the field. */
function isTrending(interest: number, maxInterest: number): boolean {
  if (maxInterest <= 0 || interest < 4) return false;
  return interest / maxInterest >= 0.3;
}

// Leaflet must be loaded client-side only
export default function MapView({ events }: { events: EventSummary[] }) {
  const mapRef = useRef<HTMLDivElement>(null);
  const leafletMapRef = useRef<any>(null);
  const [selection, setSelection] = useState<EventSummary[]>([]);
  const [locationError, setLocationError] = useState("");
  const trigger = useRef<HTMLElement | null>(null);

  const [legendOpen, setLegendOpen] = useState(false);

  const activeCategories = Array.from(new Set(events.map((e) => e.category).filter(Boolean))) as string[];

  const maxInterest = events.reduce((m, e) => Math.max(m, interestOf(e)), 0);
  const placed = events.filter((e) => e.latitude != null && e.longitude != null);
  const hasFeatured = placed.some((e) => e.featured);
  const hasTrending = placed.some((e) => isTrending(interestOf(e), maxInterest));

  useEffect(() => {
    if (!mapRef.current || leafletMapRef.current) return;

    if (!events.length) {
      try {
        void fetch("/api/track/visit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionId: getSessionId(), path: "/actions/empty/map" }),
          keepalive: true,
        }).catch(() => {});
      } catch {}
    }
    let cancelled = false;

    // Dynamically import Leaflet to avoid SSR issues
    import("leaflet").then((L) => {
      // The import is async and React 19 StrictMode mounts effects twice, so bail
      // if this run was torn down (or another run already built the map) before the
      // import resolved — otherwise Leaflet throws "Map container is already initialized".
      if (cancelled || !mapRef.current || leafletMapRef.current) return;

      // Fix default icon paths
      delete (L.Icon.Default.prototype as any)._getIconUrl;
      L.Icon.Default.mergeOptions({
        iconRetinaUrl: "/leaflet/marker-icon-2x.png",
        iconUrl: "/leaflet/marker-icon.png",
        shadowUrl: "/leaflet/marker-shadow.png",
      });

      const map = L.map(mapRef.current!, {
        center: [37.7749, -122.4194],
        zoom: 12,
        zoomControl: false,
      });

      L.control.zoom({ position: "topright" }).addTo(map);

      // Tap anywhere on the map (not a marker — those clicks don't propagate)
      // to dismiss the selected-event popup.
      map.on("click", () => setSelection([]));

      // Esri "World Dark Gray Canvas" — keyless dark basemap. CARTO's keyless
      // basemaps now 403 with an "API KEY REQUIRED" watermark tile (#212). Esri
      // splits the canvas into a Base layer and a Reference (labels) layer, so
      // we stack both. Native tiles stop at z16, so maxNativeZoom pins fetches
      // there and maxZoom lets Leaflet upscale rather than request blank tiles.
      const esriBaseUrl =
        "https://services.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}";
      const esriRefUrl =
        "https://services.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}";
      L.tileLayer(esriBaseUrl, {
        attribution:
          'Tiles © <a href="https://www.esri.com/">Esri</a> — Esri, HERE, Garmin, © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        maxNativeZoom: 16,
        maxZoom: 20,
      }).addTo(map);
      L.tileLayer(esriRefUrl, { maxNativeZoom: 16, maxZoom: 20 }).addTo(map);

      // Load SF neighborhoods GeoJSON
      fetch("/sf-neighborhoods.geojson")
        .then((r) => r.json())
        .then((geojson) => {
          const neighborhoodColors = ["#ff000022", "#e9e5d822", "#ff5a5222", "#b3aea022"];
          let colorIdx = 0;
          const neighborhoodSet = new Set<string>();

          L.geoJSON(geojson, {
            style: () => ({
              fillColor: neighborhoodColors[colorIdx++ % neighborhoodColors.length],
              fillOpacity: 0.3,
              color: "#ffffff",
              weight: 0.5,
              opacity: 0.2,
            }),
            onEachFeature: (feature, layer) => {
              const name = feature.properties?.nhood ?? feature.properties?.name;
              if (name) neighborhoodSet.add(name);
              if (name) {
                layer.bindTooltip(name, {
                  permanent: false,
                  className: "leaflet-tooltip-dark",
                  direction: "center",
                });
              }
            },
          }).addTo(map);
        })
        .catch(() => {}); // GeoJSON optional — map still works without it

      // Badges are rendered once and reused across every marker.
      const starSvg = glyphSvg(Star, { size: 10, color: "#1a1300", fill: "#1a1300", strokeWidth: 1.5 });
      const flameSvg = glyphSvg(Flame, { size: 11, color: "#ffffff", strokeWidth: 2 });

      // Add event markers
      const eventsWithCoords = events.filter((e) => e.latitude != null && e.longitude != null);
      const max = eventsWithCoords.reduce((m, e) => Math.max(m, interestOf(e)), 0);

      const groups = new Map<string, EventSummary[]>();
      for (const e of eventsWithCoords) {
        const address = streetMatch(e.venueName, e.venueAddress);
        const key =
          address && Math.hypot((address[1] - e.latitude!) * 111, (address[2] - e.longitude!) * 88) < 0.15
            ? address[0]
            : e.latitude + "," + e.longitude;
        const group = groups.get(key) ?? [];
        group.push(e);
        groups.set(key, group);
      }
      if (new URLSearchParams(window.location.search).get("locate") === "1") {
        map.once("locationfound", ({ latlng }) => {
          L.circleMarker(latlng, { radius: 7, color: "white", fillColor: "#1681ff", fillOpacity: 1 }).addTo(
            map,
          );
        });
        map.once("locationerror", () => setLocationError("Location unavailable. Pan or search by venue."));
        map.locate({ setView: true, maxZoom: 15, timeout: 8000 });
      } else if (
        groups.size &&
        !eventsWithCoords.some((e) => map.getBounds().contains([e.latitude!, e.longitude!]))
      ) {
        map.fitBounds(
          eventsWithCoords.map((e) => [e.latitude!, e.longitude!] as [number, number]),
          { maxZoom: 15 },
        );
      }
      groups.forEach((group) => {
        const event = group.reduce((a, b) => (interestOf(a) >= interestOf(b) ? a : b));
        const color = event.category ? (CATEGORY_COLORS[event.category] ?? "#78716c") : FALLBACK_COLOR;
        const interest = interestOf(event);
        const size = markerSize(interest, max);
        const trending = isTrending(interest, max);
        const featured = event.featured;
        const iconSvg = categoryIconSvg(event.category, {
          size: Math.round(size * 0.5),
          color: "#ffffff",
          strokeWidth: 2.25,
        });

        const chipShadow = featured
          ? "0 0 0 2px #121212,0 0 0 4px #f5c451,0 6px 16px rgba(0,0,0,.5)"
          : "0 0 0 2px #121212,0 4px 12px rgba(0,0,0,.45)";

        const html = `
          <div class="happening-marker" style="width:${size}px;height:${size}px;">
            ${trending ? `<span class="happening-pulse" style="color:${color};"></span>` : ""}
            <span class="happening-chip" style="width:${size}px;height:${size}px;background:${color};box-shadow:${chipShadow};">${group.length > 1 ? "<b style='color:white'>" + group.length + "</b>" : iconSvg}</span>
            ${featured ? `<span class="happening-badge happening-badge--feat">${starSvg}</span>` : ""}
            ${trending ? `<span class="happening-badge happening-badge--hot">${flameSvg}</span>` : ""}
          </div>`;

        const icon = L.divIcon({
          html,
          className: "",
          iconSize: [size, size],
          iconAnchor: [size / 2, size / 2],
        });

        // Bigger / featured / trending markers sit on top so they're never hidden.
        const marker = L.marker([event.latitude!, event.longitude!], {
          icon,
          riseOnHover: true,
          zIndexOffset: Math.min(interest, 800) + (featured ? 1000 : 0) + (trending ? 400 : 0),
        });
        marker.addTo(map);
        const element = marker.getElement();
        element?.setAttribute(
          "aria-label",
          (event.venueName || event.title) +
            ", " +
            group.length +
            (group.length === 1 ? " event, " : " events, ") +
            eventTime(group[0], true),
        );
        const open = () => {
          trigger.current = element ?? null;
          setSelection(group);
        };
        marker.on("click", open);
        element?.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            open();
          }
        });
      });

      leafletMapRef.current = map;
      // Double rAF ensures browser has painted and layout is stable before recalculating tile positions
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          leafletMapRef.current?.invalidateSize();
        });
      });
    });

    return () => {
      cancelled = true;
      leafletMapRef.current?.stopLocate();
      leafletMapRef.current?.remove();
      leafletMapRef.current = null;
    };
  }, [events]);

  function close() {
    setSelection([]);
    trigger.current?.focus();
  }
  return (
    <div className="relative w-full h-full">
      {/* Map */}
      <div ref={mapRef} className="absolute inset-0" />

      {/* Category + indicator legend */}
      {activeCategories.length > 0 && (
        <div className="absolute top-4 left-4 z-[1000] glass rounded-lg overflow-hidden">
          <button
            aria-expanded={legendOpen}
            onClick={() => setLegendOpen((o) => !o)}
            className="w-full flex items-center justify-between px-3 py-2 text-xs font-body font-semibold text-on-surface-variant uppercase tracking-wider hover:text-on-surface transition-colors"
          >
            <span>Legend</span>
            <span className="ml-4 text-[10px]">{legendOpen ? "▲" : "▼"}</span>
          </button>
          {legendOpen && (
            <div className="px-3 pb-3 flex flex-col gap-1.5 max-h-[40vh] overflow-y-auto">
              {activeCategories.map((cat) => {
                const Icon = categoryIconComponent(cat);
                const color = CATEGORY_COLORS[cat] ?? "#78716c";
                return (
                  <div key={cat} className="flex items-center gap-2">
                    <span
                      className="w-5 h-5 rounded-full flex items-center justify-center shrink-0"
                      style={{ background: `${color}22` }}
                    >
                      <Icon size={12} color={color} strokeWidth={2.4} />
                    </span>
                    <span className="text-xs font-body text-on-surface whitespace-nowrap">
                      {CATEGORY_LABELS[cat] ?? cat}
                    </span>
                  </div>
                );
              })}

              {(hasFeatured || hasTrending || maxInterest > 0) && (
                <div className="mt-1 pt-2 border-t border-outline-variant/50 flex flex-col gap-1.5">
                  {hasFeatured && (
                    <div className="flex items-center gap-2">
                      <span
                        className="w-5 h-5 rounded-full flex items-center justify-center shrink-0"
                        style={{ background: "#f5c451" }}
                      >
                        <Star size={11} color="#1a1300" fill="#1a1300" strokeWidth={1.5} />
                      </span>
                      <span className="text-xs font-body text-on-surface whitespace-nowrap">Featured</span>
                    </div>
                  )}
                  {hasTrending && (
                    <div className="flex items-center gap-2">
                      <span
                        className="w-5 h-5 rounded-full flex items-center justify-center shrink-0"
                        style={{ background: "linear-gradient(135deg,#ff7a18,#ff0000)" }}
                      >
                        <Flame size={11} color="#ffffff" strokeWidth={2} />
                      </span>
                      <span className="text-xs font-body text-on-surface whitespace-nowrap">
                        Trending now
                      </span>
                    </div>
                  )}
                  {maxInterest > 0 && (
                    <div className="flex items-center gap-2">
                      <span className="w-5 flex items-center justify-center gap-0.5 shrink-0">
                        <span className="w-1.5 h-1.5 rounded-full bg-on-surface-variant" />
                        <span className="w-3 h-3 rounded-full bg-on-surface" />
                      </span>
                      <span className="text-xs font-body text-on-surface-variant whitespace-nowrap">
                        Bigger = more interest
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {locationError && (
        <p role="status" className="absolute bottom-12 left-3 z-[1000] bg-black p-2">
          {locationError}
        </p>
      )}
      {selection.length > 0 && (
        <section
          aria-label="Events at this pin"
          onKeyDown={(e) => {
            if (e.key === "Escape") close();
          }}
          className="absolute bottom-10 inset-x-2 sm:left-auto sm:right-4 sm:w-80 z-[1001] rounded-2xl bg-surface-container shadow-xl overflow-y-auto max-h-[55%]"
        >
          <div className="flex items-center justify-between sticky top-0 bg-surface-container px-4 py-2">
            <strong>
              {selection.length} {selection.length === 1 ? "event" : "events"} here
            </strong>
            <button autoFocus onClick={close} className="p-2 underline">
              Close
            </button>
          </div>
          {selection.map((e) => (
            <Link
              key={e.id}
              href={"/events/" + e.id}
              className="block px-4 py-3 border-t border-white/10 hover:bg-white/10"
            >
              <small>
                {eventTime(e, true)} {e.isFree ? " · Free" : ""}
              </small>
              <strong className="block">{e.title}</strong>
              <small>
                {e.venueName} {e.venueAddress}
              </small>
            </Link>
          ))}
        </section>
      )}
    </div>
  );
}
