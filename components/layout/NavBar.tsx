"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Search, LogIn, LogOut, Heart } from "lucide-react";
import { useEffect, useState } from "react";
import Logo from "@/components/ui/Logo";
import { getSavedEventIds, subscribeSavedEvents } from "@/lib/savedEvents";

export default function NavBar({ isSignedIn = false }: { isSignedIn?: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [searchVal, setSearchVal] = useState(searchParams.get("search") ?? "");
  useEffect(() => {
    setSearchVal(searchParams.get("search") ?? "");
  }, [searchParams]);
  const [searchFocused, setSearchFocused] = useState(false);
  const [savedCount, setSavedCount] = useState(0);

  // Live saved-events count for the nav badge. Updates as hearts toggle in this
  // tab (custom event) or others (storage event). Reads localStorage only after
  // mount to stay clear of SSR hydration mismatch.
  useEffect(() => {
    const sync = () => setSavedCount(getSavedEventIds().length);
    sync();
    return subscribeSavedEvents(sync);
  }, []);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.refresh();
  }

  const query =
    (pathname === "/" || pathname === "/map") && searchParams.size ? "?" + searchParams.toString() : "";
  const isActive = (href: string) => pathname.startsWith(href);

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    const params = new URLSearchParams(searchParams.toString());
    if (searchVal) {
      params.set("search", searchVal);
    } else {
      params.delete("search");
    }
    router.push(`${pathname === "/map" ? "/map" : "/"}?${params.toString()}`);
  }

  return (
    <header className="sticky top-0 z-50 glass border-b border-on-surface/10">
      <nav className="max-w-screen-xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center gap-x-2 gap-y-3 sm:flex-nowrap sm:gap-6">
        {/* Logo */}
        <Link href="/" className="text-on-surface shrink-0" aria-label="happening home">
          <Logo className="text-xl" />
        </Link>

        {/* Nav links — hidden on mobile when search is focused */}
        <div
          className={`order-last basis-full justify-between sm:order-none sm:basis-auto items-center min-w-0 flex-1 sm:flex-initial flex-wrap sm:overflow-x-auto no-scrollbar transition-all duration-200 ${searchFocused ? "hidden sm:flex" : "flex"}`}
        >
          <NavLink href={"/" + query} active={pathname === "/" || pathname.startsWith("/events")}>
            explore
          </NavLink>
          <NavLink href={"/map" + query} active={isActive("/map")}>
            map
          </NavLink>
          <NavLink href="/saved" active={isActive("/saved")}>
            <span className="flex items-center gap-1.5">
              <Heart size={12} className="shrink-0" fill={savedCount > 0 ? "currentColor" : "none"} />
              saved
              {savedCount > 0 && (
                <span className="text-[0.6rem] font-bold leading-none px-1.5 py-0.5 rounded-full bg-primary text-on-primary tabular-nums">
                  {savedCount}
                </span>
              )}
            </span>
          </NavLink>
          {isSignedIn && (
            <NavLink href="/following" active={isActive("/following")}>
              following
            </NavLink>
          )}
          <NavLink href="/submit" active={isActive("/submit")}>
            submit
          </NavLink>
        </div>

        {/* Auth */}
        <div
          className={`ml-auto shrink-0 transition-all duration-200 ${searchFocused ? "hidden sm:flex" : "flex"}`}
        >
          {isSignedIn ? (
            <button
              onClick={handleLogout}
              className="font-body text-xs text-on-surface-variant hover:text-on-surface transition-colors flex items-center gap-1.5 px-2 py-1.5"
              title="Sign out"
            >
              <LogOut size={13} />
              <span className="hidden sm:inline">sign out</span>
            </button>
          ) : (
            <Link
              href="/login"
              className="font-body text-xs text-on-surface-variant hover:text-on-surface transition-colors flex items-center gap-1.5 px-2 py-1.5"
            >
              <LogIn size={13} />
              <span className="hidden sm:inline">sign in</span>
            </Link>
          )}
        </div>

        {/* Search — takes remaining space, expands on focus */}
        <form
          onSubmit={handleSearch}
          className="order-last basis-full min-w-0 sm:order-none sm:basis-auto sm:flex-1 sm:max-w-sm transition-all duration-200"
        >
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant" />
            <input
              aria-label="Search events and venues"
              type="text"
              placeholder="events..."
              value={searchVal}
              onChange={(e) => setSearchVal(e.target.value)}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setSearchFocused(false)}
              className="w-full bg-surface-container-low text-on-surface text-base sm:text-sm pl-9 pr-4 py-2 rounded-full outline-none focus:bg-surface-container placeholder:text-on-surface-variant font-body transition-colors"
            />
          </div>
        </form>
      </nav>
    </header>
  );
}

function NavLink({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className={`font-body text-xs font-semibold uppercase tracking-widest px-2 sm:px-3 py-1.5 rounded-full shrink-0 whitespace-nowrap transition-colors ${
        active ? "text-on-surface bg-surface-container" : "text-on-surface-variant hover:text-on-surface"
      }`}
    >
      {children}
    </Link>
  );
}
