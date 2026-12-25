"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";
import { useNotifications } from "@/components/NotificationProvider";
import { useCustomerCart } from "@/components/customer/CustomerCartProvider";
import { CustomerOrdersSection } from "@/components/customer/CustomerOrdersSection";
import { CustomerProfileSection } from "@/components/customer/CustomerProfileSection";
import {
  CustomerShell,
  type CustomerNavTab,
} from "@/components/customer/CustomerShell";
import { FloatingCartPill } from "@/components/customer/FloatingCartPill";
import { MenuDiscoverySection } from "@/components/customer/MenuDiscoverySection";
import {
  ACTIVE_ORDER_STATUSES,
  getErrorMessage,
} from "@/components/customer/customerUtils";
import {
  ApiError,
  categoriesApi,
  customersApi,
  ordersApi,
  productsApi,
} from "@/lib/api";
import { ROLES, ROUTES } from "@/lib/roles";
import type {
  Category,
  Customer,
  Order,
  PaginationMeta,
  Product,
} from "@/lib/types";

const CUSTOMER_ORDERS_LIMIT = 20;

function parseTabParam(raw: string | null): Exclude<CustomerNavTab, "cart"> {
  if (raw === "orders") return "orders";
  if (raw === "profile") return "profile";
  return "menu";
}

