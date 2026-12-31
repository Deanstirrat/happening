import { eventTime, formatPrice } from "@/lib/eventDisplay";
import Link from "next/link";
import Image from "next/image";
import { Repeat2, Star, MapPin } from "lucide-react";
import { formatCarouselDateSF, formatCarouselDateOnlySF } from "@/lib/sfDate";
import type { EventSummary } from "@/lib/types";
import { CATEGORY_LABELS, CATEGORY_COLORS } from "@/lib/types";
import { serviceAreaTBACity } from "@/lib/venues";
import { proxiedImage, resolveFallbackImage } from "@/lib/eventImage";
import { CategoryImage } from "@/components/events/CategoryImage";
import InterestButton from "@/components/events/InterestButton";
import FadeImage from "@/components/ui/FadeImage";

/** Layered gradient fallback: category-tinted sweep + corner glow. */
function fallbackGradient(color: string, strong = false): string {
  const a = strong ? "55" : "3d";
  return `linear-gradient(160deg, ${color}${a} 0%, ${color}14 55%, transparent 80%), radial-gradient(120% 100% at 85% 0%, ${color}30, transparent 60%)`;
}

function recurringLabel(event: EventSummary): string | null {
  if (!event.tags?.includes("recurring")) return null;
  return "more dates";
}

const NEIGHBORHOOD_DISPLAY: Record<string, string> = {
  "South of Market": "SoMa",
  "Downtown/Civic Center": "Downtown",
};

interface EventCardProps {
  event: EventSummary;
  featured?: boolean;
}

