"use client";

import Image from "next/image";
import Link from "next/link";
import { createContext, useContext, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  CalendarCheck,
  ExternalLink,
  FileText,
  Inbox,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  Hotel,
  Package,
  PlaneTakeoff,
  Settings,
  Star,
  Truck,
  UserCog,
  Users,
  X,
} from "lucide-react";
import type { AdminNote } from "@dilruba/shared/crm";
import { can, effectiveRole, staffRoleNames, type Me, type Permission } from "@dilruba/shared/ops";
import { ApiError, adminFetch, clearAdminCache } from "@/lib/admin-api";
import { NotificationBell } from "./notification-bell";

type NavItem = { href: string; label: string; icon: typeof LayoutDashboard; needs?: Permission };

// Each item shows only for roles with its permission (the server checks again on every request).
const navGroups: { title: string; items: NavItem[] }[] = [
  { title: "Overview", items: [{ href: "/admin", label: "Dashboard", icon: LayoutDashboard }] },
  {
    title: "Sales & CRM",
    items: [
      { href: "/admin/leads", label: "Leads", icon: Inbox, needs: "leads.read" },
      { href: "/admin/customers", label: "Customers", icon: Users, needs: "customers.read" },
      { href: "/admin/quotes", label: "Quotes & products", icon: FileText, needs: "leads.read" },
      { href: "/admin/bookings", label: "Bookings", icon: CalendarCheck, needs: "bookings.read" },
    ],
  },
  {
    title: "Operations",
    items: [
      { href: "/admin/departures", label: "Departures", icon: PlaneTakeoff, needs: "bookings.read" },
      { href: "/admin/suppliers", label: "Suppliers", icon: Truck, needs: "costs" },
    ],
  },
  {
    title: "Website",
    items: [
      { href: "/admin/packages", label: "Packages", icon: Package, needs: "catalog.write" },
      { href: "/admin/hotels", label: "Hotels", icon: Hotel, needs: "catalog.write" },
      { href: "/admin/reviews", label: "Reviews", icon: Star, needs: "catalog.write" },
    ],
  },
  {
    title: "Insights",
    items: [
      { href: "/admin/reports", label: "Reports", icon: BarChart3, needs: "reports" },
      { href: "/admin/campaigns", label: "Campaigns", icon: Megaphone, needs: "reports" },
    ],
  },
  {
    title: "System & settings",
    items: [
      { href: "/admin/staff", label: "Staff", icon: UserCog, needs: "staff" },
      { href: "/admin/settings", label: "Settings", icon: Settings, needs: "settings" },
      { href: "/admin/account", label: "Change password", icon: UserCog },
    ],
  },
];

const MeContext = createContext<Me | null>(null);

/** The logged-in person (null while loading). */
export function useMe() {
  return useContext(MeContext);
}

/** `can("payments.write")`: whether to show an action. False until the login check finishes. */
export function useCan() {
  const me = useMe();
  return (permission: Permission) => can(me?.role, permission);
}

