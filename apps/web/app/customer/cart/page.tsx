"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useAuth } from "@/components/AuthProvider";
import { useCustomerCart } from "@/components/customer/CustomerCartProvider";
import { CustomerShell } from "@/components/customer/CustomerShell";
import { DishImage } from "@/components/customer/DishImage";
import { UpiQrCard } from "@/components/customer/UpiQrCard";
import {
  ACTIVE_ORDER_STATUSES,
  formatAddressPreview,
  getErrorMessage,
  MAX_CART_ITEM_QTY,
  MAX_ORDER_NOTES_LENGTH,
  QUICK_ORDER_NOTES,
  type CustomerPaymentMethod,
} from "@/components/customer/customerUtils";
import {
  ApiError,
  customersApi,
  ordersApi,
  paymentsApi,
  productsApi,
} from "@/lib/api";
import { formatPaiseToInr } from "@/lib/currency";
import { createIdempotencyKey } from "@/lib/orders";
import { ROLES, ROUTES } from "@/lib/roles";
import {
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  PAYMENT_TIMINGS,
  type Customer,
  type Order,
  type PaymentStatus,
  type Product,
} from "@/lib/types";

interface PlacedOrderReceipt {
  orderNumber: string;
  totalPaise: number;
  paymentMethod: CustomerPaymentMethod;
  utrReference: string;
  paymentStatus: PaymentStatus;
  proofSubmitted: boolean;
  proofUploadError?: string;
}