export default function EventCard({ event, featured = false }: EventCardProps) {
  const carouselDate = event.allDay
    ? formatCarouselDateOnlySF(new Date(event.startDate)) + " · " + eventTime(event)
    : formatCarouselDateSF(new Date(event.startDate));
  const time = eventTime(event);
  const categoryLabel = event.category ? CATEGORY_LABELS[event.category] : null;
  const categoryColor = event.category ? CATEGORY_COLORS[event.category] : "#3a3a3a";
  const fallbackImage = resolveFallbackImage({
    venueName: event.venueName,
    sourceSlug: event.source.slug,
    category: event.category,
  });
  const neighborhood = event.neighborhood
    ? (NEIGHBORHOOD_DISPLAY[event.neighborhood] ?? event.neighborhood)
    : null;
  const recLabel = recurringLabel(event);
  const imageUrl = proxiedImage(event.imageUrl);
  const tbaCity = serviceAreaTBACity(event.venueName);

  if (featured) {
    return (
      <article className="relative block group isolate">
        <div
          className="relative rounded-lg overflow-hidden min-h-60 aspect-[16/9] bg-surface-container card-lift"
          style={{ "--card-accent": "rgba(255, 0, 0, 0.35)" } as React.CSSProperties}
        >
          <Link
            aria-label={
              event.title + " · " + eventTime(event, true) + " · " + (event.venueName ?? "Location TBA")
            }
            href={`/events/${event.id}`}
            className="absolute inset-0 z-10 rounded-lg focus-visible:ring-2"
          />
          {imageUrl ? (
            <>
              <Image
                src={imageUrl}
                alt=""
                fill
                aria-hidden
                className="object-cover scale-110 blur-2xl opacity-60 saturate-150"
                sizes="(max-width: 768px) 100vw, 60vw"
              />
              <FadeImage
                src={imageUrl}
                alt={event.title}
                fill
                className="object-contain transition-transform duration-500 group-hover:scale-105"
                sizes="(max-width: 768px) 100vw, 60vw"
              />
            </>
          ) : fallbackImage ? (
            <CategoryImage
              src={fallbackImage}
              alt={categoryLabel ?? event.title}
              sizes="(max-width: 768px) 100vw, 60vw"
              gradient={fallbackGradient(categoryColor, true)}
              imageClassName="object-cover transition-transform duration-500 group-hover:scale-105"
            />
          ) : (
            <div className="absolute inset-0" style={{ background: fallbackGradient(categoryColor, true) }} />
          )}
          {/* Bottom gradient overlay */}
          <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent" />

          {/* Recurring badge */}
          {recLabel && (
            <div className="absolute top-2 right-2 flex items-center gap-1 bg-black/70 text-white text-[0.6rem] font-body font-semibold uppercase tracking-wider px-2 py-1 rounded-full">
              <Repeat2 size={10} className="text-primary shrink-0" />
              {recLabel}
            </div>
          )}

          {/* Chips: top-left on mobile only */}
          <div className="absolute top-2 left-2 flex gap-2 sm:hidden">
            {neighborhood && (
              <span className="chip text-[0.6rem] uppercase tracking-wider truncate max-w-[9rem]">
                {neighborhood}
              </span>
            )}
            {categoryLabel && (
              <span
                className="chip text-[0.6rem] uppercase tracking-wider"
                style={{ background: categoryColor, color: "#0e0e0e" }}
              >
                {categoryLabel}
              </span>
            )}
          </div>

          {/* Bottom content */}
          <div className="absolute bottom-0 left-0 right-0 p-4 bg-gradient-to-t from-black via-black/85 to-transparent">
            {/* Chips row: bottom on sm+ only */}
            <div className="hidden sm:flex gap-2 mb-2">
              {neighborhood && (
                <span className="chip text-[0.6rem] uppercase tracking-wider truncate max-w-[9rem]">
                  {neighborhood}
                </span>
              )}
              {categoryLabel && (
                <span
                  className="chip text-[0.6rem] uppercase tracking-wider"
                  style={{ background: categoryColor, color: "#0e0e0e" }}
                >
                  {categoryLabel}
                </span>
              )}
            </div>

            {/* Title */}
            <h3 className="font-headline font-bold text-xl sm:text-2xl line-clamp-2 text-white leading-tight mb-2 lowercase">
              {event.title}
            </h3>

            {/* Why we featured it — the snappy one-liner */}
            {event.featuredBlurb && (
              <p className="text-white/85 text-sm font-body leading-snug mb-3 line-clamp-2">
                {event.featuredBlurb}
              </p>
            )}

            {/* Date/time + interest */}
            <div className="flex items-center justify-between gap-4">
              <span className="text-white/70 text-xs font-body uppercase tracking-wide">{carouselDate}</span>
              <InterestButton eventId={event.id} initialCount={event.interestCount ?? 0} variant="overlay" />
            </div>
          </div>
        </div>
      </article>
    );
  }

  // Compact card (side / grid)
  return (
    <article className="relative block group isolate">
      <div
        className="relative bg-surface-container rounded-DEFAULT overflow-hidden flex gap-3 p-3 card-lift hover:bg-surface-container-high"
        style={{ "--card-accent": `${categoryColor}55` } as React.CSSProperties}
      >
        <Link
          aria-label={
            event.title + " · " + eventTime(event, true) + " · " + (event.venueName ?? "Location TBA")
          }
          href={`/events/${event.id}`}
          className="absolute inset-0 z-10 rounded-lg focus-visible:ring-2"
        />
        {/* Thumbnail */}
        <div className="relative w-16 h-16 shrink-0 rounded-[0.75rem] overflow-hidden bg-surface-container-high">
          {imageUrl ? (
            <FadeImage src={imageUrl} alt={event.title} fill className="object-cover" sizes="64px" />
          ) : fallbackImage ? (
            <CategoryImage
              src={fallbackImage}
              alt={categoryLabel ?? event.title}
              sizes="64px"
              gradient={fallbackGradient(categoryColor)}
            />
          ) : (
            <div className="absolute inset-0" style={{ background: fallbackGradient(categoryColor) }} />
          )}
        </div>

        {/* Info */}
        <div className="flex-1 min-w-0">
          <h3 className="font-body font-semibold text-sm text-on-surface leading-tight truncate group-hover:text-primary transition-colors">
            {event.title}
          </h3>
          <p className="text-on-surface-variant text-xs font-body mt-0.5 flex items-center gap-1 min-w-0">
            {time && <span className="shrink-0">{time}</span>}
            {time && (tbaCity || event.venueName) && <span className="shrink-0">·</span>}
            {tbaCity ? (
              <span className="inline-flex items-center gap-1 text-primary font-medium shrink-0">
                <MapPin size={10} className="shrink-0" /> location tba
              </span>
            ) : (
              event.venueName && <span className="truncate">{event.venueName}</span>
            )}
          </p>
          {event.spotifyArtist && (
            <div className="flex items-center gap-1 mt-1">
              <svg width="9" height="9" viewBox="0 0 24 24" fill="#1DB954" className="shrink-0">
                <path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z" />
              </svg>
              <span
                className="text-xs font-body font-medium truncate max-w-[14rem]"
                style={{ color: "#1DB954" }}
              >
                {event.spotifyArtist}
              </span>
            </div>
          )}
          <div className="flex items-center gap-1.5 mt-1.5">
            {categoryLabel && (
              <span
                className="text-[0.6rem] px-1.5 py-0.5 rounded-full font-body font-medium"
                style={{ background: `${categoryColor}22`, color: categoryColor }}
              >
                {categoryLabel}
              </span>
            )}
            {event.isFree && (
              <span className="text-[0.6rem] px-1.5 py-0.5 rounded-full font-body font-medium bg-surface-container-high text-on-surface-variant">
                Free
              </span>
            )}
            {event.price && !event.isFree && (
              <span className="text-[0.6rem] text-on-surface-variant font-body">
                {formatPrice(event.price)}
              </span>
            )}
            <span className="ml-auto shrink-0">
              <InterestButton eventId={event.id} initialCount={event.interestCount ?? 0} variant="compact" />
            </span>
          </div>
        </div>
      </div>
    </article>
  );
}