/** Notes you can delete: your own, or any note or activity line for owners and managers. */
export function useCanDeleteNote() {
  const me = useMe();
  return (n: AdminNote) => can(me?.role, "delete") || (n.kind === "note" && !!me && n.author === me.name);
}

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const isLogin = pathname === "/admin/login";
  const [me, setMe] = useState<Me | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuFor, setMenuFor] = useState(pathname);

  // Close the phone menu after moving to another page.
  if (menuFor !== pathname) {
    setMenuFor(pathname);
    setMenuOpen(false);
  }

  // While the phone menu is open: Escape closes it and the page behind doesn't scroll.
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenuOpen(false);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  // Checked once when the panel opens (not on every page), in parallel with the page's own data:
  // waiting for it first added a full round trip to every click. Any page request that comes
  // back "not logged in" also sends the browser to the login page (see useAdminData).
  useEffect(() => {
    if (isLogin) return;
    adminFetch<Me>("/me")
      .then((m) => setMe({ id: m.id, name: m.name, email: m.email, role: m.role }))
      .catch((err: unknown) => {
        if (err instanceof ApiError && err.status === 401) {
          router.replace(`/admin/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
        }
        // Network trouble: the page's own request shows the error and a Retry button.
      });
  }, [isLogin, router]);

  if (isLogin) return <div className="flex min-h-full flex-1 items-center justify-center bg-sand p-4">{children}</div>;

  async function logout() {
    await adminFetch("/logout", { method: "POST" }).catch(() => {});
    clearAdminCache();
    setMe(null);
    router.replace("/admin/login");
  }

  const isActive = (href: string) => (href === "/admin" ? pathname === "/admin" : pathname.startsWith(href) || (href === "/admin/quotes" && pathname.startsWith("/admin/products")));

  const groups = navGroups.map((g) => ({ ...g, items: g.items.filter((n) => !n.needs || can(me?.role, n.needs)) })).filter((g) => g.items.length > 0);
  const roleName = me ? staffRoleNames[effectiveRole(me.role) ?? "viewer"] : "";
  const initials = (me?.name ?? "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");

  return (
    <div className="flex min-h-full flex-1 flex-col bg-sand lg:flex-row">
      {/* Phones and tablets: a top bar with the menu button. */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-line bg-white/95 px-3 py-2 backdrop-blur print:hidden lg:hidden">
        <button type="button" onClick={() => setMenuOpen(true)} aria-label="Open menu" aria-expanded={menuOpen} aria-controls="admin-menu" className="rounded-xl p-2 text-ink hover:bg-sand">
          <Menu className="size-6" aria-hidden />
        </button>
        <Link href="/admin" className="flex items-center gap-2 font-display text-base font-semibold">
          <Image src="/brand/logo-badge.webp" alt="" width={512} height={512} className="size-9" />
          <span>Dilruba <span className="text-brand">CRM</span></span>
        </Link>
        <div className="flex min-w-10 justify-end">{me && <NotificationBell />}</div>
      </header>

      {/* Phone menu: slides in from the left over a dimmed page. */}
      <div className={`fixed inset-0 z-40 print:hidden lg:hidden ${menuOpen ? "" : "pointer-events-none"}`} aria-hidden={!menuOpen}>
        <div onClick={() => setMenuOpen(false)} className={`absolute inset-0 bg-ink/55 backdrop-blur-[2px] transition-opacity duration-300 ${menuOpen ? "opacity-100" : "opacity-0"}`} />
        <aside
          id="admin-menu"
          role="dialog"
          aria-modal="true"
          aria-label="Menu"
          inert={!menuOpen}
          className={`absolute inset-y-0 left-0 flex w-[84%] max-w-[320px] flex-col bg-ink text-white shadow-2xl transition-transform duration-300 ease-out ${menuOpen ? "translate-x-0" : "-translate-x-full"}`}
        >
          <div className="relative border-b border-white/10 px-5 pb-5 pt-[max(1.25rem,env(safe-area-inset-top))]">
            <button type="button" onClick={() => setMenuOpen(false)} aria-label="Close menu" className="absolute right-3 top-[max(0.75rem,env(safe-area-inset-top))] rounded-full p-2 text-white/60 hover:bg-white/10 hover:text-white">
              <X className="size-5" aria-hidden />
            </button>
            <div className="flex items-center gap-3">
              <span className="rounded-2xl bg-white p-1.5 shadow-sm">
                <Image src="/brand/logo-badge.webp" alt="" width={512} height={512} className="size-11" />
              </span>
              <div>
                <p className="font-display text-lg font-semibold leading-tight">Dilruba <span className="text-amber">Travels</span></p>
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-amber/90">Admin console</p>
              </div>
            </div>
            {me && (
              <div className="mt-4 flex items-center gap-3 rounded-2xl bg-white/[0.06] p-3 ring-1 ring-white/10">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand text-sm font-semibold">{initials || "?"}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{me.name}</p>
                  <p className="truncate text-xs text-white/50">{me.email}</p>
                </div>
                <span className="shrink-0 rounded-full bg-amber px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-ink">{roleName}</span>
              </div>
            )}
          </div>
          <nav aria-label="Admin" className="no-scrollbar flex-1 overflow-y-auto px-3 py-4">
            <NavGroups groups={groups} isActive={isActive} dark />
          </nav>
          <div className="grid grid-cols-2 gap-2 border-t border-white/10 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <Link href="/" target="_blank" className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-white/[0.06] px-3 py-2.5 text-sm text-white/80 ring-1 ring-white/10 hover:bg-white/10">
              <ExternalLink className="size-4" aria-hidden /> Website
            </Link>
            <button type="button" onClick={logout} className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand/15 px-3 py-2.5 text-sm font-medium text-[#ff8a8d] ring-1 ring-brand/40 hover:bg-brand/25">
              <LogOut className="size-4" aria-hidden /> Log out
            </button>
          </div>
        </aside>
      </div>

      {/* Desktop: the sidebar is always there. */}
      <aside className="hidden border-r border-line bg-white print:hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64 lg:shrink-0 lg:flex-col">
        <div className="flex items-center justify-between gap-3 px-5 py-5">
          <Link href="/admin" className="flex items-center gap-2.5 font-display text-lg font-semibold">
            <Image src="/brand/logo-badge.webp" alt="" width={512} height={512} className="size-12" />
            <span>Dilruba <span className="text-brand">CRM</span></span>
          </Link>
          {me && <NotificationBell />}
        </div>
        <nav aria-label="Admin" className="no-scrollbar flex-1 overflow-y-auto px-3 pb-3">
          <NavGroups groups={groups} isActive={isActive} />
          <Link href="/" target="_blank" className="mt-3 flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-ink/60 hover:bg-sand hover:text-ink">
            <ExternalLink className="size-4" aria-hidden /> View website
          </Link>
        </nav>
        <div className="border-t border-line px-5 py-4">
          <p className="truncate text-sm font-medium" title={me?.email ?? ""}>{me?.name ?? " "}</p>
          <p className="truncate text-xs text-muted">{roleName || " "}</p>
          <button type="button" onClick={logout} className="mt-2 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
            <LogOut className="size-4" aria-hidden /> Log out
          </button>
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-8 print:p-0">
        <MeContext value={me}>{children}</MeContext>
      </main>
    </div>
  );
}

/** The menu, in sections. `dark` is the phone drawer; otherwise the white desktop sidebar. */
function NavGroups({ groups, isActive, dark }: { groups: { title: string; items: NavItem[] }[]; isActive: (href: string) => boolean; dark?: boolean }) {
  return (
    <div className="space-y-5">
      {groups.map((g) => (
        <div key={g.title}>
          <p className={`mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-[0.14em] ${dark ? "text-white/40" : "text-muted/80"}`}>{g.title}</p>
          <ul className="space-y-0.5">
            {g.items.map(({ href, label, icon: Icon }) => {
              const active = isActive(href);
              return (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={active ? "page" : undefined}
                    className={`relative flex items-center gap-3 rounded-xl px-3 font-medium transition-colors ${
                      dark
                        ? `py-2.5 text-[15px] ${active ? "bg-gradient-to-r from-amber/20 to-transparent text-white" : "text-white/75 hover:bg-white/5 hover:text-white"}`
                        : `py-2 text-sm ${active ? "bg-ink text-white" : "text-ink/70 hover:bg-sand hover:text-ink"}`
                    }`}
                  >
                    {dark && active && <span className="absolute inset-y-1.5 left-0 w-1 rounded-full bg-amber" aria-hidden />}
                    <Icon className={`size-[18px] shrink-0 ${dark ? (active ? "text-amber" : "text-white/55") : ""}`} aria-hidden />
                    {label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}