export default function CustomerCartPage() {
  const { user } = useAuth();
  const {
    items: cartItems,
    notes,
    paymentMethod,
    utrReference,
    isHydrated,
    updateQuantity,
    removeItem,
    clearCart,
    setNotes,
    setPaymentMethod,
    setUtrReference,
  } = useCustomerCart();

  const [products, setProducts] = useState<Product[]>([]);
  const [isLoadingMenu, setIsLoadingMenu] = useState(true);
  const [menuError, setMenuError] = useState<string | null>(null);

  const [profile, setProfile] = useState<Customer | null>(null);
  const [isProfileMissing, setIsProfileMissing] = useState(false);
  const [isLoadingProfile, setIsLoadingProfile] = useState(true);

  const [ordersCount, setOrdersCount] = useState(0);
  const [activeOrderCount, setActiveOrderCount] = useState(0);

  const [proofFile, setProofFile] = useState<File | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [isPlacingOrder, setIsPlacingOrder] = useState(false);
  const [placeOrderError, setPlaceOrderError] = useState<string | null>(null);
  const [placedReceipt, setPlacedReceipt] = useState<PlacedOrderReceipt | null>(
    null
  );
  const [copiedOrderNumber, setCopiedOrderNumber] = useState(false);

  const isCustomerUser = user?.role === ROLES.CUSTOMER;

  useEffect(() => {
    if (!isCustomerUser) return;
    let active = true;

    async function hydrateCheckout() {
      const [productsResult, profileResult, ordersResult] =
        await Promise.allSettled([
          productsApi.list({ isAvailable: true }),
          customersApi.getMe(),
          ordersApi.list<Order>(),
        ]);

      if (!active) return;

      if (productsResult.status === "fulfilled") {
        setProducts(productsResult.value);
        setMenuError(null);
      } else {
        setMenuError(
          getErrorMessage(
            productsResult.reason,
            "Unable to verify live dish availability."
          )
        );
      }
      setIsLoadingMenu(false);

      if (profileResult.status === "fulfilled") {
        setProfile(profileResult.value);
        setIsProfileMissing(false);
      } else {
        const err = profileResult.reason;
        if (err instanceof ApiError && err.status === 404) {
          setIsProfileMissing(true);
        }
        setProfile(null);
      }
      setIsLoadingProfile(false);

      if (ordersResult.status === "fulfilled") {
        setOrdersCount(ordersResult.value.length);
        setActiveOrderCount(
          ordersResult.value.filter((o) => ACTIVE_ORDER_STATUSES.has(o.status))
            .length
        );
      }
    }

    void hydrateCheckout();
    return () => {
      active = false;
    };
  }, [isCustomerUser]);

  const productById = useMemo(() => {
    const map = new Map<string, Product>();
    for (const product of products) {
      map.set(product.id, product);
    }
    return map;
  }, [products]);

  const { availableLines, unavailableIds, subtotalPaise, totalItemCount } =
    useMemo(() => {
      const lines: Array<{
        product: Product;
        quantity: number;
        linePaise: number;
      }> = [];
      const staleIds: string[] = [];
      let subtotal = 0;
      let count = 0;

      for (const [productId, qty] of Object.entries(cartItems)) {
        if (qty <= 0) continue;
        const product = productById.get(productId);
        if (product) {
          const linePaise = product.pricePaise * qty;
          lines.push({ product, quantity: qty, linePaise });
          subtotal += linePaise;
          count += qty;
        } else if (!isLoadingMenu && !menuError) {
          staleIds.push(productId);
        }
      }

      return {
        availableLines: lines,
        unavailableIds: staleIds,
        subtotalPaise: subtotal,
        totalItemCount: count,
      };
    }, [cartItems, productById, isLoadingMenu, menuError]);

  const clampedNotes = notes.slice(0, MAX_ORDER_NOTES_LENGTH);
  const addressPreview = formatAddressPreview(profile?.address);
  const hasPhone = Boolean((profile?.phone || user?.phone)?.trim());

  function invalidateRetryKey() {
    if (idempotencyKey) {
      setIdempotencyKey("");
    }
    if (placeOrderError) {
      setPlaceOrderError(null);
    }
  }

  function handleQuantityStep(productId: string, delta: number) {
    invalidateRetryKey();
    setConfirmClear(false);
    updateQuantity(productId, delta);
  }

  function handleRemoveSingleItem(productId: string) {
    invalidateRetryKey();
    setConfirmClear(false);
    removeItem(productId);
  }

  function handleRemoveUnavailable() {
    invalidateRetryKey();
    for (const id of unavailableIds) {
      removeItem(id);
    }
  }

  function handleConfirmClearCart() {
    invalidateRetryKey();
    setConfirmClear(false);
    setProofFile(null);
    clearCart();
  }

  function handleNotesChange(value: string) {
    invalidateRetryKey();
    setNotes(value.slice(0, MAX_ORDER_NOTES_LENGTH));
  }

  function handleQuickTagClick(tag: string) {
    invalidateRetryKey();
    const current = clampedNotes.trim();
    if (current.toLowerCase().includes(tag.toLowerCase())) return;
    const candidate = current ? `${current}, ${tag}` : tag;
    if (candidate.length <= MAX_ORDER_NOTES_LENGTH) {
      setNotes(candidate);
    }
  }

  function handlePaymentMethodSelect(method: CustomerPaymentMethod) {
    invalidateRetryKey();
    setPaymentMethod(method);
    if (method === "CASH") {
      setProofFile(null);
    }
  }

  function handleUtrChange(value: string) {
    invalidateRetryKey();
    setUtrReference(value);
  }

  async function handleCopyOrderNumber(orderNumber: string) {
    try {
      await navigator.clipboard.writeText(orderNumber);
      setCopiedOrderNumber(true);
      window.setTimeout(() => setCopiedOrderNumber(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  }

  async function handlePlaceOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPlaceOrderError(null);

    if (availableLines.length === 0) {
      setPlaceOrderError("Please add at least one available dish to order.");
      return;
    }

    if (unavailableIds.length > 0) {
      setPlaceOrderError(
        "Please remove unavailable dishes from your cart before placing the order."
      );
      return;
    }

    const trimmedNotes = clampedNotes.trim();
    const trimmedUtr = utrReference.trim();
    const hasPrepaidSubmission =
      paymentMethod === "UPI_MANUAL" && Boolean(proofFile || trimmedUtr);

    const activeKey = idempotencyKey || createIdempotencyKey();
    if (!idempotencyKey) {
      setIdempotencyKey(activeKey);
    }

    setIsPlacingOrder(true);
    try {
      const created = await ordersApi.create({
        items: availableLines.map((line) => ({
          productId: line.product.id,
          quantity: line.quantity,
        })),
        notes: trimmedNotes || undefined,
        paymentMethod:
          paymentMethod === "UPI_MANUAL"
            ? PAYMENT_METHODS.UPI_MANUAL
            : PAYMENT_METHODS.CASH,
        paymentTiming: hasPrepaidSubmission
          ? PAYMENT_TIMINGS.PREPAID
          : PAYMENT_TIMINGS.PAY_AFTER_DELIVERY,
        idempotencyKey: activeKey,
      });

      let proofSubmitted = false;
      let proofUploadError: string | undefined;
      let finalPaymentStatus: PaymentStatus =
        created.paymentStatus ?? PAYMENT_STATUSES.UNPAID;

      if (hasPrepaidSubmission) {
        try {
          const formData = new FormData();
          formData.append("method", PAYMENT_METHODS.UPI_MANUAL);
          if (trimmedUtr) {
            formData.append("reference", trimmedUtr);
          }
          if (proofFile) {
            formData.append("proof", proofFile);
          }
          const payment = await paymentsApi.submitCustomerPayment(
            created.id,
            formData
          );
          proofSubmitted = true;
          finalPaymentStatus = payment.status;
        } catch (uploadErr) {
          proofUploadError = getErrorMessage(
            uploadErr,
            "Your order was created, but your payment proof upload failed. You can upload it right away from My Orders."
          );
        }
      }

      setPlacedReceipt({
        orderNumber: created.orderNumber,
        totalPaise: created.totalPaise,
        paymentMethod,
        utrReference: trimmedUtr,
        paymentStatus: finalPaymentStatus,
        proofSubmitted,
        proofUploadError,
      });
      setOrdersCount((prev) => prev + 1);
      setActiveOrderCount((prev) => prev + 1);
      setIdempotencyKey("");
      setProofFile(null);
      clearCart();
    } catch (err) {
      setPlaceOrderError(getErrorMessage(err, "Unable to place your order."));
    } finally {
      setIsPlacingOrder(false);
    }
  }

  const rawCartEntryCount = Object.keys(cartItems).length;
  const isEmptyCart =
    isHydrated && !placedReceipt && rawCartEntryCount === 0;

  return (
    <CustomerShell
      activeTab="cart"
      ordersCount={ordersCount}
      activeOrderCount={activeOrderCount}
      mainBottomPaddingClass="pb-16"
    >
      <div className="space-y-6">
        {/* Top Sub-header + 3-Step Breadcrumb */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200/80 dark:border-slate-800">
          <Link
            href={ROUTES.CUSTOMER_HOME}
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-amber-700 hover:text-amber-800 dark:text-amber-400 dark:hover:text-amber-300"
          >
            <span aria-hidden="true">&lt;-</span>
            <span>Back to Menu</span>
          </Link>

          <ol
            aria-label="Checkout progress"
            className="flex flex-wrap items-center gap-2 text-xs font-medium"
          >
            <li className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
              <span>1. Menu</span>
              <span aria-hidden="true">✓</span>
            </li>
            <li aria-hidden="true" className="text-slate-400">
              /
            </li>
            <li
              className={
                placedReceipt
                  ? "inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400"
                  : "font-bold text-amber-700 dark:text-amber-400"
              }
            >
              <span>2. Cart &amp; Payment</span>
              {placedReceipt ? <span aria-hidden="true">✓</span> : null}
            </li>
            <li aria-hidden="true" className="text-slate-400">
              /
            </li>
            <li
              className={
                placedReceipt
                  ? "font-bold text-amber-700 dark:text-amber-400"
                  : "text-slate-400 dark:text-slate-500"
              }
            >
              3. Track Order
            </li>
          </ol>
        </div>

        {/* Post-Order Confirmation Card */}
        {placedReceipt ? (
          <section className="max-w-xl mx-auto rounded-3xl border border-emerald-200 dark:border-emerald-800/70 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-sm text-center space-y-5">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300">
              <svg
                aria-hidden="true"
                className="h-7 w-7"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M5 13l4 4L19 7"
                />
              </svg>
            </div>

            <div className="space-y-1.5">
              <span className="inline-flex items-center rounded-full border border-sky-200 bg-sky-50 dark:border-sky-800/70 dark:bg-sky-950/50 px-3 py-0.5 text-xs font-semibold text-sky-800 dark:text-sky-200">
                {placedReceipt.proofSubmitted
                  ? "Proof Submitted — Awaiting Confirmation"
                  : "Awaiting Confirmation"}
              </span>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                Order Placed Successfully!
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                {placedReceipt.proofSubmitted
                  ? "We received your payment proof. Our team will verify and send your dishes to the kitchen shortly."
                  : "Our team can confirm your order right away — you can also pay or upload a UPI screenshot anytime from My Orders."}
              </p>
            </div>

            {placedReceipt.proofUploadError ? (
              <div
                role="alert"
                className="rounded-2xl border border-amber-300 bg-amber-50 dark:border-amber-800/70 dark:bg-amber-950/40 p-4 text-left text-xs text-amber-900 dark:text-amber-200 space-y-2"
              >
                <p className="font-semibold">
                  Order saved, but payment screenshot upload needs a retry
                </p>
                <p>{placedReceipt.proofUploadError}</p>
                <Link
                  href={`${ROUTES.CUSTOMER_HOME}?tab=orders`}
                  className="inline-block font-bold underline underline-offset-2"
                >
                  Upload Proof in My Orders -&gt;
                </Link>
              </div>
            ) : null}

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4 space-y-3 text-left text-xs sm:text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">
                  Order Number
                </span>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                    {placedReceipt.orderNumber}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyOrderNumber(placedReceipt.orderNumber)
                    }
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    {copiedOrderNumber ? "Copied" : "Copy"}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">
                  Total Amount
                </span>
                <span className="font-bold text-slate-900 dark:text-slate-100">
                  {formatPaiseToInr(placedReceipt.totalPaise)}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">
                  Payment Method
                </span>
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {placedReceipt.paymentMethod === "UPI_MANUAL"
                    ? "UPI QR Code"
                    : "Cash on Delivery"}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">
                  Payment Status
                </span>
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {placedReceipt.paymentStatus === PAYMENT_STATUSES.SUBMITTED
                    ? "Proof Submitted"
                    : "Unpaid (Pay Now or After Delivery)"}
                </span>
              </div>

              {placedReceipt.paymentMethod === "UPI_MANUAL" &&
              placedReceipt.utrReference ? (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">
                    UTR / Reference
                  </span>
                  <span className="font-mono text-xs font-medium text-slate-800 dark:text-slate-200">
                    {placedReceipt.utrReference}
                  </span>
                </div>
              ) : null}
            </div>

            <div className="flex flex-col sm:flex-row gap-3 pt-1">
              <Link
                href={`${ROUTES.CUSTOMER_HOME}?tab=orders`}
                className="flex-1 inline-flex items-center justify-center rounded-xl bg-amber-600 px-4 py-3 text-sm font-semibold text-white hover:bg-amber-700 transition-colors"
              >
                Track Order Live -&gt;
              </Link>
              <Link
                href={ROUTES.CUSTOMER_HOME}
                className="flex-1 inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-3 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                Back to Menu
              </Link>
            </div>
          </section>
        ) : !isHydrated || isLoadingMenu ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 animate-pulse">
            <div className="lg:col-span-7 space-y-4">
              <div className="h-48 rounded-2xl bg-slate-200 dark:bg-slate-800" />
              <div className="h-32 rounded-2xl bg-slate-200 dark:bg-slate-800" />
            </div>
            <div className="lg:col-span-5">
              <div className="h-80 rounded-2xl bg-slate-200 dark:bg-slate-800" />
            </div>
          </div>
        ) : isEmptyCart ? (
          /* Empty Cart State */
          <section className="max-w-lg mx-auto rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center space-y-4 shadow-xs">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400">
              <svg
                aria-hidden="true"
                className="h-7 w-7"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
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
            </div>
            <div className="space-y-1">
              <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                Your cart is empty
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                Explore our fresh menu and add dishes to start your order.
              </p>
            </div>
            <Link
              href={ROUTES.CUSTOMER_HOME}
              className="inline-flex items-center justify-center rounded-xl bg-amber-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-amber-700 transition-colors"
            >
              Browse Menu
            </Link>
          </section>
        ) : (
          /* Two-Column Checkout */
          <form
            onSubmit={handlePlaceOrder}
            className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
          >
            {/* Left Column: Items, Delivery Preview, Notes */}
            <div className="lg:col-span-7 space-y-5">
              {menuError ? (
                <div className="rounded-2xl border border-rose-200 bg-rose-50 dark:border-rose-900/60 dark:bg-rose-950/40 px-4 py-3 text-xs text-rose-800 dark:text-rose-200">
                  {menuError}
                </div>
              ) : null}

              {unavailableIds.length > 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 dark:border-amber-800/70 dark:bg-amber-950/40 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
                  <span>
                    {unavailableIds.length} item(s) in your saved cart are
                    currently unavailable on the menu.
                  </span>
                  <button
                    type="button"
                    onClick={handleRemoveUnavailable}
                    className="rounded-lg bg-amber-600 px-3 py-1.5 font-semibold text-white hover:bg-amber-700 transition-colors"
                  >
                    Remove Unavailable
                  </button>
                </div>
              ) : null}

              {/* Cart Items Card */}
              <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 shadow-xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                  <div>
                    <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                      Your Cart ({totalItemCount}{" "}
                      {totalItemCount === 1 ? "item" : "items"})
                    </h1>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Review quantities or add more dishes before placing your
                      order
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <Link
                      href={ROUTES.CUSTOMER_HOME}
                      className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 px-3 py-1.5 text-xs font-semibold text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors"
                    >
                      + Add more
                    </Link>

                    {!confirmClear ? (
                      <button
                        type="button"
                        onClick={() => setConfirmClear(true)}
                        className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        Clear Cart
                      </button>
                    ) : (
                      <div className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 px-2 py-1">
                        <button
                          type="button"
                          onClick={handleConfirmClearCart}
                          className="rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-700"
                        >
                          Confirm Clear
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmClear(false)}
                          className="px-1.5 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:underline"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {availableLines.length === 0 ? (
                  <p className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                    No available items left in your cart. Remove unavailable
                    items or return to the menu.
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                    {availableLines.map((line) => (
                      <li
                        key={line.product.id}
                        className="py-4 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <DishImage
                            name={line.product.name}
                            imageUrl={line.product.imageUrl}
                            className="h-14 w-14 rounded-xl"
                            textSizeClass="text-sm"
                          />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {line.product.name}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {formatPaiseToInr(line.product.pricePaise)} each
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-3 w-full sm:w-auto shrink-0 pl-17 sm:pl-0">
                          <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-1">
                            <button
                              type="button"
                              aria-label={`Decrease ${line.product.name}`}
                              onClick={() =>
                                handleQuantityStep(line.product.id, -1)
                              }
                              className="flex h-6 w-6 items-center justify-center rounded-lg bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200 shadow-2xs hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              −
                            </button>
                            <span className="w-6 text-center text-xs font-bold text-slate-900 dark:text-slate-100">
                              {line.quantity}
                            </span>
                            <button
                              type="button"
                              aria-label={`Increase ${line.product.name}`}
                              disabled={line.quantity >= MAX_CART_ITEM_QTY}
                              onClick={() =>
                                handleQuantityStep(line.product.id, 1)
                              }
                              className="flex h-6 w-6 items-center justify-center rounded-lg bg-amber-600 text-xs font-bold text-white shadow-2xs hover:bg-amber-700 disabled:opacity-40"
                            >
                              +
                            </button>
                          </div>

                          <span className="w-20 text-right text-sm font-bold text-slate-900 dark:text-slate-100">
                            {formatPaiseToInr(line.linePaise)}
                          </span>

                          <button
                            type="button"
                            aria-label={`Remove ${line.product.name}`}
                            onClick={() =>
                              handleRemoveSingleItem(line.product.id)
                            }
                            className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400 transition-colors"
                          >
                            ×
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* Delivery Contact & Address Preview */}
              <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 shadow-xs space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Delivery Contact &amp; Address
                  </h2>
                  <Link
                    href={`${ROUTES.CUSTOMER_HOME}?tab=profile`}
                    className="text-xs font-semibold text-amber-700 hover:text-amber-800 dark:text-amber-400 dark:hover:text-amber-300"
                  >
                    Edit
                  </Link>
                </div>

                {isLoadingProfile ? (
                  <div className="h-12 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
                ) : isProfileMissing || !hasPhone ? (
                  <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-xs text-amber-900 dark:text-amber-200 space-y-1.5">
                    <p className="font-semibold">
                      Your contact phone or delivery profile is incomplete.
                    </p>
                    <p>
                      Please add your phone number and delivery address so our
                      team can reach you for order updates.
                    </p>
                    <Link
                      href={`${ROUTES.CUSTOMER_HOME}?tab=profile`}
                      className="inline-block font-bold underline underline-offset-2"
                    >
                      Complete Profile &amp; Address -&gt;
                    </Link>
                  </div>
                ) : (
                  <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 px-4 py-3 text-xs space-y-1">
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      {profile?.name || user?.name} &middot;{" "}
                      <span className="font-medium text-slate-600 dark:text-slate-300">
                        {profile?.phone || user?.phone}
                      </span>
                    </p>
                    <p className="text-slate-600 dark:text-slate-400">
                      {addressPreview ||
                        "No delivery address saved yet (optional for pickup)."}
                    </p>
                  </div>
                )}
              </section>

              {/* Kitchen & Delivery Notes */}
              <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 shadow-xs space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="checkout-notes"
                    className="text-sm font-bold text-slate-900 dark:text-slate-100"
                  >
                    Kitchen &amp; Delivery Notes (Optional)
                  </label>
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {clampedNotes.length} / {MAX_ORDER_NOTES_LENGTH} chars
                  </span>
                </div>

                <div className="flex flex-wrap gap-2">
                  {QUICK_ORDER_NOTES.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => handleQuickTagClick(tag)}
                      className="rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 hover:border-amber-400 hover:text-amber-800 dark:hover:text-amber-300 transition-colors"
                    >
                      + {tag}
                    </button>
                  ))}
                </div>

                <textarea
                  id="checkout-notes"
                  rows={3}
                  maxLength={MAX_ORDER_NOTES_LENGTH}
                  value={clampedNotes}
                  onChange={(e) => handleNotesChange(e.target.value)}
                  placeholder="Add spice preference, gate code, or delivery tip..."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500"
                />
              </section>
            </div>

            {/* Right Column: Payment Method & Bill Summary */}
            <aside className="lg:col-span-5 lg:sticky lg:top-24 space-y-5">
              <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 shadow-xs space-y-5">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                    Choose Payment Method
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Pay now with UPI QR screenshot, or pay after delivery
                  </p>
                </div>

                {/* Payment Option Cards */}
                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={() => handlePaymentMethodSelect("UPI_MANUAL")}
                    className={`w-full rounded-2xl border p-4 text-left transition-all ${
                      paymentMethod === "UPI_MANUAL"
                        ? "border-amber-500 bg-amber-50/70 dark:border-amber-500 dark:bg-amber-950/30 ring-2 ring-amber-500/20"
                        : "border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          Pay Online via UPI QR Code
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          Scan QR &amp; upload payment screenshot (or pay later)
                        </p>
                      </div>
                      <span
                        className={`h-4 w-4 rounded-full border-2 shrink-0 ${
                          paymentMethod === "UPI_MANUAL"
                            ? "border-amber-600 bg-amber-600"
                            : "border-slate-300 dark:border-slate-600"
                        }`}
                      />
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handlePaymentMethodSelect("CASH")}
                    className={`w-full rounded-2xl border p-4 text-left transition-all ${
                      paymentMethod === "CASH"
                        ? "border-amber-500 bg-amber-50/70 dark:border-amber-500 dark:bg-amber-950/30 ring-2 ring-amber-500/20"
                        : "border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          Cash on Delivery / Pay Later
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          Pay in cash or UPI when your order arrives
                        </p>
                      </div>
                      <span
                        className={`h-4 w-4 rounded-full border-2 shrink-0 ${
                          paymentMethod === "CASH"
                            ? "border-amber-600 bg-amber-600"
                            : "border-slate-300 dark:border-slate-600"
                        }`}
                      />
                    </div>
                  </button>
                </div>

                {/* Selected Payment Details */}
                {paymentMethod === "UPI_MANUAL" ? (
                  <UpiQrCard
                    amountPaise={subtotalPaise}
                    utrReference={utrReference}
                    onUtrChange={handleUtrChange}
                    proofFile={proofFile}
                    onProofFileChange={(file) => {
                      invalidateRetryKey();
                      setProofFile(file);
                    }}
                  />
                ) : (
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4 text-xs text-slate-600 dark:text-slate-300 space-y-1">
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      Pay on Delivery Selected
                    </p>
                    <p>
                      Keep{" "}
                      <strong className="text-slate-900 dark:text-slate-100">
                        {formatPaiseToInr(subtotalPaise)}
                      </strong>{" "}
                      ready in cash at delivery, or pay via UPI anytime from My
                      Orders.
                    </p>
                  </div>
                )}

                {/* Bill Summary */}
                <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2 text-sm">
                  <div className="flex items-center justify-between text-slate-600 dark:text-slate-400">
                    <span>Subtotal ({totalItemCount} items)</span>
                    <span>{formatPaiseToInr(subtotalPaise)}</span>
                  </div>
                  <div className="flex items-center justify-between text-base font-bold text-slate-900 dark:text-slate-100 pt-1">
                    <span>Total Payable</span>
                    <span>{formatPaiseToInr(subtotalPaise)}</span>
                  </div>
                </div>

                {placeOrderError ? (
                  <div
                    role="alert"
                    className="rounded-xl border border-rose-200 bg-rose-50 dark:border-rose-900/60 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-800 dark:text-rose-200"
                  >
                    {placeOrderError}
                  </div>
                ) : null}

                <button
                  type="submit"
                  disabled={
                    isPlacingOrder ||
                    availableLines.length === 0 ||
                    unavailableIds.length > 0
                  }
                  className="w-full rounded-2xl bg-amber-600 px-5 py-3.5 text-sm font-bold text-white shadow-sm hover:bg-amber-700 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {isPlacingOrder
                    ? proofFile
                      ? "Placing Order & Uploading Proof..."
                      : "Placing Order..."
                    : `Place Order · ${formatPaiseToInr(subtotalPaise)}`}
                </button>
              </section>
            </aside>
          </form>
        )}
      </div>
    </CustomerShell>
  );
}