// Grid variant (used in tuesday, etc.)
export function EventCardGrid({ event, showDay = false }: { event: EventSummary; showDay?: boolean }) {
  const time = eventTime(event, showDay);
  const categoryLabel = event.category ? CATEGORY_LABELS[event.category] : null;
  const categoryColor = event.category ? CATEGORY_COLORS[event.category] : "#3a3a3a";
  const fallbackImage = resolveFallbackImage({
    venueName: event.venueName,
    sourceSlug: event.source.slug,
    category: event.category,
  });
  const neighborhood = event.neighborhood
    ? (NEIGHBORHOOD_DISPLAY[event.neighborhood] ?? event.neighborhood)
    : null;
  const recLabel = recurringLabel(event);
  const imageUrl = proxiedImage(event.imageUrl);
  const tbaCity = serviceAreaTBACity(event.venueName);

  return (
    <article className="relative block group isolate">
      <div
        className={`relative bg-surface-container rounded-DEFAULT overflow-hidden card-lift hover:bg-surface-container-high${event.featured ? " ring-1 ring-primary/40" : ""}`}
        style={{ "--card-accent": `${categoryColor}55` } as React.CSSProperties}
      >
        <Link
          aria-label={
            event.title + " · " + eventTime(event, true) + " · " + (event.venueName ?? "Location TBA")
          }
          href={`/events/${event.id}`}
          className="absolute inset-0 z-10 rounded-lg focus-visible:ring-2"
        />
        {/* Image */}
        <div className="relative aspect-[4/3] bg-surface-container-high">
          {imageUrl ? (
            <>
              <Image
                src={imageUrl}
                alt=""
                fill
                aria-hidden
                className="object-cover scale-110 blur-2xl opacity-60 saturate-150"
                sizes="(max-width: 768px) 50vw, 25vw"
              />
              <FadeImage
                src={imageUrl}
                alt={event.title}
                fill
                className="object-contain transition-transform duration-500 group-hover:scale-105"
                sizes="(max-width: 768px) 50vw, 25vw"
              />
            </>
          ) : fallbackImage ? (
            <CategoryImage
              src={fallbackImage}
              alt={categoryLabel ?? event.title}
              sizes="(max-width: 768px) 50vw, 25vw"
              gradient={fallbackGradient(categoryColor)}
              imageClassName="object-cover transition-transform duration-500 group-hover:scale-105"
            />
          ) : (
            <div className="absolute inset-0" style={{ background: fallbackGradient(categoryColor) }}>
              {categoryLabel && (
                <span
                  className="absolute inset-0 flex items-center justify-center font-headline font-black text-7xl lowercase select-none"
                  style={{ color: `${categoryColor}33` }}
                  aria-hidden
                >
                  {categoryLabel.charAt(0).toLowerCase()}
                </span>
              )}
            </div>
          )}
          {event.featured && (
            <div className="absolute top-2 left-2 flex items-center gap-1 bg-primary text-on-primary text-[0.6rem] font-body font-semibold uppercase tracking-wider px-2 py-1 rounded-full">
              <Star size={8} className="shrink-0" fill="currentColor" />
              featured
            </div>
          )}
          {recLabel && (
            <div className="absolute top-2 right-2 flex items-center gap-1 bg-black/70 text-white text-[0.6rem] font-body font-semibold uppercase tracking-wider px-2 py-1 rounded-full">
              <Repeat2 size={10} className="text-primary shrink-0" />
              {recLabel}
            </div>
          )}
          {event.spotifyArtist && (
            <div className="absolute bottom-2 left-2 flex items-center gap-1 bg-[#1DB954] text-black text-[0.6rem] font-body font-semibold px-2 py-1 rounded-full max-w-[85%]">
              <svg width="8" height="8" viewBox="0 0 24 24" fill="currentColor" className="shrink-0">
                <path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z" />
              </svg>
              <span className="truncate">{event.spotifyArtist}</span>
            </div>
          )}
          <div className="absolute bottom-2 right-2">
            <InterestButton eventId={event.id} initialCount={event.interestCount ?? 0} variant="overlay" />
          </div>
        </div>

        {/* Info */}
        <div className="p-3 min-h-[5.5rem] overflow-hidden flex flex-col">
          <h3 className="font-body font-semibold text-sm text-on-surface leading-tight line-clamp-2 mb-0.5 group-hover:text-primary transition-colors">
            {event.title}
          </h3>
          <p className="text-on-surface-variant text-xs font-body flex flex-wrap items-center gap-1 min-w-0">
            {time && <span className="shrink-0">{time}</span>}
            {time && (tbaCity || event.venueName) && <span className="shrink-0">·</span>}
            {tbaCity ? (
              <span className="inline-flex items-center gap-1 text-primary font-medium shrink-0">
                <MapPin size={10} className="shrink-0" /> location tba
              </span>
            ) : (
              event.venueName && <span className="truncate">{event.venueName}</span>
            )}
          </p>
          <div className="flex items-center justify-between mt-auto">
            <span className="text-[0.6rem] font-body font-medium" style={{ color: categoryColor }}>
              {categoryLabel}
            </span>
            <span className="text-[0.6rem] font-body font-medium text-on-surface-variant">
              {event.isFree ? "Free" : event.price ? formatPrice(event.price) : ""}
            </span>
          </div>
        </div>
      </div>
    </article>
  );
}
