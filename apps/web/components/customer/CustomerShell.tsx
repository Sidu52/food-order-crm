"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";
import { useNotifications } from "@/components/NotificationProvider";
import { useCustomerCart } from "@/components/customer/CustomerCartProvider";
import { getInitials, STORE_NAME } from "@/components/customer/customerUtils";
import {
  CUSTOMER_ACCESS_ROLES,
  getRoleHomeRoute,
  isRoleAllowed,
  ROLE_LABELS,
  ROUTES,
} from "@/lib/roles";

export type CustomerNavTab = "menu" | "orders" | "profile" | "cart";

interface CustomerShellProps {
  activeTab: CustomerNavTab;
  onTabChange?: (tab: "menu" | "orders" | "profile") => void;
  ordersCount?: number;
  activeOrderCount?: number;
  floatingBar?: ReactNode;
  mainBottomPaddingClass?: string;
  children: ReactNode;
}

export function CustomerShell({
  activeTab,
  onTabChange,
  ordersCount = 0,
  activeOrderCount = 0,
  floatingBar,
  mainBottomPaddingClass = "pb-12",
  children,
}: CustomerShellProps) {
  const { user, isLoading, logout } = useAuth();
  const { isConnected } = useNotifications();
  const { totalCount: cartCount } = useCustomerCart();
  const router = useRouter();

  const [menuOpen, setMenuOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isLoading && !user) {
      router.replace(ROUTES.LOGIN);
    }
  }, [isLoading, user, router]);

  useEffect(() => {
    if (!menuOpen) return;

    function handleClickOutside(event: MouseEvent) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setMenuOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMenuOpen(false);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  async function handleLogout() {
    setIsLoggingOut(true);
    try {
      await logout();
      router.replace(ROUTES.LOGIN);
    } finally {
      setIsLoggingOut(false);
      setMenuOpen(false);
    }
  }

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 px-6">
        <div className="flex flex-col items-center gap-4 text-center">
          <div className="h-10 w-10 rounded-full border-2 border-amber-500/30 border-t-amber-600 animate-spin" />
          <div>
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
              Checking your session...
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {STORE_NAME}
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 px-6">
        <div className="text-center">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            Redirecting to sign in...
          </p>
          <Link
            href={ROUTES.LOGIN}
            className="mt-3 inline-block text-sm font-medium text-amber-700 hover:text-amber-800 dark:text-amber-400"
          >
            Go to Login
          </Link>
        </div>
      </div>
    );
  }

  if (!isRoleAllowed(user.role, CUSTOMER_ACCESS_ROLES)) {
    const roleHome = getRoleHomeRoute(user.role);
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 px-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 shadow-sm text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
            <svg
              aria-hidden="true"
              className="h-6 w-6"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 9v3.75m0 3.75h.008M10.29 3.86l-7.5 13A1.75 1.75 0 004.31 19.5h15.38a1.75 1.75 0 001.52-2.64l-7.5-13a1.75 1.75 0 00-3.42 0z"
              />
            </svg>
          </div>
          <h1 className="mt-4 text-xl font-semibold text-slate-900 dark:text-slate-100">
            Access Denied
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Your account role{" "}
            <span className="font-medium text-slate-900 dark:text-slate-100">
              {ROLE_LABELS[user.role]}
            </span>{" "}
            does not have permission to view this storefront.
          </p>
          <div className="mt-6 flex flex-col sm:flex-row gap-3 justify-center">
            <Link
              href={roleHome}
              className="inline-flex items-center justify-center rounded-lg bg-amber-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-amber-700 transition-colors"
            >
              Return to My Workspace
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              disabled={isLoggingOut}
              className="inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-60"
            >
              {isLoggingOut ? "Signing out..." : "Sign out"}
            </button>
          </div>
        </div>
      </div>
    );
  }

  function renderNavTab(
    tab: "menu" | "orders" | "profile",
    label: string,
    compact = false
  ) {
    const isActive = activeTab === tab;
    const baseClass = compact
      ? "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-2 text-xs font-medium transition-colors"
      : "inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-colors";
    const activeClass = isActive
      ? "bg-amber-600 text-white shadow-xs"
      : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80";

    const badgeContent =
      tab === "orders" ? (
        <span className="inline-flex items-center gap-1">
          {activeOrderCount > 0 ? (
            <span
              className={`h-2 w-2 rounded-full animate-pulse ${
                isActive ? "bg-white" : "bg-emerald-500"
              }`}
            />
          ) : null}
          {ordersCount > 0 ? (
            <span
              className={`rounded-full px-1.5 py-0.2 text-[11px] font-semibold ${
                isActive
                  ? "bg-white/20 text-white"
                  : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200"
              }`}
            >
              {ordersCount}
            </span>
          ) : null}
        </span>
      ) : null;

    if (onTabChange) {
      return (
        <button
          key={tab}
          type="button"
          onClick={() => onTabChange(tab)}
          className={`${baseClass} ${activeClass}`}
        >
          <span>{label}</span>
          {badgeContent}
        </button>
      );
    }

    const href =
      tab === "menu" ? ROUTES.CUSTOMER_HOME : `${ROUTES.CUSTOMER_HOME}?tab=${tab}`;

    return (
      <Link key={tab} href={href} className={`${baseClass} ${activeClass}`}>
        <span>{label}</span>
        {badgeContent}
      </Link>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Sticky Frosted Glass Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/85 dark:bg-slate-900/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          {/* Culinary Brand Mark */}
          <Link
            href={ROUTES.CUSTOMER_HOME}
            onClick={() => {
              if (onTabChange) onTabChange("menu");
            }}
            className="flex items-center gap-2.5 min-w-0 group"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 text-white font-bold text-sm shadow-sm group-hover:scale-[1.02] transition-transform">
              FK
            </span>
            <div className="leading-tight min-w-0">
              <p className="truncate text-sm sm:text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
                {STORE_NAME}
              </p>
              <p className="hidden sm:block text-[11px] text-slate-500 dark:text-slate-400">
                Freshly prepared to order
              </p>
            </div>
          </Link>

          {/* Desktop Navigation Tabs */}
          <nav
            aria-label="Customer storefront navigation"
            className="hidden md:flex items-center gap-1"
          >
            {renderNavTab("menu", "Menu")}
            {renderNavTab("orders", "My Orders")}
            {renderNavTab("profile", "Profile & Address")}
            <Link
              href={ROUTES.CUSTOMER_CART}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                activeTab === "cart"
                  ? "bg-amber-600 text-white shadow-xs"
                  : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80"
              }`}
            >
              <svg
                aria-hidden="true"
                className="h-4 w-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M6 7h12l-1 13H7L6 7z"
                />
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M9 7V5a3 3 0 016 0v2"
                />
              </svg>
              <span>Cart ({cartCount})</span>
            </Link>
          </nav>

          {/* Right Utilities: Live Pill + User Avatar Dropdown */}
          <div className="flex items-center gap-2.5">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                isConnected
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200"
                  : "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-200"
              }`}
              title={
                isConnected
                  ? "Real-time order updates connected"
                  : "Reconnecting to live updates"
              }
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isConnected ? "bg-emerald-500" : "bg-amber-500 animate-pulse"
                }`}
              />
              {isConnected ? "Live" : "Reconnecting"}
            </span>

            <div className="relative" ref={dropdownRef}>
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((prev) => !prev)}
                className="flex items-center gap-2 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1 pr-2.5 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-amber-100 text-amber-900 dark:bg-amber-950/70 dark:text-amber-200 text-xs font-bold">
                  {getInitials(user.name)}
                </span>
                <span className="hidden sm:inline max-w-28 truncate text-xs font-medium text-slate-700 dark:text-slate-200">
                  {user.name}
                </span>
                <svg
                  aria-hidden="true"
                  className="h-3.5 w-3.5 text-slate-400"
                  viewBox="0 0 20 20"
                  fill="currentColor"
                >
                  <path
                    fillRule="evenodd"
                    d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
                    clipRule="evenodd"
                  />
                </svg>
              </button>

              {menuOpen ? (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-60 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2 shadow-xl z-50"
                >
                  <div className="px-3 py-2.5 border-b border-slate-100 dark:border-slate-800">
                    <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {user.name}
                    </p>
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {user.email}
                    </p>
                  </div>
                  <div className="py-1">
                    {onTabChange ? (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          onTabChange("profile");
                          setMenuOpen(false);
                        }}
                        className="flex w-full items-center rounded-xl px-3 py-2 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        Profile &amp; Delivery Address
                      </button>
                    ) : (
                      <Link
                        href={`${ROUTES.CUSTOMER_HOME}?tab=profile`}
                        role="menuitem"
                        onClick={() => setMenuOpen(false)}
                        className="flex w-full items-center rounded-xl px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        Profile &amp; Delivery Address
                      </Link>
                    )}
                    <Link
                      href={ROUTES.CUSTOMER_CART}
                      role="menuitem"
                      onClick={() => setMenuOpen(false)}
                      className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <span>View Cart</span>
                      <span className="rounded-full bg-amber-100 dark:bg-amber-950/60 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-200">
                        {cartCount}
                      </span>
                    </Link>
                  </div>
                  <div className="pt-1 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleLogout}
                      disabled={isLoggingOut}
                      className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-60"
                    >
                      <span>{isLoggingOut ? "Signing out..." : "Logout"}</span>
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>

        {/* Mobile Navigation Strip */}
        <nav
          aria-label="Mobile storefront navigation"
          className="md:hidden border-t border-slate-100 dark:border-slate-800/80 px-4 py-2 flex items-center gap-1.5 overflow-x-auto"
        >
          {renderNavTab("menu", "Menu", true)}
          {renderNavTab("orders", "My Orders", true)}
          {renderNavTab("profile", "Profile & Address", true)}
          <Link
            href={ROUTES.CUSTOMER_CART}
            className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-3 py-2 text-xs font-medium transition-colors ${
              activeTab === "cart"
                ? "bg-amber-600 text-white shadow-xs"
                : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80"
            }`}
          >
            <span>Cart ({cartCount})</span>
          </Link>
        </nav>
      </header>

      <main
        className={`flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 ${mainBottomPaddingClass}`}
      >
        {children}
      </main>

      {floatingBar}
    </div>
  );
}