function CustomerPortalContent() {
  const { user, refreshUser } = useAuth();
  const { isConnected, subscribeOrderEvents, subscribePaymentEvents } =
    useNotifications();
  const { items: cartItems } = useCustomerCart();
  const router = useRouter();
  const searchParams = useSearchParams();

  const activeTab = parseTabParam(searchParams.get("tab"));

  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [isLoadingMenu, setIsLoadingMenu] = useState(true);
  const [menuError, setMenuError] = useState<string | null>(null);

  const [myOrders, setMyOrders] = useState<Order[]>([]);
  const [ordersPage, setOrdersPage] = useState(1);
  const [ordersPagination, setOrdersPagination] = useState<PaginationMeta>({
    page: 1,
    limit: CUSTOMER_ORDERS_LIMIT,
    total: 0,
    totalPages: 1,
  });
  const [isLoadingOrders, setIsLoadingOrders] = useState(true);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);

  const [profile, setProfile] = useState<Customer | null>(null);
  const [isLoadingProfile, setIsLoadingProfile] = useState(true);
  const [profileError, setProfileError] = useState<string | null>(null);

  const isCustomerUser = user?.role === ROLES.CUSTOMER;

  const loadMenu = useCallback(async () => {
    setIsLoadingMenu(true);
    try {
      const [categoryList, productList] = await Promise.all([
        categoriesApi.list(true),
        productsApi.list({ isAvailable: true }),
      ]);
      setCategories(categoryList);
      setProducts(productList);
      setMenuError(null);
    } catch (err) {
      setMenuError(getErrorMessage(err, "Unable to load available menu."));
    } finally {
      setIsLoadingMenu(false);
    }
  }, []);

  const loadMyOrders = useCallback(
    async (targetPage = ordersPage) => {
      try {
        const res = await ordersApi.listPaginated({
          page: targetPage,
          limit: CUSTOMER_ORDERS_LIMIT,
        });
        setMyOrders(res.orders);
        setOrdersPagination(res.pagination);
        setOrdersError(null);
        setLastSyncedAt(Date.now());
      } catch (err) {
        setOrdersError(getErrorMessage(err, "Unable to load your orders."));
      } finally {
        setIsLoadingOrders(false);
      }
    },
    [ordersPage]
  );

  useEffect(() => {
    if (!isCustomerUser) return;
    let active = true;

    async function hydrateStorefront() {
      const [menuResult, ordersResult, profileResult] =
        await Promise.allSettled([
          Promise.all([
            categoriesApi.list(true),
            productsApi.list({ isAvailable: true }),
          ]),
          ordersApi.listPaginated({
            page: 1,
            limit: CUSTOMER_ORDERS_LIMIT,
          }),
          customersApi.getMe(),
        ]);

      if (!active) return;

      if (menuResult.status === "fulfilled") {
        setCategories(menuResult.value[0]);
        setProducts(menuResult.value[1]);
        setMenuError(null);
      } else {
        setMenuError(
          getErrorMessage(menuResult.reason, "Unable to load available menu.")
        );
      }
      setIsLoadingMenu(false);

      if (ordersResult.status === "fulfilled") {
        setMyOrders(ordersResult.value.orders);
        setOrdersPagination(ordersResult.value.pagination);
        setOrdersError(null);
        setLastSyncedAt(Date.now());
      } else {
        setOrdersError(
          getErrorMessage(ordersResult.reason, "Unable to load your orders.")
        );
      }
      setIsLoadingOrders(false);

      if (profileResult.status === "fulfilled") {
        setProfile(profileResult.value);
        setProfileError(null);
      } else {
        const reason = profileResult.reason;
        if (reason instanceof ApiError && reason.status === 404) {
          setProfile(null);
          setProfileError(
            "Your delivery profile hasn't been completed yet."
          );
        } else {
          setProfileError(
            getErrorMessage(reason, "Unable to load your profile.")
          );
        }
      }
      setIsLoadingProfile(false);
    }

    void hydrateStorefront();
    return () => {
      active = false;
    };
  }, [isCustomerUser]);

  useEffect(() => {
    if (!isCustomerUser) return;
    const unsubscribeOrders = subscribeOrderEvents(() => {
      void loadMyOrders();
    });
    const unsubscribePayments = subscribePaymentEvents(() => {
      void loadMyOrders();
    });
    return () => {
      unsubscribeOrders();
      unsubscribePayments();
    };
  }, [
    isCustomerUser,
    subscribeOrderEvents,
    subscribePaymentEvents,
    loadMyOrders,
  ]);

  const handleTabChange = useCallback(
    (tab: "menu" | "orders" | "profile") => {
      const target =
        tab === "menu" ? ROUTES.CUSTOMER_HOME : `${ROUTES.CUSTOMER_HOME}?tab=${tab}`;
      router.replace(target, { scroll: false });
    },
    [router]
  );

  const activeOrderCount = useMemo(() => {
    return myOrders.filter((order) => ACTIVE_ORDER_STATUSES.has(order.status))
      .length;
  }, [myOrders]);

  const cartSummary = useMemo(() => {
    let totalCount = 0;
    let totalPaise = 0;
    for (const product of products) {
      const qty = cartItems[product.id] ?? 0;
      if (qty > 0) {
        totalCount += qty;
        totalPaise += product.pricePaise * qty;
      }
    }
    return { totalCount, totalPaise };
  }, [products, cartItems]);

  const handleOrdersPageChange = useCallback(
    (nextPage: number) => {
      setOrdersPage(nextPage);
      setIsLoadingOrders(true);
      void loadMyOrders(nextPage);
    },
    [loadMyOrders]
  );

  const showFloatingPill = activeTab === "menu" && cartSummary.totalCount > 0;

  return (
    <CustomerShell
      activeTab={activeTab}
      onTabChange={handleTabChange}
      ordersCount={ordersPagination.total}
      activeOrderCount={activeOrderCount}
      mainBottomPaddingClass={
        activeTab === "menu"
          ? showFloatingPill
            ? "pb-32"
            : "pb-28"
          : "pb-12"
      }
      floatingBar={
        showFloatingPill ? (
          <FloatingCartPill
            totalCount={cartSummary.totalCount}
            totalPaise={cartSummary.totalPaise}
          />
        ) : null
      }
    >
      {activeTab === "menu" ? (
        <MenuDiscoverySection
          userName={user?.name}
          profile={profile}
          categories={categories}
          products={products}
          orders={myOrders}
          isLoadingMenu={isLoadingMenu}
          menuError={menuError}
          onRetryMenu={() => void loadMenu()}
          onGoToOrders={() => handleTabChange("orders")}
          onGoToProfile={() => handleTabChange("profile")}
        />
      ) : null}

      {activeTab === "orders" ? (
        <CustomerOrdersSection
          orders={myOrders}
          availableProducts={products}
          pagination={ordersPagination}
          isLoadingOrders={isLoadingOrders}
          ordersError={ordersError}
          lastSyncedAt={lastSyncedAt}
          isConnected={isConnected}
          onPageChange={handleOrdersPageChange}
          onRefreshOrders={() => loadMyOrders(ordersPage)}
          onGoToMenu={() => handleTabChange("menu")}
        />
      ) : null}

      {activeTab === "profile" ? (
        <CustomerProfileSection
          userEmail={user?.email}
          userName={user?.name}
          userPhone={user?.phone}
          profile={profile}
          isLoadingProfile={isLoadingProfile}
          initialLoadError={profileError}
          onProfileSaved={(updated) => {
            setProfile(updated);
            setProfileError(null);
          }}
          onRefreshAuthUser={refreshUser}
        />
      ) : null}
    </CustomerShell>
  );
}

export default function CustomerPortalPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 px-6">
          <div className="h-10 w-10 rounded-full border-2 border-amber-500/30 border-t-amber-600 animate-spin" />
        </div>
      }
    >
      <CustomerPortalContent />
    </Suspense>
  );
}
