"use client";

import { useMemo, useState } from "react";
import { useCustomerCart } from "@/components/customer/CustomerCartProvider";
import { DishImage } from "@/components/customer/DishImage";
import {
  ACTIVE_ORDER_STATUSES,
  formatAddressPreview,
  getFirstName,
  MAX_CART_ITEM_QTY,
} from "@/components/customer/customerUtils";
import { formatPaiseToInr } from "@/lib/currency";
import { ORDER_STATUS_BADGE_STYLES, ORDER_STATUS_LABELS } from "@/lib/orders";
import type { Category, Customer, Order, Product } from "@/lib/types";

interface MenuDiscoverySectionProps {
  userName?: string;
  profile: Customer | null;
  categories: Category[];
  products: Product[];
  orders: Order[];
  isLoadingMenu: boolean;
  menuError: string | null;
  onRetryMenu: () => void;
  onGoToOrders: () => void;
  onGoToProfile: () => void;
}

export function MenuDiscoverySection({
  userName,
  profile,
  categories,
  products,
  orders,
  isLoadingMenu,
  menuError,
  onRetryMenu,
  onGoToOrders,
  onGoToProfile,
}: MenuDiscoverySectionProps) {
  const { items: cart, updateQuantity } = useCustomerCart();
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>("ALL");

  const firstName = getFirstName(profile?.name || userName);
  const addressPreview = formatAddressPreview(profile?.address);

  const spotlightOrder = useMemo(() => {
    return (
      orders.find((order) => ACTIVE_ORDER_STATUSES.has(order.status)) ?? null
    );
  }, [orders]);

  // Sort active categories by sortOrder ascending, then name
  const orderedCategories = useMemo(() => {
    return [...categories].sort((a, b) => {
      if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
      return a.name.localeCompare(b.name);
    });
  }, [categories]);

  // Count dishes per category from live available products
  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const product of products) {
      counts.set(product.categoryId, (counts.get(product.categoryId) ?? 0) + 1);
    }
    return counts;
  }, [products]);

  const filterableCategories = useMemo(() => {
    return orderedCategories.filter(
      (cat) => (categoryCounts.get(cat.id) ?? 0) > 0
    );
  }, [orderedCategories, categoryCounts]);

  // Filter products by search & selected category
  const filteredProducts = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return products.filter((product) => {
      if (
        selectedCategoryId !== "ALL" &&
        product.categoryId !== selectedCategoryId
      ) {
        return false;
      }
      if (!query) return true;
      const haystacks = [
        product.name,
        product.description ?? "",
        product.categoryName ?? "",
      ];
      return haystacks.some((text) => text.toLowerCase().includes(query));
    });
  }, [products, searchQuery, selectedCategoryId]);

  // Group filtered products by category sortOrder on a flat canvas
  const groupedSections = useMemo(() => {
    const groups = new Map<
      string,
      { id: string; name: string; items: Product[] }
    >();

    for (const category of orderedCategories) {
      groups.set(category.id, {
        id: category.id,
        name: category.name,
        items: [],
      });
    }

    for (const product of filteredProducts) {
      const existing = groups.get(product.categoryId);
      if (existing) {
        existing.items.push(product);
      } else {
        const fallbackKey = `other-${product.categoryName || "misc"}`;
        const other = groups.get(fallbackKey);
        if (other) {
          other.items.push(product);
        } else {
          groups.set(fallbackKey, {
            id: fallbackKey,
            name: product.categoryName || "Other Dishes",
            items: [product],
          });
        }
      }
    }

    return Array.from(groups.values()).filter((g) => g.items.length > 0);
  }, [orderedCategories, filteredProducts]);

  const hasActiveFilters =
    searchQuery.trim().length > 0 || selectedCategoryId !== "ALL";

  function handleResetFilters() {
    setSearchQuery("");
    setSelectedCategoryId("ALL");
  }

  return (
    <div className="space-y-6">
      {/* Hero Greeting Banner */}
      <section className="relative overflow-hidden rounded-3xl border border-amber-200/70 dark:border-amber-900/50 bg-gradient-to-br from-amber-50 via-orange-50/70 to-white dark:from-slate-900 dark:via-slate-900 dark:to-amber-950/30 p-5 sm:p-7 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
              Fresh Kitchen Menu
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Welcome back, {firstName}
            </h1>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <svg
                  aria-hidden="true"
                  className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M12 21s-6-5.33-6-10a6 6 0 1112 0c0 4.67-6 10-6 10z"
                  />
                  <circle cx="12" cy="11" r="2" />
                </svg>
                {addressPreview ? (
                  <span className="line-clamp-1">
                    Delivering to{" "}
                    <strong className="font-semibold text-slate-900 dark:text-slate-100">
                      {addressPreview}
                    </strong>
                  </span>
                ) : (
                  <span>Add your delivery address for faster checkout</span>
                )}
              </span>
              <button
                type="button"
                onClick={onGoToProfile}
                className="font-semibold text-amber-700 hover:text-amber-800 dark:text-amber-400 dark:hover:text-amber-300 underline-offset-2 hover:underline"
              >
                {addressPreview ? "Change" : "Add Address"}
              </button>
            </div>
          </div>

          {/* Conditional Active Order Spotlight */}
          {spotlightOrder ? (
            <div className="flex items-center justify-between gap-4 rounded-2xl border border-emerald-200 dark:border-emerald-800/70 bg-white/90 dark:bg-slate-950/70 px-4 py-3 shadow-xs lg:min-w-80">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                    Active Order
                  </p>
                </div>
                <div className="mt-1 flex items-center gap-2">
                  <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {spotlightOrder.orderNumber}
                  </span>
                  <span
                    className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${ORDER_STATUS_BADGE_STYLES[spotlightOrder.status]}`}
                  >
                    {ORDER_STATUS_LABELS[spotlightOrder.status]}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={onGoToOrders}
                className="shrink-0 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors"
              >
                Track Live -&gt;
              </button>
            </div>
          ) : null}
        </div>
      </section>

      {/* Sticky Search + Category Filter Pills */}
      <div className="sticky top-16 z-20 -mx-4 px-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 py-3 bg-slate-50/90 dark:bg-slate-950/90 backdrop-blur-md border-b border-slate-200/70 dark:border-slate-800/70 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="relative flex-1">
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <circle cx="11" cy="11" r="7" />
              <path strokeLinecap="round" d="M20 20l-3.5-3.5" />
            </svg>
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search dishes, curries, beverages..."
              aria-label="Search menu dishes"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-10 pr-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500"
            />
          </div>
          {hasActiveFilters ? (
            <button
              type="button"
              onClick={handleResetFilters}
              className="self-start sm:self-auto shrink-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              Show All Dishes
            </button>
          ) : null}
        </div>

        {/* Horizontal Scrollable Category Pills */}
        <div
          role="tablist"
          aria-label="Filter menu by category"
          className="flex items-center gap-2 overflow-x-auto pb-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={selectedCategoryId === "ALL"}
            onClick={() => setSelectedCategoryId("ALL")}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              selectedCategoryId === "ALL"
                ? "bg-slate-900 text-white dark:bg-amber-500 dark:text-slate-950 shadow-xs"
                : "border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            }`}
          >
            All ({products.length})
          </button>

          {filterableCategories.map((category) => {
            const count = categoryCounts.get(category.id) ?? 0;
            const active = selectedCategoryId === category.id;
            return (
              <button
                key={category.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedCategoryId(category.id)}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? "bg-slate-900 text-white dark:bg-amber-500 dark:text-slate-950 shadow-xs"
                    : "border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                {category.name} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Menu Error Banner */}
      {menuError ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 dark:border-rose-900/60 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-800 dark:text-rose-200">
          <span>{menuError}</span>
          <button
            type="button"
            onClick={onRetryMenu}
            className="rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800"
          >
            Retry
          </button>
        </div>
      ) : null}

      {/* Menu Content */}
      {isLoadingMenu ? (
        <div className="space-y-8">
          {[0, 1].map((sectionIdx) => (
            <div key={sectionIdx} className="space-y-4">
              <div className="h-6 w-40 rounded-lg bg-slate-200 dark:bg-slate-800 animate-pulse" />
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {[0, 1, 2].map((cardIdx) => (
                  <div
                    key={cardIdx}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4 animate-pulse"
                  >
                    <div className="flex gap-3.5">
                      <div className="h-20 w-20 rounded-xl bg-slate-200 dark:bg-slate-800 shrink-0" />
                      <div className="flex-1 space-y-2">
                        <div className="h-4 w-3/4 rounded bg-slate-200 dark:bg-slate-800" />
                        <div className="h-3 w-full rounded bg-slate-200 dark:bg-slate-800" />
                        <div className="h-3 w-2/3 rounded bg-slate-200 dark:bg-slate-800" />
                      </div>
                    </div>
                    <div className="flex items-center justify-between pt-2">
                      <div className="h-5 w-16 rounded bg-slate-200 dark:bg-slate-800" />
                      <div className="h-8 w-20 rounded-xl bg-slate-200 dark:bg-slate-800" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : groupedSections.length === 0 ? (
        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center space-y-3">
          <p className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {hasActiveFilters
              ? "No dishes match your search or category filter."
              : "No menu items are currently available."}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {hasActiveFilters
              ? "Try another search term or view the full menu."
              : "Please check back soon as our kitchen updates availability."}
          </p>
          {hasActiveFilters ? (
            <button
              type="button"
              onClick={handleResetFilters}
              className="mt-2 inline-flex items-center rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700 transition-colors"
            >
              Show All Dishes
            </button>
          ) : null}
        </div>
      ) : (
        <div className="space-y-8">
          {groupedSections.map((group) => (
            <section key={group.id} className="space-y-4">
              <div className="flex items-baseline justify-between border-b border-slate-200/80 dark:border-slate-800 pb-2">
                <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  {group.name}
                </h2>
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {group.items.length}{" "}
                  {group.items.length === 1 ? "dish" : "dishes"}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {group.items.map((product) => {
                  const qty = cart[product.id] ?? 0;
                  return (
                    <article
                      key={product.id}
                      className="group flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs hover:border-amber-300 dark:hover:border-amber-800/80 hover:shadow-md transition-all"
                    >
                      <div className="flex items-start gap-3.5">
                        <DishImage
                          name={product.name}
                          imageUrl={product.imageUrl}
                          className="h-20 w-20 rounded-xl"
                          textSizeClass="text-lg"
                        />
                        <div className="min-w-0 flex-1">
                          <h3 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                            {product.name}
                          </h3>
                          {product.description ? (
                            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                              {product.description}
                            </p>
                          ) : (
                            <p className="mt-1 text-xs text-slate-400 dark:text-slate-500 italic">
                              Freshly prepared in-house
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                        <span className="text-base font-bold text-slate-900 dark:text-slate-100">
                          {formatPaiseToInr(product.pricePaise)}
                        </span>

                        {qty === 0 ? (
                          <button
                            type="button"
                            onClick={() => updateQuantity(product.id, 1)}
                            className="inline-flex items-center gap-1 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 px-3.5 py-1.5 text-xs font-semibold text-amber-900 dark:text-amber-200 hover:bg-amber-600 hover:text-white hover:border-amber-600 dark:hover:bg-amber-500 dark:hover:text-slate-950 transition-colors"
                          >
                            <span>+ Add</span>
                          </button>
                        ) : (
                          <div className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50/70 dark:bg-amber-950/40 p-1">
                            <button
                              type="button"
                              aria-label={`Decrease quantity of ${product.name}`}
                              onClick={() => updateQuantity(product.id, -1)}
                              className="flex h-7 w-7 items-center justify-center rounded-lg bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 text-sm font-bold shadow-2xs hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                            >
                              −
                            </button>
                            <span className="w-7 text-center text-xs font-bold text-slate-900 dark:text-slate-100">
                              {qty}
                            </span>
                            <button
                              type="button"
                              aria-label={`Increase quantity of ${product.name}`}
                              disabled={qty >= MAX_CART_ITEM_QTY}
                              onClick={() => updateQuantity(product.id, 1)}
                              className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-600 text-white text-sm font-bold shadow-2xs hover:bg-amber-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                            >
                              +
                            </button>
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
